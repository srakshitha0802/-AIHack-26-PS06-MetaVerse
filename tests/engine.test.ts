import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CUSTOMER_PERSONAS, PRODUCTS } from '../src/data/products';
import {
  calculateCartSummary,
  getBasketCompletionSuggestions,
  getHybridRecommendations,
  getSimilarProducts,
  PRECOMPUTED_EVALUATION,
} from '../src/engine/recommender';
import {
  addToCartTool,
  analyzeProductTool,
  clearCartTool,
  getBasketRecsForUser,
  placeOrderTool,
  processShoppingListTool,
  removeFromCartTool,
  saveRegularBrandPreference,
  searchCatalogue,
  updateCartQuantityTool,
} from '../server/store';
import {
  analyzeNaturalLanguageQuery,
  bm25SearchCatalogue,
  getBanditScore,
  neuralCfModel,
  recordBanditFeedback,
} from '../src/engine/advancedMl';
import { runSemanticRagSearch } from '../server/ragEngine';
import { handleMcpRpcRequest } from '../server/mcpServer';

describe('FreshCart AI — Catalogue, Hybrid ML Engine, FP-Growth & Voice Tool Safety', () => {
  it('has deduplicated products across all 12 supermarket categories', () => {
    const categories = new Set(PRODUCTS.map((p) => p.category));
    assert.equal(categories.size, 12);
    assert.ok(categories.has('Fruits & Vegetables'));
    assert.ok(categories.has('Dairy & Eggs'));
    assert.ok(categories.has('Staples & Pantry'));
    assert.ok(categories.has('Bakery'));
    assert.ok(categories.has('Snacks'));
    assert.ok(categories.has('Instant & Breakfast'));
    assert.ok(categories.has('Beverages'));
    assert.ok(categories.has('Meat & Frozen'));
    assert.ok(categories.has('Personal Care'));
    assert.ok(categories.has('Household'));
    assert.ok(categories.has('Baby & Pet Care'));
    assert.ok(categories.has('Home & Stationery'));

    const ids = new Set(PRODUCTS.map((p) => p.id));
    const names = new Set(PRODUCTS.map((p) => p.name.trim().toLowerCase()));
    assert.equal(ids.size, PRODUCTS.length, 'Product IDs must be unique');
    assert.equal(names.size, PRODUCTS.length, 'Product names must not repeat');
    assert.ok(PRODUCTS.length >= 250, `Expected full catalogue >= 250 items, got ${PRODUCTS.length}`);
  });

  it('produces personalised and distinct recommendations for different customers & cold-start users', () => {
    const maya = CUSTOMER_PERSONAS.find((p) => p.id === 'maya')!;
    const arjun = CUSTOMER_PERSONAS.find((p) => p.id === 'arjun')!;
    const priya = CUSTOMER_PERSONAS.find((p) => p.id === 'priya')!;

    const t0 = performance.now();
    const mayaRecs = getHybridRecommendations({
      userId: maya.id,
      prefs: maya.initialPrefs,
      coldStartAisles: maya.initialColdStartAisles,
      limit: 6,
    });
    const elapsedMs = performance.now() - t0;

    const arjunRecs = getHybridRecommendations({
      userId: arjun.id,
      prefs: arjun.initialPrefs,
      coldStartAisles: arjun.initialColdStartAisles,
      limit: 6,
    });
    const priyaRecs = getHybridRecommendations({
      userId: priya.id,
      prefs: priya.initialPrefs,
      coldStartAisles: priya.initialColdStartAisles,
      limit: 6,
    });

    assert.equal(mayaRecs.length, 6);
    assert.equal(arjunRecs.length, 6);
    assert.equal(priyaRecs.length, 6);
    assert.ok(elapsedMs < 200, `Recommendation latency ${elapsedMs}ms exceeded 200ms target`);

    const mayaTop3 = mayaRecs.slice(0, 3).map((r) => r.product.id).join(',');
    const priyaTop3 = priyaRecs.slice(0, 3).map((r) => r.product.id).join(',');
    assert.notEqual(mayaTop3, priyaTop3, 'Different customer personas should receive distinct top recommendations');
    assert.equal(priyaRecs[0].reasonType, 'cold-start', 'Cold-start user should trigger cold-start reasoning');
  });

  it('mines FP-Growth basket completion rules and never recommends items already in the cart', () => {
    const cartIds = ['whole-wheat-bread', 'butter'];
    const suggestions = getBasketCompletionSuggestions(cartIds, 3);
    assert.equal(suggestions.length, 3);

    for (const s of suggestions) {
      assert.ok(!cartIds.includes(s.product.id), `Recommended ${s.product.id} which is already in cart`);
      assert.ok(s.confidence > 0 && s.lift > 0);
    }
    const ids = suggestions.map((s) => s.product.id);
    assert.ok(ids.includes('strawberry-jam'), 'Bread + Butter basket should recommend Strawberry Jam');
  });

  it('returns similar products using TF-IDF cosine similarity without self-match', () => {
    const sim = getSimilarProducts('toned-milk', 4);
    assert.equal(sim.length, 4);
    assert.ok(sim.every((p) => p.id !== 'toned-milk'));
    assert.ok(sim.some((p) => p.id === 'full-cream-milk' || p.id === 'amul-taaza-milk'));
  });

  it('asks brand preference for new customers asking for milk, and auto-adds regular brand for habitual shoppers', () => {
    // New customer (no regular milk brand yet) -> must ask which brand
    const newShopper = `new_shopper_${Date.now()}`;
    const askBrand = searchCatalogue({ query: 'milk', userId: newShopper });
    assert.equal(askBrand.ambiguous, true);
    assert.ok(askBrand.matches.some((p) => p.brand === 'Amul'));
    assert.ok(askBrand.matches.some((p) => p.brand === 'Nandini'));
    assert.ok(askBrand.matches.some((p) => p.brand === 'Country Delight'));

    // Multilingual milk query (Hindi/Telugu/Tamil/Kannada) also triggers brand choice for new shopper
    assert.equal(searchCatalogue({ query: 'दूध', userId: newShopper }).ambiguous, true);
    assert.equal(searchCatalogue({ query: 'పాలు', userId: newShopper }).ambiguous, true);
    assert.equal(searchCatalogue({ query: 'பால்', userId: newShopper }).ambiguous, true);
    assert.equal(searchCatalogue({ query: 'ಹಾಲು', userId: newShopper }).ambiguous, true);

    // Habitual shopper (Arjun buys Meadowbrook Toned Milk regularly) -> auto-selects directly!
    const arjunMilk = searchCatalogue({ query: 'milk', userId: 'arjun' });
    assert.equal(arjunMilk.ambiguous, false);
    assert.equal(arjunMilk.autoSelectedRegular?.productId, 'toned-milk');
    assert.equal(arjunMilk.matches[0]?.id, 'toned-milk');

    const under100 = searchCatalogue({ maxPrice: 100, inStockOnly: true });
    assert.ok(under100.matches.length > 0);
    assert.ok(under100.matches.every((p) => p.price <= 100 && p.stock > 0));
  });

  it('processes full multi-item shopping lists optimally and learns brand choices for future orders', () => {
    const shopper = `list_shopper_${Date.now()}`;

    // First order: asks for milk + onions + basmati rice + eggs
    const firstList = processShoppingListTool(shopper, [
      { itemName: 'milk', quantity: 2 },
      { itemName: 'onions', quantity: 1 },
      { itemName: 'basmati rice', quantity: 1 },
      { itemName: 'eggs', quantity: 1 },
    ]);

    // Clear items added immediately; milk awaits brand choice
    assert.equal(firstList.addedItems.length, 3);
    assert.equal(firstList.needsBrandChoice.length, 1);
    assert.equal(firstList.needsBrandChoice[0].family, 'milk');
    assert.ok(firstList.needsBrandChoice[0].options.some((o) => o.brand === 'Amul'));

    // Customer selects Amul milk -> saved as their regular brand
    const saved = saveRegularBrandPreference(shopper, 'amul-taaza-milk');
    assert.equal(saved.ok, true);

    // Next time they just say "Add 2 litres milk" -> auto-adds Amul directly without asking!
    const secondList = processShoppingListTool(shopper, [{ itemName: 'milk', quantity: 2 }]);
    assert.equal(secondList.needsBrandChoice.length, 0);
    assert.equal(secondList.addedItems.length, 1);
    assert.equal(secondList.addedItems[0].productId, 'amul-taaza-milk');
    assert.equal(secondList.addedItems[0].usedRegularBrand, true);
  });

  it('enforces stock availability, valid quantities, and confirmation guards on cart mutations', () => {
    const testUser = `test_user_${Date.now()}`;

    // Reject out-of-stock dark-chocolate
    const oosRes = addToCartTool(testUser, 'dark-chocolate', 1);
    assert.equal(oosRes.ok, false);
    assert.match(oosRes.error || '', /out of stock/i);

    // Reject invalid quantity
    const badQtyRes = addToCartTool(testUser, 'toned-milk', 0);
    assert.equal(badQtyRes.ok, false);

    // Add valid items and verify deterministic totals
    const addMilk = addToCartTool(testUser, 'toned-milk', 2);
    assert.equal(addMilk.ok, true);
    const addBread = addToCartTool(testUser, 'whole-wheat-bread', 1);
    assert.equal(addBread.ok, true);
    const addEggs = addToCartTool(testUser, 'farm-eggs', 1);
    assert.equal(addEggs.ok, true);

    assert.equal(addEggs.cartSummary.subtotal, 255);
    assert.equal(addEggs.cartSummary.itemCount, 4);

    // Update quantity & remove
    const upd = updateCartQuantityTool(testUser, 'toned-milk', 3);
    assert.equal(upd.ok, true);
    const rem = removeFromCartTool(testUser, 'whole-wheat-bread');
    assert.equal(rem.ok, true);

    // Confirmation guard for clear_cart & place_order
    const unconfirmedClear = clearCartTool(testUser, false);
    assert.equal(unconfirmedClear.ok, false);
    assert.equal(unconfirmedClear.requiresConfirmation, true);

    const unconfirmedOrder = placeOrderTool(testUser, false);
    assert.equal(unconfirmedOrder.ok, false);
    assert.equal(unconfirmedOrder.requiresConfirmation, true);

    const confirmedOrder = placeOrderTool(testUser, true);
    assert.equal(confirmedOrder.ok, true);
    assert.ok(confirmedOrder.order?.id.startsWith('#FC-'));
    assert.equal(confirmedOrder.cartSummary.itemCount, 0);
  });

  it('computes deterministic cart summaries and chronological offline ML benchmarks', () => {
    const summary = calculateCartSummary([
      { productId: 'sourdough', quantity: 1, source: 'bundle' },
      { productId: 'butter', quantity: 1, source: 'bundle' },
      { productId: 'strawberry-jam', quantity: 1, source: 'bundle' },
    ]);
    assert.equal(summary.subtotal, 610);
    assert.equal(summary.deliveryFee, 0);
    assert.equal(summary.discount, 49);
    assert.equal(summary.total, 561);

    assert.equal(PRECOMPUTED_EVALUATION.length, 5);
    assert.ok(PRECOMPUTED_EVALUATION.some((row) => row.isActive && row.model.includes('Neural Hybrid')));
  });

  it('analyzes 2 kgs of tomatoes accurately (Fresh Tomatoes 1kg × 2 = ₹90) with cherry tomato alternative', () => {
    const analysis = analyzeProductTool('maya', {
      query: '2 kgs of tomatoes',
      requestedQuantity: 2,
      requestedUnit: 'kg',
    });
    assert.equal(analysis.found, true);
    assert.equal(analysis.primary?.productId, 'fresh-tomato');
    assert.equal(analysis.primary?.packsNeeded, 2);
    assert.equal(analysis.primary?.unitPrice, 45);
    assert.equal(analysis.primary?.totalPrice, 90);
    assert.ok(analysis.alternatives.some((a) => a.productId === 'tomatoes'));
  });

  it('immediately adds purchased order items to Frequently Bought Together pairings', () => {
    const shopper = `fbt_live_shopper_${Date.now()}`;
    // Place an order containing 3 distinct items (fresh-tomato, red-onions, daawat-basmati-rice)
    assert.equal(addToCartTool(shopper, 'fresh-tomato', 2).ok, true);
    assert.equal(addToCartTool(shopper, 'red-onions', 1).ok, true);
    assert.equal(addToCartTool(shopper, 'daawat-basmati-rice', 1).ok, true);

    const placed = placeOrderTool(shopper, true);
    assert.equal(placed.ok, true);
    assert.ok(placed.order?.id.startsWith('#FC-'));

    // 1. With an empty cart right after ordering, FBT surfaces items from the previous order
    const emptyCartFbt = getBasketRecsForUser(shopper, [], 4);
    assert.ok(emptyCartFbt.length >= 3);
    assert.ok(
      emptyCartFbt.some((s) => s.fromPreviousOrder && s.sourceOrderId === placed.order?.id),
      'Empty-cart FBT should include items from the newly placed order'
    );

    // 2. When the shopper later adds just tomatoes, FBT immediately surfaces onions & basmati rice from that order!
    const tomatoCartFbt = getBasketRecsForUser(shopper, ['fresh-tomato'], 4);
    const suggestedIds = tomatoCartFbt.map((s) => s.product.id);
    assert.ok(
      suggestedIds.includes('red-onions') && suggestedIds.includes('daawat-basmati-rice'),
      `Expected red-onions and daawat-basmati-rice in FBT, got ${suggestedIds.join(', ')}`
    );
    assert.ok(
      tomatoCartFbt.some((s) => s.product.id === 'red-onions' && s.fromPreviousOrder === true),
      'Companion item from previous order must be flagged fromPreviousOrder'
    );
  });

  it('trains Neural CF (GMF + MLP) online and updates UCB1 Contextual Multi-Armed Bandit rewards', () => {
    const diagBefore = neuralCfModel.getDiagnostics();
    assert.ok(diagBefore.itemsEmbedded >= 250);
    assert.equal(diagBefore.latentDim, 12);
    assert.ok(diagBefore.sgdUpdates > 0);

    const testUid = `ncf_user_${Date.now()}`;
    const scoreBefore = neuralCfModel.predict(testUid, 'fresh-tomato');
    assert.ok(scoreBefore >= 0 && scoreBefore <= 1);

    neuralCfModel.ingestOrderOnline(testUid, ['fresh-tomato', 'red-onions']);
    const scoreAfter = neuralCfModel.predict(testUid, 'fresh-tomato');
    assert.ok(
      scoreAfter >= scoreBefore,
      `Expected NCF score after positive order update (${scoreAfter}) >= before (${scoreBefore})`
    );

    const banditBefore = getBanditScore('fresh-tomato');
    recordBanditFeedback('fresh-tomato', 1.0);
    const banditAfter = getBanditScore('fresh-tomato');
    assert.ok(banditBefore >= 0 && banditAfter >= 0);
  });

  it('corrects fuzzy typos, extracts entities, and retrieves culinary ingredients via NLP + BM25+ RAG', async () => {
    const parsedTypo = analyzeNaturalLanguageQuery('I want 2 kgs tomatos under 150');
    assert.equal(parsedTypo.detectedQuantity, 2);
    assert.equal(parsedTypo.detectedUnit, 'kg');
    assert.equal(parsedTypo.maxPriceInr, 150);
    assert.ok(
      parsedTypo.correctedTokens.some((c) => c.raw === 'tomatos' && c.corrected === 'tomato'),
      'Expected fuzzy Levenshtein correction for "tomatos" -> "tomato"'
    );

    const parsedRecipe = analyzeNaturalLanguageQuery('ingredients for tomato curry');
    assert.equal(parsedRecipe.intent, 'recipe_rag');
    assert.ok(parsedRecipe.culinaryContext?.toLowerCase().includes('curry'));
    const bm25Hits = bm25SearchCatalogue(parsedRecipe, 6);
    assert.ok(bm25Hits.length > 0);
    assert.ok(bm25Hits.some((h) => h.product.id === 'fresh-tomato' || h.product.id === 'red-onions'));

    // Deterministic lexical mode test (no network required in unit test)
    const rag = await runSemanticRagSearch({
      query: 'ingredients for tomato curry',
      limit: 5,
      useDenseEmbeddings: false,
    });
    assert.equal(rag.ok, true);
    assert.ok(rag.results.length > 0);
    assert.equal(rag.retrievalMode, 'bm25_nlp_lexical');
  });

  it('serves compliant MCP JSON-RPC 2.0 initialize, tools/list, tools/call, resources/read, and prompts/get', async () => {
    const initRes = await handleMcpRpcRequest({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    assert.equal(initRes.jsonrpc, '2.0');
    assert.equal(initRes.result?.protocolVersion, '2024-11-05');

    const toolsRes = await handleMcpRpcRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = (toolsRes.result?.tools as Array<{ name: string }>) || [];
    assert.ok(tools.some((t) => t.name === 'semantic_rag_search'));
    assert.ok(tools.some((t) => t.name === 'get_frequently_bought_together'));
    assert.ok(tools.some((t) => t.name === 'get_neural_recommendations'));

    const callRes = await handleMcpRpcRequest({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'analyze_product',
        arguments: { query: '2 kgs of tomatoes', requestedQuantity: 2, requestedUnit: 'kg' },
      },
    });
    const structured = callRes.result?.structuredContent as { primary?: { totalPrice?: number } };
    assert.equal(structured?.primary?.totalPrice, 90);

    const resRead = await handleMcpRpcRequest({
      jsonrpc: '2.0',
      id: 4,
      method: 'resources/read',
      params: { uri: 'freshcart://ml/architecture' },
    });
    assert.ok(Array.isArray(resRead.result?.contents));

    const promptRes = await handleMcpRpcRequest({
      jsonrpc: '2.0',
      id: 5,
      method: 'prompts/get',
      params: { name: 'meal_plan_rag_shopping', arguments: { dish: 'tomato curry', budgetInr: '150' } },
    });
    assert.ok(Array.isArray(promptRes.result?.messages));
  });
});
