import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  buildCustomerBehaviourProfile,
  computeBuyAgainSuggestions,
  computeCategoryPreferences,
  determineColdStartStage,
} from '../src/engine/behaviourEngine';
import {
  advanceRefreshSession,
  applyControlledRefreshRotation,
  createRefreshSession,
  rotateCategoryProducts,
} from '../src/engine/refreshEngine';
import { computeGroupCategoryProfile, getGroupRecommendations } from '../src/engine/groupEngine';
import { implicitAlsModel } from '../src/engine/alsModel';
import { modelRegistry } from '../src/engine/modelRegistry';
import {
  getAdvancedBasketCompletion,
  getHybridRecommendations,
  getNewProductDiscovery,
  runSegmentedOfflineEvaluation,
} from '../src/engine/recommender';
import { CUSTOMER_PERSONAS, PRODUCTS } from '../src/data/products';
import { FriendGroup, Order } from '../src/types';
import { createApiApp } from '../server';

// 1. Dynamic Category Preference Formula & Non-Exclusive Frequency
test('Dynamic Category Preferences use 0.45*Freq + 0.25*Qty + 0.30*Recency with non-exclusive frequencies', () => {
  const now = Date.now();
  const sampleOrders: Order[] = [
    {
      id: 'ORD-1',
      date: new Date(now - 2 * 86_400_000).toISOString(),
      status: 'Delivered',
      items: [
        { productId: 'avocados', name: 'Avocados', quantity: 2, price: 240 },
        { productId: 'greek-yogurt', name: 'Yogurt', quantity: 2, price: 180 },
      ],
      subtotal: 840,
      discount: 0,
      deliveryFee: 0,
      total: 840,
    },
    {
      id: 'ORD-2',
      date: new Date(now - 5 * 86_400_000).toISOString(),
      status: 'Delivered',
      items: [
        { productId: 'avocados', name: 'Avocados', quantity: 1, price: 240 },
        { productId: 'greek-yogurt', name: 'Yogurt', quantity: 1, price: 180 },
      ],
      subtotal: 420,
      discount: 0,
      deliveryFee: 0,
      total: 420,
    },
  ];

  const scores = computeCategoryPreferences({ orders: sampleOrders, nowMs: now });
  const produce = scores.find((s) => s.category === 'Fruits & Vegetables')!;
  const dairy = scores.find((s) => s.category === 'Dairy & Eggs')!;

  assert.equal(produce.orderFrequency, 1, 'Fruits & Vegetables present in 2/2 orders = 1.0');
  assert.equal(dairy.orderFrequency, 1, 'Dairy & Eggs present in 2/2 orders = 1.0');
  assert.ok(
    produce.orderFrequency + dairy.orderFrequency > 1,
    'Non-exclusive frequencies naturally exceed 100% sum across multi-category orders'
  );
  assert.ok(produce.score > 0.8 && dairy.score > 0.8);
});

// 2. Three-Stage Cold-Start Detection
test('3-stage cold-start detector ramps smoothly from Stage 1 to Stage 3', () => {
  const s1 = determineColdStartStage(0, 0);
  const s2 = determineColdStartStage(1, 5);
  const s3 = determineColdStartStage(4, 15);

  assert.equal(s1.stage, 'stage_1_zero');
  assert.equal(s1.confidenceWeight, 0);
  assert.equal(s2.stage, 'stage_2_early');
  assert.ok(s2.confidenceWeight > 0 && s2.confidenceWeight < 0.7);
  assert.equal(s3.stage, 'stage_3_established');
  assert.ok(s3.confidenceWeight >= 0.7);
});

