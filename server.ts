import crypto from 'crypto';
import dotenv from 'dotenv';

const baseEnv = dotenv.config();
if (baseEnv.parsed) {
  for (const [key, value] of Object.entries(baseEnv.parsed)) {
    const current = (process.env[key] || '').trim();
    if (!current || current === 'MY_GEMINI_API_KEY' || current === 'MY_APP_URL') {
      process.env[key] = value;
    }
  }
}
const localEnv = dotenv.config({ path: '.env.local' });
if (localEnv.parsed) {
  for (const [key, value] of Object.entries(localEnv.parsed)) {
    const current = (process.env[key] || '').trim();
    if (!current || current === 'MY_GEMINI_API_KEY' || current === 'MY_APP_URL') {
      process.env[key] = value;
    }
  }
}
import http from 'http';
import express, { NextFunction, Request, Response, Router } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { PRODUCTS, QUARANTINED_PRODUCTS } from './src/data/products';
import {
  calculateCartSummary,
  getLatencyPercentiles,
  PRECOMPUTED_EVALUATION,
  recordApiLatency,
} from './src/engine/recommender';
import { neuralCfModel } from './src/engine/advancedMl';
import { validateProductOperation } from './src/engine/productValidator';
import {
  addMemberToGroup,
  addToCartTool,
  buildAdminAnalytics,
  clearCartTool,
  createFriendGroup,
  getAdvancedBasketForUser,
  getBasketRecsForUser,
  getBehaviourProfileForUser,
  getBuyAgainForUser,
  getCategoryRecsForUser,
  getCustomerRegularBrands,
  getExplanationForUserProduct,
  getGroupById,
  getGroupRecommendationsForId,
  getHomeDashboardForUser,
  getOrInitSession,
  getPersonalizedRecsForUser,
  getPrivacyConsent,
  getSimilarProductsTool,
  ingestExternalOrderEvent,
  listGroupsForUser,
  moveSavedToCartTool,
  mutateGroupSharedCart,
  placeOrderTool,
  purgeUserActivityData,
  recordInteraction,
  refreshRecommendationsForUser,
  removeFromCartTool,
  removeMemberFromGroup,
  reverseFeedbackExclusion,
  rollbackModelVersion,
  saveForLaterTool,
  searchCatalogue,
  submitRecommendationFeedback,
  syncSessionState,
  triggerModelRetrain,
  undoLastCartActionTool,
  updateCartQuantityTool,
  updateGroupMember,
  updateGroupSettings,
  updatePrivacyConsent,
} from './server/store';
import { modelRegistry } from './src/engine/modelRegistry';
import {
  runVoiceShoppingAgent,
  synthesizeVoiceSpeech,
  transcribeVoiceAudio,
} from './server/voiceAgent';
import { attachLiveVoiceServer } from './server/liveVoiceSession';
import { identifyGroceryImage } from './server/visionService';
import { getRagDiagnostics, runSemanticRagSearch } from './server/ragEngine';
import { getMcpManifest, handleMcpRpcRequest } from './server/mcpServer';
import {
  createRateLimiter,
  getAuditLog,
  getInfraSnapshot,
  runtimeMetrics,
  securityHeadersMiddleware,
} from './server/resilience';
import {
  formatGeminiApiError,
  isGeminiApiKeyConfigured,
  isMissingGeminiKeyError,
} from './server/geminiConfig';
import {
  fetchRecsysHealth,
  fetchRecsysPopular,
  reloadRecsysModels,
  rollbackRecsysModels,
} from './server/recsysClient';
import { FeedbackType, GroceryCategory, InteractionEventType, Order, VoiceLanguage } from './src/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SUPPORTED_LANGUAGES: VoiceLanguage[] = ['en-IN', 'hi-IN', 'te-IN', 'ta-IN', 'kn-IN'];
const VALID_USER_ID = /^[a-zA-Z0-9_-]{1,128}$/;

function parseLanguage(raw: unknown): VoiceLanguage {
  return SUPPORTED_LANGUAGES.includes(raw as VoiceLanguage) ? (raw as VoiceLanguage) : 'en-IN';
}

function getIdempotencyKey(req: Request): string | undefined {
  const fromHeader = req.headers['idempotency-key'];
  if (typeof fromHeader === 'string' && fromHeader.trim()) return fromHeader.trim().slice(0, 128);
  if (typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) {
    return req.body.idempotencyKey.trim().slice(0, 128);
  }
  return undefined;
}

function validateUserIdParam(raw: string): string | null {
  const cleaned = String(raw || '').trim();
  return VALID_USER_ID.test(cleaned) ? cleaned : null;
}

export interface CreateAppOptions {
  rateLimitMax?: number;
  aiRateLimitMax?: number;
}

export function createApiApp(options: CreateAppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '10mb' }));

  const generalLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: options.rateLimitMax ?? 240,
    bucketName: 'api_general',
  });
  const aiLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: options.aiRateLimitMax ?? 35,
    bucketName: 'api_ai',
  });

  const api = Router();
  api.use(generalLimiter);

  // Health, catalogue health, and infrastructure telemetry
  api.get('/health', async (_req, res) => {
    const geminiConfigured = isGeminiApiKeyConfigured();
    const recsysService = await fetchRecsysHealth();
    res.json({
      ok: true,
      service: 'FreshCart AI Backend',
      apiVersion: 'v1',
      geminiConfigured,
      liveVoiceWsSupported: !process.env.VERCEL,
      productsCount: PRODUCTS.length,
      activeProductsCount: PRODUCTS.filter((p) => p.status === 'active').length,
      quarantinedProductsCount: QUARANTINED_PRODUCTS.length,
      latency: getLatencyPercentiles(),
      infrastructure: getInfraSnapshot(),
      recsysService,
    });
  });

  // Catalogue search & filtering
  api.get('/products', (req, res) => {
    const t0 = performance.now();
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 64) : undefined;
    const userId = typeof req.query.userId === 'string' ? req.query.userId.slice(0, 128) : undefined;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : undefined;
    const inStockOnly = req.query.inStock === 'true';
    const limit = req.query.limit ? Number(req.query.limit) : 40;

    const result = searchCatalogue({
      query: q,
      category,
      userId,
      maxPrice,
      minPrice,
      inStockOnly,
      limit,
    });
    const ms = Math.max(0.5, performance.now() - t0);
    recordApiLatency(ms);
    res.json({ ...result, latencyMs: Number(ms.toFixed(2)) });
  });

  // Hybrid Semantic RAG search (Gemini Embeddings + Okapi BM25+ RRF + Multilingual Fuzzy NLP)
  api.post('/rag/search', async (req, res) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 240) : '';
      if (!query) {
        res.status(400).json({ ok: false, error: 'Search query is required.' });
        return;
      }
      const limit =
        typeof req.body?.limit === 'number' && Number.isFinite(req.body.limit)
          ? Math.min(20, Math.max(1, Math.floor(req.body.limit)))
          : 8;
      const maxPrice =
        typeof req.body?.maxPrice === 'number' && Number.isFinite(req.body.maxPrice)
          ? req.body.maxPrice
          : undefined;
      const useDenseEmbeddings = req.body?.useDenseEmbeddings !== false;

      const ragResult = await runSemanticRagSearch({
        query,
        limit,
        maxPrice,
        useDenseEmbeddings,
      });
      recordApiLatency(Math.max(0.5, ragResult.latencyMs));
      res.json(ragResult);
    } catch (err) {
      runtimeMetrics.apiErrors += 1;
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Semantic RAG search failed.',
      });
    }
  });

  api.get('/rag/search', async (req, res) => {
    try {
      const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 240) : '';
      if (!query) {
        res.status(400).json({ ok: false, error: 'Query parameter "q" is required.' });
        return;
      }
      const limit = req.query.limit ? Math.min(20, Math.max(1, Number(req.query.limit))) : 8;
      const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
      const ragResult = await runSemanticRagSearch({ query, limit, maxPrice });
      recordApiLatency(Math.max(0.5, ragResult.latencyMs));
      res.json(ragResult);
    } catch (err) {
      runtimeMetrics.apiErrors += 1;
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Semantic RAG search failed.',
      });
    }
  });

  // Model Context Protocol (MCP) JSON-RPC 2.0 Server + Discovery Manifest
  api.get('/mcp/manifest', (_req, res) => {
    res.json({ ok: true, ...getMcpManifest() });
  });

  api.post('/mcp', async (req, res) => {
    const rpcResponse = await handleMcpRpcRequest(req.body);
    res.json(rpcResponse);
  });

  // AI/ML, Deep Learning & RAG Architecture Diagnostics
  api.get('/ml/diagnostics', async (_req, res) => {
    const recsysService = await fetchRecsysHealth();
    res.json({
      ok: true,
      neuralCf: neuralCfModel.getDiagnostics(),
      rag: getRagDiagnostics(),
      mcp: getMcpManifest(),
      chronologicalEvaluation: PRECOMPUTED_EVALUATION,
      recsysService,
    });
  });

  // Centralized Product Validation Engine endpoint
  api.post('/products/validate', (req, res) => {
    const result = validateProductOperation({
      productId: req.body?.productId,
      expectedBrand: req.body?.expectedBrand,
      expectedPackSize: req.body?.expectedPackSize,
      expectedVariant: req.body?.expectedVariant,
      expectedPrice:
        req.body?.expectedPrice !== undefined ? Number(req.body.expectedPrice) : undefined,
      requestedQuantity:
        req.body?.requestedQuantity !== undefined ? Number(req.body.requestedQuantity) : 1,
      existingCartQuantity:
        req.body?.existingCartQuantity !== undefined ? Number(req.body.existingCartQuantity) : 0,
      customerId: typeof req.body?.customerId === 'string' ? req.body.customerId : undefined,
      source: typeof req.body?.source === 'string' ? req.body.source : 'api',
    });
    res.status(result.ok ? 200 : 400).json(result);
  });

  api.get('/products/:id', (req, res) => {
    const product = PRODUCTS.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ ok: false, error: 'Product not found' });
      return;
    }
    const similar = getSimilarProductsTool(product.id, 4, false);
    res.json({ ok: true, product, similar });
  });

  const ADMIN_EMAILS = new Set(
    [
      process.env.ADMIN_EMAIL || 'srakshita912@gmail.com',
      ...(process.env.ADMIN_EMAILS || 'srakshita912@gmail.com,srakshitha912@gmail.com').split(','),
    ]
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  );

  function safeTokenEquals(provided: string, expected: string): boolean {
    if (!provided || !expected) return false;
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  function requireAdminRequest(req: Request, res: Response): string | null {
    const emailHeader = String(req.headers['x-user-email'] || req.body?.adminEmail || '')
      .trim()
      .toLowerCase();
    const adminToken = String(req.headers['x-admin-token'] || '').trim();
    const expectedToken = (process.env.ADMIN_API_TOKEN || '').trim();
    if (
      (emailHeader && ADMIN_EMAILS.has(emailHeader)) ||
      (expectedToken && safeTokenEquals(adminToken, expectedToken))
    ) {
      return emailHeader || 'admin-token';
    }
    res.status(403).json({
      ok: false,
      error: 'Admin authorization required for this operation.',
    });
    return null;
  }

  // --------------------------------------------------------------------------
  // COMPLETE RECOMMENDATION PLATFORM REST APIs (Section 18)
  // --------------------------------------------------------------------------

  // 1. Personalised Home Dashboard (all shelves + cold-start + refresh session)
  api.get('/recommendations/home/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const t0 = performance.now();
    const dashboard = getHomeDashboardForUser(userId);
    const ms = Math.max(0.5, performance.now() - t0);
    recordApiLatency(ms);
    res.json({ ok: true, latencyMs: Number(ms.toFixed(2)), ...dashboard });
  });

  // 2. Popular / Trending Products (Cold-Start & Category Baseline)
  api.get('/recommendations/popular', async (req, res) => {
    const t0 = performance.now();
    const rawCategory = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const category = rawCategory.toLowerCase();
    const limit = req.query.limit ? Math.min(30, Math.max(1, Number(req.query.limit))) : 12;

    const remotePopular = await fetchRecsysPopular({ limit, category: rawCategory || undefined });
    const remoteIds = (remotePopular?.items || []).map((item) => item.product_id);
    const activeById = new Map(
      PRODUCTS.filter((p) => p.status === 'active' && p.stock > 0).map((p) => [p.id, p])
    );
    const remoteProducts = remoteIds
      .map((id) => activeById.get(id))
      .filter((p): p is (typeof PRODUCTS)[number] => Boolean(p))
      .slice(0, limit);

    const list =
      remoteProducts.length > 0
        ? remoteProducts
        : PRODUCTS.filter(
            (p) =>
              p.status === 'active' && p.stock > 0 && (!category || p.category.toLowerCase().includes(category))
          )
            .sort((a, b) => b.popularityScore - a.popularityScore)
            .slice(0, limit);
    const ms = Math.max(0.5, performance.now() - t0);
    recordApiLatency(ms);
    res.json({
      ok: true,
      modelVersion: remoteProducts.length > 0 ? remotePopular?.model_version : modelRegistry.getActiveVersionId(),
      latencyMs: Number(ms.toFixed(2)),
      products: list,
    });
  });

  // 3. Dynamic Category Preferences + Rotated Category Products
  api.get('/recommendations/category/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const t0 = performance.now();
    const perCategory = req.query.limit ? Math.min(10, Math.max(1, Number(req.query.limit))) : 4;
    const data = getCategoryRecsForUser(userId, perCategory);
    const ms = Math.max(0.5, performance.now() - t0);
    recordApiLatency(ms);
    res.json({ ok: true, latencyMs: Number(ms.toFixed(2)), ...data });
  });

  // 4. Frequently Bought Together (GET + POST)
  api.get('/recommendations/fbt', (req, res) => {
    const t0 = performance.now();
    const userId = validateUserIdParam(typeof req.query.userId === 'string' ? req.query.userId : 'maya') || 'maya';
    const rawIds = typeof req.query.productIds === 'string' ? req.query.productIds.split(',').filter(Boolean) : undefined;
    const limit = req.query.limit ? Math.min(12, Math.max(1, Number(req.query.limit))) : 6;
    const suggestions = getBasketRecsForUser(userId, rawIds, limit);
    const ms = Math.max(0.5, performance.now() - t0);
    recordApiLatency(ms);
    res.json({ ok: true, latencyMs: Number(ms.toFixed(2)), suggestions });
  });

  // 5. Advanced Basket Completion for a User
  api.get('/recommendations/basket/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const t0 = performance.now();
    const limit = req.query.limit ? Math.min(12, Math.max(1, Number(req.query.limit))) : 6;
    const suggestions = getAdvancedBasketForUser(userId, limit);
    const ms = Math.max(0.5, performance.now() - t0);
    recordApiLatency(ms);
    res.json({ ok: true, userId, latencyMs: Number(ms.toFixed(2)), suggestions });
  });

  // 6. Traceable Explanation for Any Product
  api.get('/recommendations/explain/:productId', (req, res) => {
    const userId = validateUserIdParam(typeof req.query.userId === 'string' ? req.query.userId : 'maya') || 'maya';
    const productId = String(req.params.productId || '').trim();
    const explanation = getExplanationForUserProduct(userId, productId);
    if (!explanation) {
      res.status(404).json({ ok: false, error: `Product "${productId}" not found.` });
      return;
    }
    res.json({ ok: true, explanation });
  });

  // 7. Friends Group Recommendations
  api.get('/recommendations/group/:groupId', (req, res) => {
    const groupId = String(req.params.groupId || '').trim();
    const limit = req.query.limit ? Math.min(20, Math.max(1, Number(req.query.limit))) : 10;
    const t0 = performance.now();
    const result = getGroupRecommendationsForId(groupId, limit);
    if (!result) {
      res.status(404).json({ ok: false, error: 'Friend group not found.' });
      return;
    }
    const ms = Math.max(0.5, performance.now() - t0);
    recordApiLatency(ms);
    res.json({ ok: true, latencyMs: Number(ms.toFixed(2)), ...result });
  });

  // 8. Reorder & Replenishment ("Buy Again")
  api.get('/recommendations/buy-again/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const limit = req.query.limit ? Math.min(16, Math.max(1, Number(req.query.limit))) : 8;
    const suggestions = getBuyAgainForUser(userId, limit);
    res.json({ ok: true, userId, suggestions });
  });

  // 9. Controlled Refresh (stable categories + deterministic product rotation; never retrains)
  api.post('/recommendations/refresh', (req, res) => {
    const userId = validateUserIdParam(typeof req.body?.userId === 'string' ? req.body.userId : 'maya');
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Valid userId is required.' });
      return;
    }
    const t0 = performance.now();
    const dashboard = refreshRecommendationsForUser(userId);
    const ms = Math.max(0.5, performance.now() - t0);
    recordApiLatency(ms);
    res.json({ ok: true, latencyMs: Number(ms.toFixed(2)), ...dashboard });
  });

  // 10. 7-Type Recommendation Feedback (+ reversible exclusion)
  api.post('/recommendations/feedback', (req, res) => {
    const userId = validateUserIdParam(typeof req.body?.userId === 'string' ? req.body.userId : 'maya');
    const productId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : '';
    const feedbackType = String(req.body?.feedbackType || '') as FeedbackType;
    if (!userId || !productId) {
      res.status(400).json({ ok: false, error: 'Valid userId and productId are required.' });
      return;
    }
    const result = submitRecommendationFeedback(userId, productId, feedbackType);
    res.status(result.ok ? 200 : 400).json(result);
  });

  api.delete('/recommendations/feedback/:userId/:productId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    const productId = String(req.params.productId || '').trim();
    if (!userId || !productId) {
      res.status(400).json({ ok: false, error: 'Valid userId and productId are required.' });
      return;
    }
    const result = reverseFeedbackExclusion(userId, productId);
    res.json(result);
  });

  // 11. Model Retraining & Rollback (Admin-protected)
  api.post('/recommendations/retrain', async (req, res) => {
    const adminActor = requireAdminRequest(req, res);
    if (!adminActor) return;
    const simulateFailure = Boolean(req.body?.simulateFailure);
    const outcome = triggerModelRetrain(adminActor, simulateFailure);
    const recsysReload = outcome.ok ? await reloadRecsysModels() : null;
    res.status(outcome.ok ? 200 : 500).json({ ...outcome, recsysReload });
  });

  api.get('/models/versions', (_req, res) => {
    res.json({
      ok: true,
      activeVersion: modelRegistry.getActiveVersion(),
      versions: modelRegistry.listVersions(),
      trainingLogs: modelRegistry.getTrainingLogs(),
      cache: modelRegistry.getCacheStats(),
    });
  });

  api.post('/models/rollback', async (req, res) => {
    const adminActor = requireAdminRequest(req, res);
    if (!adminActor) return;
    const outcome = rollbackModelVersion(adminActor);
    const recsysRollback = outcome.ok ? await rollbackRecsysModels() : null;
    res.status(outcome.ok ? 200 : 400).json({ ...outcome, recsysRollback });
  });

  // 12. Customer Behaviour Profile API
  api.get('/behaviour/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const session = getOrInitSession(userId);
    res.json({
      ok: true,
      profile: getBehaviourProfileForUser(userId),
      feedbackRecords: session.feedbackRecords,
    });
  });

  // 13. Events Ingestion APIs (Incremental Updates — No Full Retrain per Order)
  api.post('/events/interaction', (req, res) => {
    const userId = validateUserIdParam(typeof req.body?.userId === 'string' ? req.body.userId : 'maya');
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Valid userId is required.' });
      return;
    }
    const eventType = String(req.body?.eventType || 'product_viewed') as InteractionEventType;
    const productId = typeof req.body?.productId === 'string' ? req.body.productId.slice(0, 80) : undefined;
    const category = typeof req.body?.category === 'string' ? (req.body.category as GroceryCategory) : undefined;
    const detail = typeof req.body?.detail === 'string' ? req.body.detail.slice(0, 220) : undefined;
    const record = recordInteraction(userId, eventType, productId, category, detail);
    res.json({ ok: true, record });
  });

  api.post('/events/order', (req, res) => {
    const userId = validateUserIdParam(typeof req.body?.userId === 'string' ? req.body.userId : 'maya');
    const order = req.body?.order as Order | undefined;
    if (!userId || !order || !Array.isArray(order.items) || order.items.length === 0) {
      res.status(400).json({ ok: false, error: 'Valid userId and order with items are required.' });
      return;
    }
    const outcome = ingestExternalOrderEvent(userId, order);
    res.json(outcome);
  });

  // 14. Friends Collaboration & Shared Cart CRUD APIs
  api.get('/groups', (req, res) => {
    const userId = validateUserIdParam(typeof req.query.userId === 'string' ? req.query.userId : 'maya') || 'maya';
    res.json({ ok: true, groups: listGroupsForUser(userId) });
  });

  api.post('/groups', (req, res) => {
    const ownerId = validateUserIdParam(typeof req.body?.ownerId === 'string' ? req.body.ownerId : 'maya');
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!ownerId || !name) {
      res.status(400).json({ ok: false, error: 'Valid ownerId and group name are required.' });
      return;
    }
    const group = createFriendGroup({
      name,
      description: typeof req.body?.description === 'string' ? req.body.description : undefined,
      ownerId,
      ownerName: typeof req.body?.ownerName === 'string' ? req.body.ownerName : ownerId,
      budgetInr: req.body?.budgetInr !== undefined ? Number(req.body.budgetInr) : null,
      weightMode: req.body?.weightMode === 'custom' ? 'custom' : 'equal',
    });
    res.status(201).json({ ok: true, group });
  });

  api.get('/groups/:groupId', (req, res) => {
    const group = getGroupById(req.params.groupId);
    if (!group) {
      res.status(404).json({ ok: false, error: 'Group not found.' });
      return;
    }
    res.json({
      ok: true,
      group,
      sharedCartSummary: calculateCartSummary(group.sharedCart),
    });
  });

  api.patch('/groups/:groupId', (req, res) => {
    const outcome = updateGroupSettings(req.params.groupId, {
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      weightMode: req.body?.weightMode,
      budgetInr: req.body?.budgetInr === null ? null : req.body?.budgetInr !== undefined ? Number(req.body.budgetInr) : undefined,
    });
    res.status(outcome.ok ? 200 : 404).json(outcome);
  });

  api.post('/groups/:groupId/members', (req, res) => {
    const memberId = validateUserIdParam(typeof req.body?.userId === 'string' ? req.body.userId : '');
    if (!memberId) {
      res.status(400).json({ ok: false, error: 'Valid member userId is required.' });
      return;
    }
    const outcome = addMemberToGroup(req.params.groupId, {
      userId: memberId,
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : memberId,
      email: typeof req.body?.email === 'string' ? req.body.email : undefined,
      consentSharedPreferences: Boolean(req.body?.consentSharedPreferences),
      weight: req.body?.weight !== undefined ? Number(req.body.weight) : 1,
    });
    res.status(outcome.ok ? 200 : 404).json(outcome);
  });

  api.patch('/groups/:groupId/members/:memberId', (req, res) => {
    const outcome = updateGroupMember(req.params.groupId, req.params.memberId, {
      consentSharedPreferences:
        typeof req.body?.consentSharedPreferences === 'boolean'
          ? req.body.consentSharedPreferences
          : undefined,
      weight: req.body?.weight !== undefined ? Number(req.body.weight) : undefined,
    });
    res.status(outcome.ok ? 200 : 404).json(outcome);
  });

  api.delete('/groups/:groupId/members/:memberId', (req, res) => {
    const outcome = removeMemberFromGroup(req.params.groupId, req.params.memberId);
    res.status(outcome.ok ? 200 : 404).json(outcome);
  });

  api.post('/groups/:groupId/cart', (req, res) => {
    const action = String(req.body?.action || 'add') as 'add' | 'update' | 'remove' | 'clear';
    const productId = typeof req.body?.productId === 'string' ? req.body.productId : undefined;
    const quantity = req.body?.quantity !== undefined ? Number(req.body.quantity) : 1;
    const outcome = mutateGroupSharedCart(req.params.groupId, action, productId, quantity);
    res.status(outcome.ok ? 200 : 400).json(outcome);
  });

  // Legacy Personalised hybrid recommendations (preserved for 100% backwards compatibility)
  api.get('/recommendations/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const t0 = performance.now();
    const limit = req.query.limit ? Math.min(20, Math.max(1, Number(req.query.limit))) : 12;
    const searchIntent = typeof req.query.intent === 'string' ? req.query.intent.slice(0, 120) : undefined;
    const items = getPersonalizedRecsForUser(userId, limit, searchIntent);
    const ms = Math.max(0.5, performance.now() - t0);
    recordApiLatency(ms);
    res.json({ ok: true, userId, latencyMs: Number(ms.toFixed(2)), recommendations: items });
  });

  // FP-Growth basket completion (preserved)
  api.post('/recommendations/basket', (req, res) => {
    const t0 = performance.now();
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.slice(0, 128) : 'maya';
    const productIds = Array.isArray(req.body?.productIds)
      ? req.body.productIds.slice(0, 50).map((x: unknown) => String(x))
      : undefined;
    const limit = typeof req.body?.limit === 'number' ? Math.min(10, Math.max(1, req.body.limit)) : 3;
    const suggestions = getBasketRecsForUser(userId, productIds, limit);
    recordApiLatency(Math.max(0.5, performance.now() - t0));
    res.json({ ok: true, suggestions });
  });

  // Sync client session state & return regular brand habits
  api.post('/state/sync', (req, res) => {
    const userId = typeof req.body?.userId === 'string' ? req.body.userId : 'maya';
    const validId = validateUserIdParam(userId);
    if (!validId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const session = syncSessionState(validId, req.body || {});
    res.json({
      ok: true,
      userId: session.userId,
      cartSummary: calculateCartSummary(session.cart, session.cartVersion),
      saveForLater: session.saveForLater,
      regularBrands: getCustomerRegularBrands(session.userId),
      privacyConsent: session.privacyConsent,
    });
  });

  // Customer regular brands endpoint
  api.get('/habits/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    res.json({
      ok: true,
      regularBrands: getCustomerRegularBrands(userId),
    });
  });

  // Smart Cart endpoints (validated, idempotent, versioned, undo, save-for-later)
  api.get('/cart/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const session = getOrInitSession(userId);
    res.json({
      ok: true,
      cartSummary: calculateCartSummary(session.cart, session.cartVersion),
      cart: session.cart,
      saveForLater: session.saveForLater,
      undoAvailable: session.undoStack.length > 0,
    });
  });

  api.post('/cart/:userId/items', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const {
      productId,
      quantity = 1,
      source = 'standard',
      expectedBrand,
      expectedPackSize,
      expectedPrice,
      expectedVersion,
    } = req.body || {};
    if (typeof productId !== 'string') {
      res.status(400).json({ ok: false, error: 'productId is required' });
      return;
    }
    const result = addToCartTool(userId, productId, Number(quantity), source, {
      idempotencyKey: getIdempotencyKey(req),
      expectedBrand,
      expectedPackSize,
      expectedPrice: expectedPrice !== undefined ? Number(expectedPrice) : undefined,
      expectedVersion: expectedVersion !== undefined ? Number(expectedVersion) : undefined,
    });
    res.status(result.ok ? 200 : result.versionConflict ? 409 : 400).json(result);
  });

  api.patch('/cart/:userId/items/:productId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const quantity = Number(req.body?.quantity);
    const result = updateCartQuantityTool(userId, req.params.productId, quantity);
    res.status(result.ok ? 200 : 400).json(result);
  });

  api.delete('/cart/:userId/items/:productId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const result = removeFromCartTool(userId, req.params.productId);
    res.status(result.ok ? 200 : 400).json(result);
  });

  api.post('/cart/:userId/undo', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const result = undoLastCartActionTool(userId);
    res.status(result.ok ? 200 : 400).json(result);
  });

  api.post('/cart/:userId/save-for-later', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    const productId = typeof req.body?.productId === 'string' ? req.body.productId : '';
    if (!userId || !productId) {
      res.status(400).json({ ok: false, error: 'Valid userId and productId are required.' });
      return;
    }
    const result = saveForLaterTool(userId, productId);
    res.status(result.ok ? 200 : 400).json(result);
  });

  api.post('/cart/:userId/move-to-cart', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    const productId = typeof req.body?.productId === 'string' ? req.body.productId : '';
    if (!userId || !productId) {
      res.status(400).json({ ok: false, error: 'Valid userId and productId are required.' });
      return;
    }
    const result = moveSavedToCartTool(userId, productId);
    res.status(result.ok ? 200 : 400).json(result);
  });

  api.post('/cart/:userId/clear', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const confirmed = Boolean(req.body?.confirmed);
    const result = clearCartTool(userId, confirmed);
    res.status(result.ok ? 200 : 400).json(result);
  });

  // Orders endpoint (pre-checkout validation + idempotency key)
  api.post('/orders/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const confirmed = Boolean(req.body?.confirmed);
    const result = placeOrderTool(userId, confirmed, getIdempotencyKey(req));
    res.status(result.ok ? 200 : 400).json(result);
  });

  // DPDP Privacy & Consent Controls
  api.get('/privacy/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    res.json({ ok: true, consent: getPrivacyConsent(userId) });
  });

  api.patch('/privacy/:userId', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const patch: Record<string, boolean> = {};
    if (typeof req.body?.voiceHistoryRetention === 'boolean') {
      patch.voiceHistoryRetention = req.body.voiceHistoryRetention;
    }
    if (typeof req.body?.personalizationConsent === 'boolean') {
      patch.personalizationConsent = req.body.personalizationConsent;
    }
    if (typeof req.body?.analyticsConsent === 'boolean') {
      patch.analyticsConsent = req.body.analyticsConsent;
    }
    res.json({ ok: true, consent: updatePrivacyConsent(userId, patch) });
  });

  api.delete('/privacy/:userId/activity', (req, res) => {
    const userId = validateUserIdParam(req.params.userId);
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Invalid userId format.' });
      return;
    }
    const outcome = purgeUserActivityData(userId);
    res.json({ ok: true, ...outcome });
  });

  // Interaction telemetry
  api.post('/interactions', (req, res) => {
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.slice(0, 128) : 'maya';
    const eventType = String(req.body?.eventType || 'product_viewed') as InteractionEventType;
    const productId = typeof req.body?.productId === 'string' ? req.body.productId.slice(0, 80) : undefined;
    const category =
      typeof req.body?.category === 'string' ? (req.body.category as GroceryCategory) : undefined;
    const detail = typeof req.body?.detail === 'string' ? req.body.detail.slice(0, 220) : undefined;
    const record = recordInteraction(userId, eventType, productId, category, detail);
    res.json({ ok: true, record });
  });

  // Admin Analytics & Audit Logs (Strictly Admin-Protected)
  api.get('/admin/analytics', (req, res) => {
    const adminActor = requireAdminRequest(req, res);
    if (!adminActor) return;
    const rangeParam = Number(req.query.range || 30);
    const rangeDays: 7 | 30 | 90 = rangeParam === 7 ? 7 : rangeParam === 90 ? 90 : 30;
    const payload = buildAdminAnalytics(rangeDays);
    res.json(payload);
  });

  api.get('/admin/audit-logs', (req, res) => {
    const adminActor = requireAdminRequest(req, res);
    if (!adminActor) return;
    res.json({ ok: true, logs: getAuditLog(50) });
  });

  // Optical Product Recognition (Part 6)
  api.post('/vision/identify', aiLimiter, async (req, res) => {
    try {
      const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : '';
      const hintQuery = typeof req.body?.hintQuery === 'string' ? req.body.hintQuery : undefined;

      if (!imageBase64 || !mimeType) {
        res.status(400).json({ ok: false, error: 'Both imageBase64 and mimeType are required.' });
        return;
      }

      const result = await identifyGroceryImage({ imageBase64, mimeType, hintQuery });
      if (!result.ok) {
        res.status(400).json(result);
        return;
      }
      res.json(result);
    } catch (error) {
      runtimeMetrics.apiErrors += 1;
      const msg = formatGeminiApiError(error, 'Optical product recognition failed.');
      const isMissingKey = isMissingGeminiKeyError(error);
      if (isMissingKey) {
        console.warn('[VisionIdentify Config]', msg);
      } else {
        console.error('[VisionIdentify Error]', msg);
      }
      const status = isMissingKey ? 503 : 502;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  // Gemini Audio Transcription endpoint
  api.post('/voice/transcribe', aiLimiter, async (req, res) => {
    try {
      const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
      const language = parseLanguage(req.body?.language);

      if (!audioBase64) {
        res.status(400).json({ ok: false, error: 'Audio payload is required.' });
        return;
      }

      const transcript = await transcribeVoiceAudio({ audioBase64, mimeType, language });
      res.json({ ok: true, transcript });
    } catch (error) {
      runtimeMetrics.apiErrors += 1;
      const msg = formatGeminiApiError(error, 'Audio transcription failed.');
      const isMissingKey = isMissingGeminiKeyError(error);
      if (isMissingKey) {
        console.warn('[VoiceTranscribe Config]', msg);
      } else {
        console.error('[VoiceTranscribe Error]', msg);
      }
      const status = msg.includes('Unsupported audio') || msg.includes('size')
        ? 400
        : isMissingKey
        ? 503
        : 502;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  // Gemini Multilingual TTS endpoint
  api.post('/voice/tts', aiLimiter, async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const language = parseLanguage(req.body?.language);
      const voiceName = typeof req.body?.voiceName === 'string' ? req.body.voiceName.trim() : undefined;
      if (!text) {
        res.status(400).json({ ok: false, error: 'Text is required for TTS.' });
        return;
      }
      const result = await synthesizeVoiceSpeech({ text, language, voiceName });
      res.json({ ok: true, ...result });
    } catch (error) {
      runtimeMetrics.apiErrors += 1;
      const msg = formatGeminiApiError(error, 'TTS synthesis failed.');
      const isMissingKey = isMissingGeminiKeyError(error);
      if (isMissingKey) {
        console.warn('[VoiceTTS Config]', msg);
      } else {
        console.error('[VoiceTTS Error]', msg);
      }
      const status = isMissingKey ? 503 : 502;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  // Gemini AI Voice Shopping Agent endpoint
  api.post('/voice/agent', aiLimiter, async (req, res) => {
    try {
      const userId = validateUserIdParam(typeof req.body?.userId === 'string' ? req.body.userId : 'maya') || 'maya';
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const language = parseLanguage(req.body?.language);
      const history = Array.isArray(req.body?.history) ? req.body.history : [];
      const activeProductId =
        typeof req.body?.activeProductId === 'string' ? req.body.activeProductId : undefined;

      if (!message) {
        res.status(400).json({ ok: false, error: 'Message cannot be empty.' });
        return;
      }

      // Hydrate session state from client snapshot so stateless serverless instances stay synced
      if (req.body?.sessionSnapshot && typeof req.body.sessionSnapshot === 'object') {
        syncSessionState(userId, req.body.sessionSnapshot);
      }

      const result = await runVoiceShoppingAgent({
        userId,
        message,
        language,
        history,
        activeProductId,
        idempotencyKey: getIdempotencyKey(req),
      });

      const session = getOrInitSession(userId);
      res.json({
        ok: true,
        ...result,
        cart: session.cart,
        orders: session.orders,
      });
    } catch (error) {
      runtimeMetrics.apiErrors += 1;
      const msg = formatGeminiApiError(error, 'Voice agent failed to respond.');
      const isMissingKey = isMissingGeminiKeyError(error);
      if (isMissingKey) {
        console.warn('[VoiceAgent Config]', msg);
      } else {
        console.error('[VoiceAgent Error]', msg);
      }
      const status = isMissingKey ? 503 : 502;
      res.status(status).json({ ok: false, error: msg });
    }
  });

  // Mount API on both /api/v1 and /api for backwards compatibility + versioned contracts
  app.use('/api/v1', api);
  app.use('/api', api);

  // Centralized error handling middleware (sanitized responses, no stack leaks)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    runtimeMetrics.apiErrors += 1;
    const isPayloadTooLarge =
      typeof err === 'object' && err !== null && 'type' in err && (err as { type?: string }).type === 'entity.too.large';
    if (isPayloadTooLarge) {
      res.status(413).json({ ok: false, error: 'Request payload exceeds maximum allowed size.' });
      return;
    }
    const isSyntaxErr = err instanceof SyntaxError && 'body' in err;
    if (isSyntaxErr) {
      res.status(400).json({ ok: false, error: 'Malformed JSON request body.' });
      return;
    }
    console.error('[Server Error]', err instanceof Error ? err.message : String(err));
    res.status(500).json({ ok: false, error: 'Internal server error. Please try again.' });
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);
  attachLiveVoiceServer(httpServer);
  const explicitPort = Boolean(process.env.PORT);
  let activePort = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && !explicitPort && activePort < 3010) {
      const nextPort = activePort + 1;
      console.warn(`[Server] Port ${activePort} is already in use; trying port ${nextPort}...`);
      activePort = nextPort;
      httpServer.listen(activePort, '0.0.0.0');
      return;
    }
    console.error(`[Server] Failed to start on port ${activePort}:`, err.message);
    process.exit(1);
  });

  httpServer.listen(activePort, '0.0.0.0', () => {
    console.log(`FreshCart AI server running on http://localhost:${activePort}`);
  });
}

// Default Express export for Vercel Services (`framework: "express"`, `entrypoint: "server.ts"`)
const app = createApiApp();
export default app;

// Only bind port when executed as main entry point (allows tests and Vercel Functions to import cleanly)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  void startServer();
}