// 3. Buy Again Replenishment Intelligence (gentle phrasing + recent purchase guard)
test('Buy Again replenishment avoids items bought <2 days ago and never says you ran out', () => {
  const now = Date.now();
  const orders: Order[] = [
    {
      id: 'ORD-NEW',
      date: new Date(now - 0.5 * 86_400_000).toISOString(),
      status: 'Delivered',
      items: [{ productId: 'toned-milk', name: 'Toned Milk', quantity: 2, price: 68 }],
      subtotal: 136,
      discount: 0,
      deliveryFee: 0,
      total: 136,
    },
    {
      id: 'ORD-OLD-1',
      date: new Date(now - 9 * 86_400_000).toISOString(),
      status: 'Delivered',
      items: [{ productId: 'greek-yogurt', name: 'Greek Yogurt', quantity: 2, price: 180 }],
      subtotal: 360,
      discount: 0,
      deliveryFee: 0,
      total: 360,
    },
    {
      id: 'ORD-OLD-2',
      date: new Date(now - 18 * 86_400_000).toISOString(),
      status: 'Delivered',
      items: [{ productId: 'greek-yogurt', name: 'Greek Yogurt', quantity: 2, price: 180 }],
      subtotal: 360,
      discount: 0,
      deliveryFee: 0,
      total: 360,
    },
  ];

  const suggestions = computeBuyAgainSuggestions({ orders, limit: 4, nowMs: now });
  assert.ok(suggestions.length >= 1);
  assert.equal(suggestions[0].product.id, 'greek-yogurt');
  assert.equal(suggestions[0].typicalQuantity, 2);
  for (const s of suggestions) {
    assert.ok(!/ran out/i.test(s.gentleMessage), 'Must use gentle replenishment wording');
  }
});

// 4. Controlled Refresh preserves category order, rotates products, never retrains
test('Controlled Refresh preserves category order, rotates displayed products, and never retrains', () => {
  const maya = CUSTOMER_PERSONAS[0];
  const versionBefore = modelRegistry.getActiveVersionId();
  const profile = buildCustomerBehaviourProfile({
    userId: maya.id,
    orders: maya.initialOrders,
    interactions: [],
    favouriteCategories: maya.initialPrefs.favouriteCategories,
  });

  const candidates = getHybridRecommendations({
    userId: maya.id,
    prefs: maya.initialPrefs,
    orders: maya.initialOrders,
    limit: 40,
  });

  const sess0 = createRefreshSession(maya.id, profile.categoryPreferences);
  const firstPick = applyControlledRefreshRotation({ candidates, session: sess0, limit: 8 });
  const firstCatPick = rotateCategoryProducts({
    category: sess0.categoryOrder[0],
    candidates,
    session: sess0,
    perCategoryLimit: 4,
  });

  const sess1 = advanceRefreshSession(
    sess0,
    [...firstPick.map((p) => p.product.id), ...firstCatPick.map((p) => p.product.id)],
    profile.categoryPreferences
  );
  const secondPick = applyControlledRefreshRotation({ candidates, session: sess1, limit: 8 });

  assert.deepEqual(
    sess1.categoryOrder,
    sess0.categoryOrder,
    'Category hierarchy must remain strictly stable across refresh'
  );
  assert.notDeepEqual(
    firstPick.map((p) => p.product.id),
    secondPick.map((p) => p.product.id),
    'Displayed products should rotate on refresh'
  );
  assert.equal(
    modelRegistry.getActiveVersionId(),
    versionBefore,
    'Refresh must never retrain or change active model version'
  );
});

// 5. Implicit ALS, Explainable Payload, New-Product Discovery, Advanced Basket & Segmented Eval
test('Implicit ALS, traceable explanations, new-product discovery, and segmented evaluation work cleanly', () => {
  const alsScore = implicitAlsModel.predict('maya', 'greek-yogurt');
  assert.ok(alsScore >= 0 && alsScore <= 1, 'ALS score must be normalized in [0, 1]');

  const maya = CUSTOMER_PERSONAS[0];
  const recs = getHybridRecommendations({
    userId: maya.id,
    prefs: maya.initialPrefs,
    orders: maya.initialOrders,
    limit: 6,
  });
  assert.ok(recs.length > 0);
  for (const r of recs) {
    assert.ok(r.explanationPayload, 'Every recommendation must include explanationPayload');
    assert.equal(r.explanationPayload.product_id, r.product.id);
    assert.ok(r.explanationPayload.reasons.length > 0);
    assert.ok(r.explanationPayload.model_version.length > 0);
  }

  const newItems1 = getNewProductDiscovery({
    userId: maya.id,
    orders: maya.initialOrders,
    limit: 4,
    recordExposure: true,
  });
  assert.ok(newItems1.length > 0);
  assert.ok(newItems1.every((n) => n.product.isNewProduct));
  assert.ok(newItems1.every((n) => n.exposureCount >= 1));

  const advBasket = getAdvancedBasketCompletion({
    cartItems: [{ productId: 'artisan-sourdough', quantity: 1 }],
    customerOrders: maya.initialOrders,
    limit: 6,
  });
  assert.ok(advBasket.length > 0);
  assert.ok(advBasket.some((a) => a.suggestionType === 'complementary'));

  const segEval = runSegmentedOfflineEvaluation();
  assert.equal(segEval.length, 5);
});

// 6. Friends Collaboration: Normalized Aggregation, Consent Privacy & Equal vs Custom Weights
test('Friends group engine normalizes heavy vs light shoppers and enforces member consent privacy', () => {
  const heavyOrders: Order[] = Array.from({ length: 20 }, (_, i) => ({
    id: `H-${i}`,
    date: new Date(Date.now() - (i + 1) * 86_400_000).toISOString(),
    status: 'Delivered',
    items: [{ productId: 'avocados', name: 'Avocados', quantity: 3, price: 240 }],
    subtotal: 720,
    discount: 0,
    deliveryFee: 0,
    total: 720,
  }));
  const lightOrders: Order[] = [
    {
      id: 'L-1',
      date: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      status: 'Delivered',
      items: [{ productId: 'greek-yogurt', name: 'Yogurt', quantity: 1, price: 180 }],
      subtotal: 180,
      discount: 0,
      deliveryFee: 0,
      total: 180,
    },
  ];

  const group: FriendGroup = {
    id: 'test-grp',
    name: 'Test Group',
    description: 'Fairness & privacy test',
    ownerId: 'heavy',
    weightMode: 'equal',
    budgetInr: 1200,
    members: [
      {
        userId: 'heavy',
        displayName: 'Heavy Shopper',
        role: 'owner',
        weight: 1,
        consentSharedPreferences: true,
        joinedAt: new Date().toISOString(),
      },
      {
        userId: 'light',
        displayName: 'Light Shopper',
        role: 'member',
        weight: 1,
        consentSharedPreferences: true,
        joinedAt: new Date().toISOString(),
      },
    ],
    sharedCart: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const sources = [
    {
      userId: 'heavy',
      displayName: 'Heavy Shopper',
      orders: heavyOrders,
      favouriteCategories: [],
      consentSharedPreferences: true,
      weight: 1,
    },
    {
      userId: 'light',
      displayName: 'Light Shopper',
      orders: lightOrders,
      favouriteCategories: [],
      consentSharedPreferences: true,
      weight: 1,
    },
  ];

  const equalProf = computeGroupCategoryProfile(group, sources);
  const produceScore = equalProf.categoryScores.find((c) => c.category === 'Fruits & Vegetables')!.score;
  const dairyScore = equalProf.categoryScores.find((c) => c.category === 'Dairy & Eggs')!.score;
  assert.ok(
    Math.abs(produceScore - dairyScore) < 0.05,
    `Equal weights must balance heavy (${produceScore}) and light (${dairyScore}) shoppers`
  );

  // Revoke consent for heavy shopper -> immediately excluded
  const revokedSources = [
    { ...sources[0], consentSharedPreferences: false },
    sources[1],
  ];
  const revokedRecs = getGroupRecommendations({
    group,
    memberSources: revokedSources,
    modelVersion: 'test-v1',
    limit: 6,
  });
  assert.equal(revokedRecs.includedMemberCount, 1);
  assert.equal(revokedRecs.excludedForPrivacyCount, 1);
  // Private order IDs must never appear in group response
  const serialized = JSON.stringify(revokedRecs);
  assert.ok(!serialized.includes('H-0') && !serialized.includes('L-1'));
});

// 7. Full REST API Integration + Admin Auth Guard + Concurrent Performance Load Test
test('New Recommendation, Group, Behaviour, Admin Retrain/Rollback APIs & Performance Load Test', async () => {
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Home dashboard API
    const homeRes = await fetch(`${baseUrl}/api/recommendations/home/maya`);
    assert.equal(homeRes.status, 200);
    const homeJson = await homeRes.json();
    assert.equal(homeJson.ok, true);
    assert.ok(Array.isArray(homeJson.recommendedForYou) && homeJson.recommendedForYou.length > 0);
    assert.ok(Array.isArray(homeJson.favouriteCategories) && homeJson.favouriteCategories.length > 0);
    assert.ok(homeJson.behaviourProfile);

    // Popular, Category, FBT, Basket, Buy Again, Explain
    const [popRes, catRes, fbtRes, basketRes, buyAgainRes, explainRes] = await Promise.all([
      fetch(`${baseUrl}/api/recommendations/popular?limit=5`),
      fetch(`${baseUrl}/api/recommendations/category/maya?category=Dairy%20%26%20Eggs&limit=4`),
      fetch(`${baseUrl}/api/recommendations/fbt?product_id=artisan-sourdough&limit=4`),
      fetch(`${baseUrl}/api/recommendations/basket/maya?limit=4`),
      fetch(`${baseUrl}/api/recommendations/buy-again/maya?limit=4`),
      fetch(`${baseUrl}/api/recommendations/explain/greek-yogurt?userId=maya`),
    ]);
    assert.equal(popRes.status, 200);
    assert.equal(catRes.status, 200);
    assert.equal(fbtRes.status, 200);
    assert.equal(basketRes.status, 200);
    assert.equal(buyAgainRes.status, 200);
    assert.equal(explainRes.status, 200);
    const explainJson = await explainRes.json();
    assert.equal(explainJson.explanation.product_id, 'greek-yogurt');

    // Controlled Refresh API
    const refreshRes = await fetch(`${baseUrl}/api/recommendations/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'maya', limit: 6 }),
    });
    assert.equal(refreshRes.status, 200);
    const refreshJson = await refreshRes.json();
    assert.equal(refreshJson.ok, true);
    assert.ok(refreshJson.refreshSession.refreshCount >= 1);

    // 7-type Feedback + Reverse Exclusion
    const fbRes = await fetch(`${baseUrl}/api/recommendations/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: 'maya',
        productId: 'greek-yogurt',
        feedbackType: 'dont_recommend_again',
      }),
    });
    assert.equal(fbRes.status, 200);
    const undoFbRes = await fetch(`${baseUrl}/api/recommendations/feedback/maya/greek-yogurt`, {
      method: 'DELETE',
    });
    assert.equal(undoFbRes.status, 200);

    // Admin Guard on Retrain (403 unauthorized, 200 authorized + rollback)
    const unauthRetrain = await fetch(`${baseUrl}/api/recommendations/retrain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-email': 'shopper@example.com' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthRetrain.status, 403, 'Non-admin must receive 403 on retrain');

    const authRetrain = await fetch(`${baseUrl}/api/recommendations/retrain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-email': 'srakshitha912@gmail.com' },
      body: JSON.stringify({ datasetSource: 'integration_test' }),
    });
    assert.equal(authRetrain.status, 200);
    const retrainJson = await authRetrain.json();
    assert.equal(retrainJson.ok, true);

    const versionsRes = await fetch(`${baseUrl}/api/models/versions`);
    assert.equal(versionsRes.status, 200);
    const versionsJson = await versionsRes.json();
    assert.ok(versionsJson.versions.length >= 2);

    const rollbackRes = await fetch(`${baseUrl}/api/models/rollback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-email': 'srakshitha912@gmail.com' },
    });
    assert.equal(rollbackRes.status, 200);

    // Groups API & Shared Cart Isolation from Personal Cart
    const cartBeforeRes = await fetch(`${baseUrl}/api/cart/maya`);
    const cartBefore = await cartBeforeRes.json();

    const grpRecRes = await fetch(`${baseUrl}/api/recommendations/group/weekend-housemates`);
    assert.equal(grpRecRes.status, 200);
    const grpRecJson = await grpRecRes.json();
    assert.equal(grpRecJson.includedMemberCount, 2);
    assert.equal(grpRecJson.excludedForPrivacyCount, 1);

    const sharedCartMut = await fetch(`${baseUrl}/api/groups/weekend-housemates/cart`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', productId: 'avocados', quantity: 2 }),
    });
    assert.equal(sharedCartMut.status, 200);

    const cartAfterRes = await fetch(`${baseUrl}/api/cart/maya`);
    const cartAfter = await cartAfterRes.json();
    assert.deepEqual(
      cartAfter.cart,
      cartBefore.cart,
      'Mutating shared group cart must never modify personal cart'
    );

    // Behaviour & Order Event Ingestion API
    const orderEventRes = await fetch(`${baseUrl}/api/events/order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: 'arjun',
        order: {
          id: '#FC-EVT-101',
          date: new Date().toISOString(),
          status: 'Delivered',
          items: [
            { productId: 'toned-milk', name: 'Toned Milk', quantity: 2, price: 68 },
            { productId: 'avocados', name: 'Avocados', quantity: 1, price: 240 },
          ],
          subtotal: 376,
          discount: 0,
          deliveryFee: 0,
          total: 376,
        },
      }),
    });
    assert.equal(orderEventRes.status, 200);
    const behRes = await fetch(`${baseUrl}/api/behaviour/arjun`);
    assert.equal(behRes.status, 200);
    const behJson = await behRes.json();
    assert.ok(behJson.profile.totalOrders >= 1);

    // Concurrent Performance Benchmark (120 mixed requests across 4 key endpoints)
    const endpoints = [
      '/api/recommendations/home/maya',
      '/api/recommendations/category/maya?category=Fruits%20%26%20Vegetables&limit=6',
      '/api/recommendations/fbt?product_id=artisan-sourdough&limit=4',
      '/api/recommendations/group/weekend-housemates',
    ];
    const latencies: number[] = [];
    const totalRequests = 120;
    const benchStart = performance.now();
    // Run in concurrent batches of 15
    for (let batch = 0; batch < totalRequests / 15; batch++) {
      await Promise.all(
        Array.from({ length: 15 }, async (_, i) => {
          const url = `${baseUrl}${endpoints[(batch * 15 + i) % endpoints.length]}`;
          const t0 = performance.now();
          const r = await fetch(url);
          assert.equal(r.status, 200);
          await r.json();
          latencies.push(performance.now() - t0);
        })
      );
    }
    const totalMs = performance.now() - benchStart;
    latencies.sort((a, b) => a - b);
    const p50 = latencies[Math.floor(latencies.length * 0.5)];
    const p95 = latencies[Math.floor(latencies.length * 0.95)];
    const p99 = latencies[Math.floor(latencies.length * 0.99)];
    const throughput = (totalRequests / (totalMs / 1000)).toFixed(1);

    console.log(
      `[BENCHMARK] ${totalRequests} concurrent requests | p50=${p50.toFixed(2)}ms | p95=${p95.toFixed(2)}ms | p99=${p99.toFixed(2)}ms | throughput=${throughput} req/s`
    );
    assert.ok(p95 < 200, `Expected p95 < 200ms, got ${p95.toFixed(2)}ms`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// 8. Real Photography Integrity, Landing Page Entry & Customer-Portal Admin Isolation
test('Every catalogue product resolves to an existing real local photograph and customer UI hides Admin portal', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { ALL_LOCAL_IMAGE_PATHS, resolveProductPhoto } = await import('../src/data/productPhotos');

  // Verify every declared studio photo exists on disk and is non-empty
  assert.ok(ALL_LOCAL_IMAGE_PATHS.length >= 10, 'Expected at least 10 local studio grocery photos');
  for (const webPath of ALL_LOCAL_IMAGE_PATHS) {
    assert.ok(webPath.startsWith('/src/assets/images/'), `Unexpected photo path: ${webPath}`);
    const absPath = path.resolve(process.cwd(), webPath.replace(/^\//, ''));
    assert.ok(fs.existsSync(absPath), `Missing photo file on disk: ${absPath}`);
    assert.ok(fs.statSync(absPath).size > 5000, `Photo file appears empty or corrupt: ${absPath}`);
  }

  // Verify every single product in PRODUCTS resolves to an existing real image file
  for (const prod of PRODUCTS) {
    const resolved = resolveProductPhoto(prod);
    assert.ok(resolved.startsWith('/src/assets/images/'), `Product ${prod.id} must use a real local photo`);
    const absPath = path.resolve(process.cwd(), resolved.replace(/^\//, ''));
    assert.ok(fs.existsSync(absPath), `Photo for product ${prod.id} missing on disk: ${absPath}`);
  }

  // Verify customer Footer has zero admin links and App defaults to landing page
  const footerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Footer.tsx'), 'utf8');
  assert.ok(!/onNavigate\(['"]admin['"]\)/.test(footerSrc), 'Customer Footer must never link to admin portal');
  assert.ok(!/Analytics Dashboard/i.test(footerSrc), 'Customer Footer must not advertise Admin Analytics Dashboard');

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes("return 'landing';"), 'App must display the Landing Page first by default');
});

