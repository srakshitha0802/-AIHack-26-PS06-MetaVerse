import {
  AdminAnalyticsPayload,
  AdvancedBasketSuggestion,
  BuyAgainSuggestion,
  CartItem,
  CartSummary,
  CartUndoAction,
  ColdStartAisle,
  CustomerBehaviourProfile,
  ExplainableRecommendationPayload,
  FeedbackType,
  FriendGroup,
  GroceryCategory,
  GroupRecommendationResult,
  InteractionEventType,
  InteractionRecord,
  Order,
  PersonalisationPrefs,
  PrivacyConsentState,
  Product,
  ProductAnalysisOption,
  ProductAnalysisResult,
  RecommendationFeedbackRecord,
  RecommendationItem,
  RefreshSessionState,
  SaveForLaterItem,
} from '../src/types';
import {
  ALL_CATEGORIES,
  CATALOG_RETAILERS,
  CUSTOMER_PERSONAS,
  HISTORICAL_BASKETS,
  PRODUCTS,
  QUARANTINED_PRODUCTS,
} from '../src/data/products';
import {
  calculateCartSummary,
  getAdvancedBasketCompletion,
  getBasketCompletionSuggestions,
  getDynamicOrderBaskets,
  getExplanationForProduct,
  getHybridRecommendations,
  getLatencyPercentiles,
  getNewProductDiscovery,
  getNewProductExposureStats,
  getSimilarProducts,
  invalidateRecommendationCache,
  PRECOMPUTED_EVALUATION,
  recordOrderForLiveLearning,
  runChronologicalEvaluation,
  runSegmentedOfflineEvaluation,
} from '../src/engine/recommender';
import {
  buildCustomerBehaviourProfile,
  computeBuyAgainSuggestions,
  computeCategoryPreferences,
} from '../src/engine/behaviourEngine';
import {
  advanceRefreshSession,
  applyControlledRefreshRotation,
  createRefreshSession,
  rotateCategoryProducts,
} from '../src/engine/refreshEngine';
import { getGroupRecommendations, MemberSignalSource } from '../src/engine/groupEngine';
import { modelRegistry } from '../src/engine/modelRegistry';
import { analyzeNaturalLanguageQuery, recordBanditFeedback } from '../src/engine/advancedMl';
import { validateProductOperation } from '../src/engine/productValidator';
import { getInfraSnapshot, recordAuditEvent, runtimeMetrics } from './resilience';

export interface RegularBrandHabit {
  family: string;
  productId: string;
  brand: string;
  productName: string;
  count: number;
}

export interface UserSessionState {
  userId: string;
  name: string;
  email: string;
  location: string;
  cart: CartItem[];
  cartVersion: number;
  undoStack: CartUndoAction[];
  saveForLater: SaveForLaterItem[];
  orders: Order[];
  wishlist: string[];
  coldStartAisles: ColdStartAisle[];
  prefs: PersonalisationPrefs;
  regularBrands: Record<string, RegularBrandHabit>;
  privacyConsent: PrivacyConsentState;
  feedbackRecords: RecommendationFeedbackRecord[];
  refreshSession?: RefreshSessionState;
}

// ============================================================================
// IDEMPOTENCY KEY CACHE (Prevents duplicate cart/order mutations on retries)
// ============================================================================
interface IdempotencyEntry<T = unknown> {
  expiresAt: number;
  response: T;
}
const idempotencyStore = new Map<string, IdempotencyEntry>();
const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000;

export function getIdempotentResponse<T>(scope: string, key?: string): T | null {
  if (!key || !key.trim()) return null;
  const fullKey = `${scope}:${key.trim().slice(0, 128)}`;
  const hit = idempotencyStore.get(fullKey);
  if (!hit) return null;
  if (hit.expiresAt < Date.now()) {
    idempotencyStore.delete(fullKey);
    return null;
  }
  return hit.response as T;
}

export function setIdempotentResponse<T>(scope: string, key: string | undefined, response: T) {
  if (!key || !key.trim()) return;
  const fullKey = `${scope}:${key.trim().slice(0, 128)}`;
  idempotencyStore.set(fullKey, { expiresAt: Date.now() + IDEMPOTENCY_TTL_MS, response });
  if (idempotencyStore.size > 500) {
    const now = Date.now();
    for (const [k, v] of idempotencyStore.entries()) {
      if (v.expiresAt < now) idempotencyStore.delete(k);
    }
  }
}

// Multi-brand product families where the agent checks customer's regular brand first,
// or asks which brand they prefer if they don't have a regular brand yet.
export const PRODUCT_FAMILIES: Record<
  string,
  {
    label: string;
    genericTerms: string[];
    productIds: string[];
  }
> = {
  milk: {
    label: 'milk',
    genericTerms: [
      'milk',
      'doodh',
      'dudh',
      'paalu',
      'palu',
      'paal',
      'haalu',
      'दूध',
      'పాలు',
      'பால்',
      'ಹಾಲು',
    ],
    productIds: [
      'amul-taaza-milk',
      'amul-gold-milk',
      'heritage-toned-milk',
      'nandini-milk',
      'toned-milk',
      'full-cream-milk',
      'country-delight-milk',
      'oat-milk',
    ],
  },
  bread: {
    label: 'bread',
    genericTerms: ['bread', 'loaf', 'ब्रेड', 'బ్రెడ్', 'பிரெட்', 'ಬ್ರೆಡ್'],
    productIds: [
      'britannia-brown-bread',
      'white-sandwich-bread',
      'whole-wheat-bread',
      'multigrain-bread',
      'sourdough',
    ],
  },
  curd: {
    label: 'curd / yogurt',
    genericTerms: [
      'curd',
      'dahi',
      'yogurt',
      'yoghurt',
      'perugu',
      'thayir',
      'mosaru',
      'दही',
      'పెరుగు',
      'தயிர்',
      'ಮೊಸರು',
    ],
    productIds: ['amul-masti-curd', 'mother-dairy-curd', 'greek-yogurt'],
  },
  tea: {
    label: 'tea',
    genericTerms: ['tea', 'chai', 'teeneer', 'चाय', 'టీ', 'தேநீர்', 'ಚಹಾ'],
    productIds: ['tata-tea-gold', 'taj-mahal-tea', 'green-tea'],
  },
  coffee: {
    label: 'coffee',
    genericTerms: ['coffee', 'kaapi', 'कॉफी', 'కాఫీ', 'காபி', 'ಕಾಫಿ'],
    productIds: ['bru-instant-coffee', 'nescafe-classic', 'cold-brew'],
  },
};

export function findFamilyForProduct(productId: string): string | null {
  for (const [family, cfg] of Object.entries(PRODUCT_FAMILIES)) {
    if (cfg.productIds.includes(productId)) return family;
  }
  return null;
}

function inferRegularBrandsFromHistory(
  userId: string,
  orders: Order[]
): Record<string, RegularBrandHabit> {
  const counts = new Map<string, number>();

  for (const b of HISTORICAL_BASKETS) {
    if (b.userId !== userId) continue;
    for (const pid of b.items) {
      counts.set(pid, (counts.get(pid) || 0) + 1);
    }
  }

  for (const ord of orders) {
    for (const item of ord.items) {
      counts.set(item.productId, (counts.get(item.productId) || 0) + Math.max(1, item.quantity));
    }
  }

  const habits: Record<string, RegularBrandHabit> = {};
  for (const [family, cfg] of Object.entries(PRODUCT_FAMILIES)) {
    let bestId = '';
    let bestCount = 0;
    for (const pid of cfg.productIds) {
      const c = counts.get(pid) || 0;
      if (c > bestCount) {
        bestCount = c;
        bestId = pid;
      }
    }
    if (bestId && bestCount >= 2) {
      const prod = PRODUCTS.find((p) => p.id === bestId);
      if (prod && prod.status === 'active' && prod.stock > 0) {
        habits[family] = {
          family,
          productId: prod.id,
          brand: prod.brand,
          productName: prod.name,
          count: bestCount,
        };
      }
    }
  }
  return habits;
}

const sessions = new Map<string, UserSessionState>();
const ingestedOrderIds = new Set<string>();
const globalInteractions: InteractionRecord[] = [
  {
    id: 'init-1',
    userId: 'maya',
    eventType: 'recommendation_clicked',
    productId: 'greek-yogurt',
    category: 'Dairy & Eggs',
    detail: 'Recommended for You',
    timestamp: Date.now() - 1000 * 60 * 55,
  },
  {
    id: 'init-2',
    userId: 'maya',
    eventType: 'cart_added',
    productId: 'avocados',
    category: 'Fruits & Vegetables',
    detail: 'AI Pick added to basket',
    timestamp: Date.now() - 1000 * 60 * 42,
  },
  {
    id: 'init-3',
    userId: 'arjun',
    eventType: 'voice_command_executed',
    detail: 'Add 2 litres of milk and 6 eggs',
    timestamp: Date.now() - 1000 * 60 * 28,
  },
  {
    id: 'init-4',
    userId: 'arjun',
    eventType: 'recommendation_clicked',
    productId: 'strawberry-jam',
    category: 'Snacks',
    detail: 'Smart Basket Completion',
    timestamp: Date.now() - 1000 * 60 * 14,
  },
];

let voiceCommandTotal = 142;

function pushUndoSnapshot(session: UserSessionState, label: string) {
  session.undoStack.unshift({
    id: `undo_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    label,
    previousCart: session.cart.map((c) => ({ ...c })),
    timestamp: Date.now(),
  });
  if (session.undoStack.length > 10) {
    session.undoStack.pop();
  }
}

function defaultPrivacyConsent(): PrivacyConsentState {
  return {
    voiceHistoryRetention: true,
    personalizationConsent: true,
    analyticsConsent: true,
    updatedAt: new Date().toISOString(),
  };
}

function clonePersona(personaId: string): UserSessionState {
  const persona = CUSTOMER_PERSONAS.find((p) => p.id === personaId);
  if (persona) {
    const orders = persona.initialOrders.map((o) => ({
      ...o,
      items: o.items.map((i) => ({ ...i })),
    }));
    return {
      userId: persona.id,
      name: persona.name,
      email: persona.email,
      location: persona.location,
      cart: persona.initialCart.map((c) => ({ ...c })),
      cartVersion: 1,
      undoStack: [],
      saveForLater: [],
      orders,
      wishlist: [...persona.initialWishlist],
      coldStartAisles: [...persona.initialColdStartAisles],
      prefs: {
        ...persona.initialPrefs,
        personalizationEnabled: true,
        maxBudget: null,
        dismissedProductIds: [],
        hiddenProductIds: [],
        favouriteCategories: [...persona.initialPrefs.favouriteCategories],
      },
      regularBrands: inferRegularBrandsFromHistory(persona.id, orders),
      privacyConsent: defaultPrivacyConsent(),
      feedbackRecords: [],
    };
  }
  return {
    userId: personaId,
    name: 'FreshCart Shopper',
    email: '',
    location: 'Bengaluru, 560038',
    cart: [],
    cartVersion: 1,
    undoStack: [],
    saveForLater: [],
    orders: [],
    wishlist: [],
    coldStartAisles: ['Fruits & Vegetables', 'Dairy & Eggs'],
    prefs: {
      collaborativeFiltering: true,
      prioritiseOrganic: true,
      showAiExplanations: true,
      personalizationEnabled: true,
      maxBudget: null,
      dismissedProductIds: [],
      hiddenProductIds: [],
      favouriteCategories: ['Fruits & Vegetables', 'Dairy & Eggs'],
      hybridCfWeight: 60,
      preferredLanguage: 'en-IN',
    },
    regularBrands: {},
    privacyConsent: defaultPrivacyConsent(),
    feedbackRecords: [],
  };
}

for (const persona of CUSTOMER_PERSONAS) {
  sessions.set(persona.id, clonePersona(persona.id));
}

export function getOrInitSession(userId: string): UserSessionState {
  const safeId = (userId || 'maya').replace(/[^a-zA-Z0-9_-]/g, '_').trim().slice(0, 128) || 'maya';
  let session = sessions.get(safeId);
  if (!session) {
    session = clonePersona(safeId);
    sessions.set(safeId, session);
  }
  return session;
}

export function getCustomerRegularBrands(userId: string): RegularBrandHabit[] {
  const session = getOrInitSession(userId);
  return Object.values(session.regularBrands);
}

export function saveRegularBrandPreference(
  userId: string,
  productId: string
): { ok: boolean; habit?: RegularBrandHabit; error?: string } {
  const session = getOrInitSession(userId);
  const check = validateProductOperation({ productId, requestedQuantity: 1, customerId: userId });
  if (!check.ok || !check.product) {
    return { ok: false, error: check.error || `Product "${productId}" not found.` };
  }
  const product = check.product;
  const family = findFamilyForProduct(product.id) || product.category.toLowerCase();
  const prev = session.regularBrands[family];
  const habit: RegularBrandHabit = {
    family,
    productId: product.id,
    brand: product.brand,
    productName: product.name,
    count: prev && prev.productId === product.id ? prev.count + 1 : 2,
  };
  session.regularBrands[family] = habit;
  return { ok: true, habit };
}

export function syncSessionState(
  userId: string,
  patch: Partial<{
    name: string;
    email: string;
    location: string;
    cart: CartItem[];
    wishlist: string[];
    coldStartAisles: ColdStartAisle[];
    prefs: PersonalisationPrefs;
    orders: Order[];
    saveForLater: SaveForLaterItem[];
  }>
): UserSessionState {
  const session = getOrInitSession(userId);
  if (typeof patch.name === 'string') session.name = patch.name.slice(0, 100);
  if (typeof patch.email === 'string') session.email = patch.email.slice(0, 200);
  if (typeof patch.location === 'string') session.location = patch.location.slice(0, 120);
  if (Array.isArray(patch.cart)) {
    const validatedCart: CartItem[] = [];
    for (const c of patch.cart.slice(0, 60)) {
      const check = validateProductOperation({
        productId: c.productId,
        requestedQuantity: Math.max(1, Math.min(50, Math.floor(Number(c.quantity) || 1))),
        customerId: userId,
      });
      if (check.ok && check.product && check.validatedQuantity) {
        validatedCart.push({
          productId: check.product.id,
          quantity: check.validatedQuantity,
          source: c.source || 'standard',
        });
      }
    }
    session.cart = validatedCart;
    session.cartVersion += 1;
  }
  if (Array.isArray(patch.saveForLater)) {
    session.saveForLater = patch.saveForLater
      .filter((s) => PRODUCTS.some((p) => p.id === s.productId && p.status === 'active'))
      .slice(0, 30);
  }
  if (Array.isArray(patch.wishlist)) {
    session.wishlist = patch.wishlist
      .filter((id) => PRODUCTS.some((p) => p.id === id))
      .slice(0, 100);
  }
  if (Array.isArray(patch.coldStartAisles)) {
    session.coldStartAisles = patch.coldStartAisles;
  }
  if (patch.prefs) {
    session.prefs = { ...session.prefs, ...patch.prefs };
    invalidateRecommendationCache(session.userId);
  }
  if (Array.isArray(patch.orders)) {
    session.orders = patch.orders.slice(0, 50);
    for (const ord of session.orders) {
      const key = `${session.userId}:${ord.id}`;
      if (!ingestedOrderIds.has(key)) {
        ingestedOrderIds.add(key);
        recordOrderForLiveLearning(ord, session.userId);
      }
    }
    const inferred = inferRegularBrandsFromHistory(session.userId, session.orders);
    session.regularBrands = { ...inferred, ...session.regularBrands };
  }
  return session;
}

export function recordInteraction(
  userId: string,
  eventType: InteractionEventType,
  productId?: string,
  category?: GroceryCategory,
  detail?: string
): InteractionRecord {
  const prod = productId ? PRODUCTS.find((p) => p.id === productId) : undefined;
  const entry: InteractionRecord = {
    id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId,
    eventType,
    productId: prod?.id,
    category: category || prod?.category,
    detail: detail?.slice(0, 220),
    timestamp: Date.now(),
  };
  globalInteractions.unshift(entry);
  if (globalInteractions.length > 500) {
    globalInteractions.pop();
  }
  if (eventType === 'voice_command_executed') {
    voiceCommandTotal += 1;
  }
  if (eventType === 'recommendation_dismissed' || eventType === 'product_hidden') {
    runtimeMetrics.recommendationsDismissed += 1;
  }
  if (prod) {
    if (eventType === 'product_purchased') {
      recordBanditFeedback(prod.id, 1.0);
    } else if (eventType === 'cart_added') {
      recordBanditFeedback(prod.id, 0.72);
    } else if (eventType === 'recommendation_clicked') {
      recordBanditFeedback(prod.id, 0.38);
    } else if (eventType === 'recommendation_dismissed' || eventType === 'product_hidden') {
      recordBanditFeedback(prod.id, 0.0);
    }
  }
  invalidateRecommendationCache(userId);
  return entry;
}

export function getUserInteractions(userId: string): InteractionRecord[] {
  return globalInteractions.filter((ev) => ev.userId === userId);
}

// ============================================================================
// DPDP PRIVACY CONTROLS (Data consent + voice/interaction deletion)
// ============================================================================
export function getPrivacyConsent(userId: string): PrivacyConsentState {
  return getOrInitSession(userId).privacyConsent;
}

export function updatePrivacyConsent(
  userId: string,
  patch: Partial<Omit<PrivacyConsentState, 'updatedAt'>>
): PrivacyConsentState {
  const session = getOrInitSession(userId);
  session.privacyConsent = {
    ...session.privacyConsent,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  if (patch.personalizationConsent !== undefined) {
    session.prefs.personalizationEnabled = patch.personalizationConsent;
    invalidateRecommendationCache(userId);
  }
  recordAuditEvent({
    action: 'privacy_consent_updated',
    userId,
    outcome: 'allowed',
    detail: JSON.stringify(patch),
  });
  return session.privacyConsent;
}

export function purgeUserActivityData(userId: string): { removedInteractions: number } {
  let removed = 0;
  for (let i = globalInteractions.length - 1; i >= 0; i--) {
    if (globalInteractions[i].userId === userId) {
      globalInteractions.splice(i, 1);
      removed += 1;
    }
  }
  const session = getOrInitSession(userId);
  session.regularBrands = {};
  session.prefs.dismissedProductIds = [];
  session.prefs.hiddenProductIds = [];
  invalidateRecommendationCache(userId);
  recordAuditEvent({
    action: 'dpdp_data_erasure',
    userId,
    outcome: 'allowed',
    detail: `Purged ${removed} interaction record(s) and learned voice/brand memory`,
  });
  return { removedInteractions: removed };
}

// ============================================================================
// CATALOGUE SEARCH + REGULAR-BRAND HABIT RESOLUTION + AMBIGUITY DETECTION
// ============================================================================
export interface ProductSearchResult {
  matches: Product[];
  ambiguous: boolean;
  ambiguityPrompt?: string;
  family?: string;
  autoSelectedRegular?: RegularBrandHabit;
}

const STOP_UNIT_WORDS = new Set([
  'a',
  'an',
  'the',
  'of',
  'some',
  'packet',
  'packets',
  'pack',
  'packs',
  'litre',
  'litres',
  'liter',
  'liters',
  'l',
  'ml',
  'kg',
  'kgs',
  'kilo',
  'kilos',
  'kilogram',
  'kilograms',
  'g',
  'gm',
  'gms',
  'gram',
  'grams',
  'pcs',
  'piece',
  'pieces',
  'bottle',
  'bottles',
  'box',
  'carton',
  'loaf',
  'jar',
  'bag',
  'bags',
  'dozen',
  'add',
  'want',
  'need',
  'buy',
  'order',
  'price',
  'cost',
  'how',
  'much',
  'please',
  'give',
  'me',
  'for',
  'cheyandi',
  'veyandi',
  'kavali',
  'pettu',
  'लीटर',
  'किलो',
  'पैकेट',
  'లీటర్',
  'లీటర్ల',
  'కిలో',
  'லிட்டர்',
  'கிலோ',
  'ಲೀಟರ್',
  'ಕೆಜಿ',
]);

function normalizeQueryTokens(rawQuery: string): string[] {
  return rawQuery
    .toLowerCase()
    .replace(/[^a-z0-9\s\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 0 && !STOP_UNIT_WORDS.has(t) && !/^\d+$/.test(t));
}

function detectGenericFamily(cleanedTokens: string[]): string | null {
  if (cleanedTokens.length === 0) return null;
  const joined = cleanedTokens.join(' ');
  for (const [family, cfg] of Object.entries(PRODUCT_FAMILIES)) {
    if (cfg.genericTerms.includes(joined)) {
      return family;
    }
    if (cleanedTokens.length === 1 && cfg.genericTerms.includes(cleanedTokens[0])) {
      return family;
    }
  }
  return null;
}

export function searchCatalogue(params: {
  query?: string;
  category?: string;
  maxPrice?: number;
  minPrice?: number;
  inStockOnly?: boolean;
  limit?: number;
  userId?: string;
  ignoreRegularHabit?: boolean;
}): ProductSearchResult {
  const rawQuery = (params.query || '').trim().toLowerCase();
  const categoryFilter = (params.category || '').trim().toLowerCase();
  const maxPrice =
    typeof params.maxPrice === 'number' && !Number.isNaN(params.maxPrice)
      ? params.maxPrice
      : undefined;
  const minPrice =
    typeof params.minPrice === 'number' && !Number.isNaN(params.minPrice)
      ? params.minPrice
      : undefined;
  const inStockOnly = params.inStockOnly ?? false;
  const limit = Math.min(40, Math.max(1, params.limit || 10));

  const list = PRODUCTS.filter((p) => {
    if (p.status !== 'active') return false;
    if (inStockOnly && p.stock <= 0) return false;
    if (maxPrice !== undefined && p.price > maxPrice) return false;
    if (minPrice !== undefined && p.price < minPrice) return false;
    if (categoryFilter && !p.category.toLowerCase().includes(categoryFilter)) return false;
    return true;
  });

  if (!rawQuery) {
    const sorted = [...list].sort((a, b) => b.popularityScore - a.popularityScore).slice(0, limit);
    return { matches: sorted, ambiguous: false };
  }

  // Exact barcode lookup support
  const digitsOnly = rawQuery.replace(/\D/g, '');
  if (digitsOnly.length >= 8) {
    const barcodeHit = list.find((p) => p.barcode === digitsOnly);
    if (barcodeHit) {
      return { matches: [barcodeHit], ambiguous: false };
    }
  }

  const nlpParsed = analyzeNaturalLanguageQuery(rawQuery);
  const rawTokens = normalizeQueryTokens(rawQuery);
  const nlpTokens = normalizeQueryTokens(nlpParsed.normalizedQuery);
  const cleanedTokens = Array.from(new Set([...nlpTokens, ...rawTokens]));
  const queryNormalized = (nlpTokens.length > 0 ? nlpTokens : rawTokens).join(' ');
  const genericFamily = detectGenericFamily(nlpTokens.length > 0 ? nlpTokens : rawTokens);

  if (genericFamily) {
    const familyCfg = PRODUCT_FAMILIES[genericFamily];
    const familyProducts = familyCfg.productIds
      .map((id) => list.find((p) => p.id === id))
      .filter((p): p is Product => Boolean(p && p.stock > 0));

    if (params.userId && !params.ignoreRegularHabit) {
      const session = getOrInitSession(params.userId);
      const regular = session.regularBrands[genericFamily];
      if (regular) {
        const regProduct = familyProducts.find((p) => p.id === regular.productId);
        if (regProduct) {
          const ordered = [
            regProduct,
            ...familyProducts.filter((p) => p.id !== regProduct.id),
          ];
          return {
            matches: ordered,
            ambiguous: false,
            family: genericFamily,
            autoSelectedRegular: regular,
          };
        }
      }
    }

    if (familyProducts.length > 1) {
      const optionsSummary = familyProducts
        .map((p) => `${p.brand} (${p.shortName} - ₹${p.price})`)
        .join(', ');
      return {
        matches: familyProducts,
        ambiguous: true,
        family: genericFamily,
        ambiguityPrompt: `The customer has no regular brand saved for ${familyCfg.label} yet. Ask which brand of ${familyCfg.label} they prefer from: ${optionsSummary}. Once they choose, add it and remember their preferred brand.`,
      };
    }
  }

  const wantsKgUnit = /\b(kg|kgs|kilo|kilos|kilogram|kilograms|किलो|కిలో|கிலோ|ಕೆಜಿ)\b/i.test(
    rawQuery
  );
  const querySingular = queryNormalized.endsWith('es')
    ? queryNormalized.slice(0, -2)
    : queryNormalized.endsWith('s') && queryNormalized.length > 3
    ? queryNormalized.slice(0, -1)
    : queryNormalized;

  const scored = list
    .map((p) => {
      const nameL = p.name.toLowerCase();
      const shortL = p.shortName.toLowerCase();
      const catL = p.category.toLowerCase();
      const brandL = p.brand.toLowerCase();
      const weightL = p.weight.toLowerCase();
      const aliasExact = p.aliases.some(
        (al) => al.toLowerCase() === queryNormalized || al.toLowerCase() === querySingular
      );
      const aliasMatches =
        aliasExact ||
        p.aliases.some(
          (al) =>
            queryNormalized.length >= 2 &&
            (queryNormalized.includes(al.toLowerCase()) ||
              al.toLowerCase().includes(queryNormalized))
        );

      let score = 0;
      if (nameL === queryNormalized || nameL === querySingular) {
        score += 170;
      } else if (shortL === queryNormalized || shortL === querySingular) {
        score += 150;
      } else if (nameL.includes(queryNormalized) || shortL.includes(queryNormalized)) {
        score += 95;
      } else if (aliasExact) {
        score += 90;
      } else if (aliasMatches) {
        score += 65;
      }

      for (const tok of cleanedTokens) {
        const tokSing =
          tok.endsWith('es') && tok.length > 4
            ? tok.slice(0, -2)
            : tok.endsWith('s') && tok.length > 3
            ? tok.slice(0, -1)
            : tok;
        if (brandL.includes(tok)) score += 38;
        if (nameL === tok || nameL === tokSing) score += 45;
        else if (nameL.includes(tok) || nameL.includes(tokSing)) score += 24;
        if (p.aliases.some((al) => al.toLowerCase().includes(tok) || al.toLowerCase().includes(tokSing))) {
          score += 18;
        }
        if (p.tags.some((tg) => tg.toLowerCase().includes(tok))) score += 12;
        if (catL.includes(tok)) score += 8;
      }

      if (score > 0) {
        // Prefer standard kg packs when the customer explicitly asks in kg (or generic produce staples)
        if (wantsKgUnit && (weightL.includes('kg') || p.unitLabel.toLowerCase() === 'kg')) {
          score += 40;
        }
        if (p.tags.includes('staple') && cleanedTokens.length === 1) {
          score += 20;
        }
        // Small boost for in-stock items so out-of-stock items don't shadow active equivalents
        if (p.stock > 0) {
          score += 6;
        }
      }

      return { product: p, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.product.popularityScore - a.product.popularityScore);

  const matches = scored.slice(0, limit).map((s) => s.product);
  return { matches, ambiguous: false };
}

// ============================================================================
// INTERACTIVE PRODUCT ANALYSIS ENGINE (UNIT MATH, PRICING, QUALITY & OPTIONS)
// ============================================================================
interface ParsedPackUnit {
  amount: number;
  baseUnit: 'g' | 'ml' | 'pcs' | 'pack';
}

function parsePackWeight(weight: string, unitLabel: string): ParsedPackUnit {
  const raw = `${weight || ''} ${unitLabel || ''}`.toLowerCase();
  const kgMatch = raw.match(/(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilo|kilogram)/i);
  if (kgMatch) return { amount: parseFloat(kgMatch[1]) * 1000, baseUnit: 'g' };

  const gMatch = raw.match(/(\d+(?:\.\d+)?)\s*(?:g|gm|gms|gram|grams)\b/i);
  if (gMatch) return { amount: parseFloat(gMatch[1]), baseUnit: 'g' };

  const lMatch = raw.match(/(\d+(?:\.\d+)?)\s*(?:l|litre|litres|liter|liters)\b/i);
  if (lMatch) return { amount: parseFloat(lMatch[1]) * 1000, baseUnit: 'ml' };

  const mlMatch = raw.match(/(\d+(?:\.\d+)?)\s*ml\b/i);
  if (mlMatch) return { amount: parseFloat(mlMatch[1]), baseUnit: 'ml' };

  const pcsMatch = raw.match(/(\d+)\s*(?:pcs|pc|piece|pieces|pack|eggs)\b/i);
  if (pcsMatch) return { amount: parseInt(pcsMatch[1], 10), baseUnit: 'pcs' };

  return { amount: 1, baseUnit: 'pack' };
}

function normalizeRequestedUnit(unit?: string): { multiplier: number; baseUnit: 'g' | 'ml' | 'pcs' | 'pack'; display: string } {
  const u = (unit || '').trim().toLowerCase();
  if (/^(kg|kgs|kilo|kilos|kilogram|kilograms|కిలో|किलो)$/.test(u)) {
    return { multiplier: 1000, baseUnit: 'g', display: 'kg' };
  }
  if (/^(g|gm|gms|gram|grams)$/.test(u)) {
    return { multiplier: 1, baseUnit: 'g', display: 'g' };
  }
  if (/^(l|litre|litres|liter|liters|లీటర్|लीटर)$/.test(u)) {
    return { multiplier: 1000, baseUnit: 'ml', display: 'L' };
  }
  if (/^ml$/.test(u)) {
    return { multiplier: 1, baseUnit: 'ml', display: 'ml' };
  }
  if (/^(dozen)$/.test(u)) {
    return { multiplier: 12, baseUnit: 'pcs', display: 'dozen' };
  }
  if (/^(pcs|pc|piece|pieces|eggs)$/.test(u)) {
    return { multiplier: 1, baseUnit: 'pcs', display: 'pcs' };
  }
  return { multiplier: 1, baseUnit: 'pack', display: u || 'pack' };
}

function buildProductAnalysisOption(
  p: Product,
  reqQty: number,
  reqUnitInfo: ReturnType<typeof normalizeRequestedUnit>,
  usedRegularBrand = false
): ProductAnalysisOption {
  const pack = parsePackWeight(p.weight, p.unitLabel);
  let packsNeeded = Math.max(1, Math.min(50, Math.round(reqQty)));
  let effectiveQuantityLabel = `${packsNeeded} × ${p.weight}`;
  let packNote: string | undefined;

  if (reqUnitInfo.baseUnit === pack.baseUnit && pack.amount > 0) {
    const requestedTotalBase = reqQty * reqUnitInfo.multiplier;
    const exactPacks = requestedTotalBase / pack.amount;
    packsNeeded = Math.max(1, Math.min(50, Math.ceil(exactPacks - 0.001)));
    const deliveredBase = packsNeeded * pack.amount;

    if (pack.baseUnit === 'g') {
      const deliveredStr =
        deliveredBase >= 1000
          ? `${Number((deliveredBase / 1000).toFixed(2))} kg`
          : `${Math.round(deliveredBase)} g`;
      effectiveQuantityLabel =
        packsNeeded === 1
          ? deliveredStr
          : `${deliveredStr} (${packsNeeded} × ${p.weight})`;
      if (Math.abs(deliveredBase - requestedTotalBase) > 1) {
        packNote = `Sold in ${p.weight} packs (${packsNeeded} pack${packsNeeded > 1 ? 's' : ''} = ${deliveredStr})`;
      }
    } else if (pack.baseUnit === 'ml') {
      const deliveredStr =
        deliveredBase >= 1000
          ? `${Number((deliveredBase / 1000).toFixed(2))} L`
          : `${Math.round(deliveredBase)} ml`;
      effectiveQuantityLabel =
        packsNeeded === 1
          ? deliveredStr
          : `${deliveredStr} (${packsNeeded} × ${p.weight})`;
      if (Math.abs(deliveredBase - requestedTotalBase) > 1) {
        packNote = `Sold in ${p.weight} packs (${packsNeeded} pack${packsNeeded > 1 ? 's' : ''} = ${deliveredStr})`;
      }
    } else if (pack.baseUnit === 'pcs') {
      effectiveQuantityLabel = `${deliveredBase} pcs (${packsNeeded} × ${p.weight})`;
    }
  } else if (reqQty >= 1) {
    packsNeeded = Math.max(1, Math.min(50, Math.round(reqQty)));
    effectiveQuantityLabel = `${packsNeeded} × ${p.weight}`;
  }

  let pricePerBaseUnitLabel = `₹${p.price} / ${p.weight}`;
  if (pack.baseUnit === 'g' && pack.amount > 0) {
    const perKg = Math.round((p.price / pack.amount) * 1000);
    pricePerBaseUnitLabel =
      pack.amount === 1000 ? `₹${p.price} / kg` : `₹${p.price} / ${p.weight} (₹${perKg}/kg)`;
  } else if (pack.baseUnit === 'ml' && pack.amount > 0) {
    const perL = Math.round((p.price / pack.amount) * 1000);
    pricePerBaseUnitLabel =
      pack.amount === 1000 ? `₹${p.price} / L` : `₹${p.price} / ${p.weight} (₹${perL}/L)`;
  }

  const totalPrice = p.price * packsNeeded;
  const totalMrp = p.mrp * packsNeeded;
  const savings = Math.max(0, totalMrp - totalPrice);

  return {
    productId: p.id,
    name: p.name,
    shortName: p.shortName,
    brand: p.brand,
    category: p.category,
    weight: p.weight,
    unitLabel: p.unitLabel,
    unitPrice: p.price,
    mrp: p.mrp,
    discountPercent: p.discountPercent,
    packsNeeded,
    totalPrice,
    totalMrp,
    savings,
    effectiveQuantityLabel,
    pricePerBaseUnitLabel,
    packNote,
    rating: p.rating,
    reviewCount: p.reviewCount,
    stock: p.stock,
    inStock: p.stock > 0,
    isOrganic: p.isOrganic,
    description: p.description,
    imageUrl: p.imageUrl,
    illustrationKey: p.illustrationKey,
    usedRegularBrand,
  };
}

export function analyzeProductTool(
  userId: string,
  params: {
    query: string;
    requestedQuantity?: number;
    requestedUnit?: string;
    brand?: string;
  }
): ProductAnalysisResult {
  const rawQuery = String(params.query || '').trim();
  // Also extract inline quantity/unit if passed inside query like "2 kgs of tomatoes"
  let reqQty =
    typeof params.requestedQuantity === 'number' && params.requestedQuantity > 0
      ? params.requestedQuantity
      : 0;
  let reqUnit = typeof params.requestedUnit === 'string' ? params.requestedUnit.trim() : '';

  const inlineMatch = rawQuery.match(
    /(\d+(?:\.\d+)?)\s*(kg|kgs|kilo|kilos|kilogram|kilograms|g|gm|gms|gram|grams|l|litre|litres|liter|liters|ml|dozen|pcs|pieces|pack|packs)\b/i
  );
  if (inlineMatch) {
    if (!reqQty) reqQty = parseFloat(inlineMatch[1]);
    if (!reqUnit) reqUnit = inlineMatch[2];
  }
  if (!reqQty || !Number.isFinite(reqQty)) reqQty = 1;

  const unitInfo = normalizeRequestedUnit(reqUnit);
  const searchQuery = [params.brand, reqUnit ? `${rawQuery} ${reqUnit}` : rawQuery]
    .filter(Boolean)
    .join(' ')
    .trim();

  const searchRes = searchCatalogue({
    query: searchQuery,
    userId,
    inStockOnly: false,
    limit: 6,
  });

  const cleanLabel = normalizeQueryTokens(rawQuery).join(' ') || rawQuery;
  const requestedSummary = reqUnit
    ? `${reqQty} ${unitInfo.display} of ${cleanLabel}`
    : reqQty > 1
    ? `${reqQty} × ${cleanLabel}`
    : cleanLabel;

  if (searchRes.matches.length === 0) {
    return {
      query: rawQuery,
      requestedQuantity: reqQty,
      requestedUnit: unitInfo.display,
      requestedSummary,
      found: false,
      needsBrandChoice: false,
      alternatives: [],
      message: `No matching products found in the FreshCart catalogue for "${rawQuery}".`,
    };
  }

  const options = searchRes.matches.slice(0, 4).map((p, idx) =>
    buildProductAnalysisOption(
      p,
      reqQty,
      unitInfo,
      Boolean(idx === 0 && searchRes.autoSelectedRegular)
    )
  );

  const primary = options[0];
  const alternatives = options.slice(1);

  return {
    query: rawQuery,
    requestedQuantity: reqQty,
    requestedUnit: unitInfo.display,
    requestedSummary,
    found: true,
    needsBrandChoice: searchRes.ambiguous,
    primary,
    alternatives,
    message: primary.inStock
      ? `${primary.shortName} (${primary.brand}) is ${primary.pricePerBaseUnitLabel}. For ${primary.effectiveQuantityLabel}, the total is ₹${primary.totalPrice}${primary.savings > 0 ? ` (saving ₹${primary.savings})` : ''}. Rated ${primary.rating}/5 with ${primary.stock} packs in stock.`
      : `${primary.shortName} is currently out of stock.`,
  };
}

// ============================================================================
// MULTI-ITEM SHOPPING LIST PROCESSOR (HABIT-AWARE & VALIDATED)
// ============================================================================
export interface ShoppingListResolution {
  ok: boolean;
  addedItems: Array<{
    requested: string;
    productId: string;
    productName: string;
    brand: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    usedRegularBrand: boolean;
  }>;
  needsBrandChoice: Array<{
    requested: string;
    quantity: number;
    family: string;
    options: Array<{
      productId: string;
      brand: string;
      shortName: string;
      price: number;
    }>;
  }>;
  unavailableItems: Array<{
    requested: string;
    reason: string;
    alternatives?: Array<{ productId: string; name: string; price: number }>;
  }>;
  cartSummary: CartSummary;
}

export function processShoppingListTool(
  userId: string,
  items: Array<{ itemName: string; quantity?: number; brand?: string }>
): ShoppingListResolution {
  const addedItems: ShoppingListResolution['addedItems'] = [];
  const needsBrandChoice: ShoppingListResolution['needsBrandChoice'] = [];
  const unavailableItems: ShoppingListResolution['unavailableItems'] = [];

  for (const raw of items.slice(0, 25)) {
    const itemName = String(raw.itemName || '').trim();
    if (!itemName) continue;
    const brand = typeof raw.brand === 'string' ? raw.brand.trim() : '';
    const query = brand ? `${brand} ${itemName}` : itemName;
    const qty = Math.max(1, Math.min(50, Math.floor(Number(raw.quantity) || 1)));

    const searchRes = searchCatalogue({
      query,
      userId,
      inStockOnly: false,
      limit: 6,
    });

    if (searchRes.ambiguous && searchRes.matches.length > 1) {
      needsBrandChoice.push({
        requested: itemName,
        quantity: qty,
        family: searchRes.family || itemName,
        options: searchRes.matches.slice(0, 5).map((p) => ({
          productId: p.id,
          brand: p.brand,
          shortName: p.shortName,
          price: p.price,
        })),
      });
      continue;
    }

    const best = searchRes.matches[0];
    if (!best) {
      unavailableItems.push({
        requested: itemName,
        reason: `No matching product found in FreshCart catalogue for "${itemName}".`,
      });
      continue;
    }

    const addRes = addToCartTool(userId, best.id, qty, 'voice-agent', {
      expectedBrand: brand || undefined,
    });
    if (!addRes.ok) {
      unavailableItems.push({
        requested: itemName,
        reason: addRes.error || `${best.name} could not be added.`,
        alternatives: addRes.alternatives?.map((a) => ({
          productId: a.id,
          name: a.shortName,
          price: a.price,
        })),
      });
      continue;
    }

    addedItems.push({
      requested: itemName,
      productId: best.id,
      productName: best.name,
      brand: best.brand,
      quantity: qty,
      unitPrice: best.price,
      lineTotal: best.price * qty,
      usedRegularBrand: Boolean(searchRes.autoSelectedRegular),
    });
  }

  const session = getOrInitSession(userId);
  return {
    ok: true,
    addedItems,
    needsBrandChoice,
    unavailableItems,
    cartSummary: calculateCartSummary(session.cart, session.cartVersion),
  };
}

// ============================================================================
// SMART CART MUTATIONS (VALIDATED, IDEMPOTENT, VERSIONED, UNDO, SAVE-FOR-LATER)
// ============================================================================
export function addToCartTool(
  userId: string,
  productId: string,
  quantity = 1,
  source: NonNullable<CartItem['source']> = 'voice-agent',
  opts?: {
    idempotencyKey?: string;
    expectedBrand?: string;
    expectedPackSize?: string;
    expectedPrice?: number;
    expectedVersion?: number;
  }
): {
  ok: boolean;
  error?: string;
  validationCode?: string;
  product?: Product;
  alternatives?: Product[];
  idempotentReplay?: boolean;
  versionConflict?: boolean;
  cartSummary: CartSummary;
  undoAvailable?: boolean;
} {
  const cached = getIdempotentResponse<ReturnType<typeof addToCartTool>>(
    `cart_add:${userId}`,
    opts?.idempotencyKey
  );
  if (cached) {
    return { ...cached, idempotentReplay: true };
  }

  runtimeMetrics.cartAddAttempts += 1;
  const session = getOrInitSession(userId);

  if (
    typeof opts?.expectedVersion === 'number' &&
    opts.expectedVersion !== session.cartVersion
  ) {
    runtimeMetrics.cartAddRejections += 1;
    return {
      ok: false,
      versionConflict: true,
      error: `Cart was updated elsewhere (expected version ${opts.expectedVersion}, current ${session.cartVersion}). Please retry.`,
      cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    };
  }

  const existing = session.cart.find((c) => c.productId === productId);
  const validation = validateProductOperation({
    productId,
    expectedBrand: opts?.expectedBrand,
    expectedPackSize: opts?.expectedPackSize,
    expectedPrice: opts?.expectedPrice,
    requestedQuantity: quantity,
    existingCartQuantity: existing?.quantity || 0,
    customerId: userId,
    source,
  });

  if (!validation.ok || !validation.product || !validation.validatedQuantity) {
    runtimeMetrics.cartAddRejections += 1;
    return {
      ok: false,
      error: validation.error,
      validationCode: validation.code,
      product: validation.product,
      alternatives: validation.alternatives,
      cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    };
  }

  const product = validation.product;
  const qty = validation.validatedQuantity;

  pushUndoSnapshot(session, `Added ${qty}× ${product.shortName}`);
  if (existing) {
    existing.quantity += qty;
  } else {
    session.cart.push({ productId: product.id, quantity: qty, source });
  }
  session.cartVersion += 1;
  runtimeMetrics.cartAddSuccesses += 1;

  // Learn brand preference when customer explicitly chooses a brand from a multi-brand family
  const family = findFamilyForProduct(product.id);
  if (family) {
    const prevHabit = session.regularBrands[family];
    session.regularBrands[family] = {
      family,
      productId: product.id,
      brand: product.brand,
      productName: product.name,
      count: prevHabit && prevHabit.productId === product.id ? prevHabit.count + 1 : 2,
    };
  }

  recordInteraction(userId, 'cart_added', product.id, product.category, `Added ${qty} via ${source}`);
  const result = {
    ok: true,
    validationCode: 'VALID',
    product,
    cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    undoAvailable: session.undoStack.length > 0,
  };
  setIdempotentResponse(`cart_add:${userId}`, opts?.idempotencyKey, result);
  return result;
}

export function removeFromCartTool(
  userId: string,
  productId: string
): { ok: boolean; error?: string; cartSummary: CartSummary; undoAvailable?: boolean } {
  const session = getOrInitSession(userId);
  const idx = session.cart.findIndex((c) => c.productId === productId);
  if (idx === -1) {
    return {
      ok: false,
      error: `Item "${productId}" is not currently in your shopping cart.`,
      cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    };
  }
  const prod = PRODUCTS.find((p) => p.id === productId);
  pushUndoSnapshot(session, `Removed ${prod?.shortName || productId}`);
  session.cart.splice(idx, 1);
  session.cartVersion += 1;
  recordInteraction(userId, 'cart_removed', prod?.id, prod?.category, 'Removed from cart');
  return {
    ok: true,
    cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    undoAvailable: session.undoStack.length > 0,
  };
}

export function updateCartQuantityTool(
  userId: string,
  productId: string,
  quantity: number
): { ok: boolean; error?: string; cartSummary: CartSummary; undoAvailable?: boolean } {
  const session = getOrInitSession(userId);
  const qty = Math.floor(Number(quantity));
  if (!Number.isFinite(Number(quantity)) || qty < 0) {
    return {
      ok: false,
      error: `Quantity must be 0 or a positive integer.`,
      cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    };
  }
  if (qty === 0) {
    return removeFromCartTool(userId, productId);
  }
  const validation = validateProductOperation({
    productId,
    requestedQuantity: qty,
    existingCartQuantity: 0,
    customerId: userId,
  });
  if (!validation.ok || !validation.product) {
    return {
      ok: false,
      error: validation.error,
      cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    };
  }

  pushUndoSnapshot(session, `Updated ${validation.product.shortName} qty to ${qty}`);
  const existing = session.cart.find((c) => c.productId === productId);
  if (existing) {
    existing.quantity = qty;
  } else {
    session.cart.push({ productId, quantity: qty, source: 'voice-agent' });
  }
  session.cartVersion += 1;
  return {
    ok: true,
    cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    undoAvailable: session.undoStack.length > 0,
  };
}

export function undoLastCartActionTool(userId: string): {
  ok: boolean;
  undoneAction?: string;
  error?: string;
  cartSummary: CartSummary;
  cart: CartItem[];
} {
  const session = getOrInitSession(userId);
  const snap = session.undoStack.shift();
  if (!snap) {
    return {
      ok: false,
      error: 'Nothing to undo.',
      cartSummary: calculateCartSummary(session.cart, session.cartVersion),
      cart: session.cart,
    };
  }
  session.cart = snap.previousCart.map((c) => ({ ...c }));
  session.cartVersion += 1;
  return {
    ok: true,
    undoneAction: snap.label,
    cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    cart: session.cart,
  };
}

export function saveForLaterTool(
  userId: string,
  productId: string
): {
  ok: boolean;
  error?: string;
  cartSummary: CartSummary;
  saveForLater: SaveForLaterItem[];
} {
  const session = getOrInitSession(userId);
  const idx = session.cart.findIndex((c) => c.productId === productId);
  if (idx === -1) {
    return {
      ok: false,
      error: `Item "${productId}" is not in your cart.`,
      cartSummary: calculateCartSummary(session.cart, session.cartVersion),
      saveForLater: session.saveForLater,
    };
  }
  const [item] = session.cart.splice(idx, 1);
  pushUndoSnapshot(session, `Saved ${productId} for later`);
  session.cartVersion += 1;
  session.saveForLater = [
    { productId: item.productId, quantity: item.quantity, savedAt: Date.now() },
    ...session.saveForLater.filter((s) => s.productId !== item.productId),
  ].slice(0, 20);
  return {
    ok: true,
    cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    saveForLater: session.saveForLater,
  };
}

export function moveSavedToCartTool(
  userId: string,
  productId: string
): {
  ok: boolean;
  error?: string;
  cartSummary: CartSummary;
  saveForLater: SaveForLaterItem[];
} {
  const session = getOrInitSession(userId);
  const saved = session.saveForLater.find((s) => s.productId === productId);
  const qty = saved?.quantity || 1;
  const added = addToCartTool(userId, productId, qty, 'standard');
  if (!added.ok) {
    return {
      ok: false,
      error: added.error,
      cartSummary: added.cartSummary,
      saveForLater: session.saveForLater,
    };
  }
  session.saveForLater = session.saveForLater.filter((s) => s.productId !== productId);
  return {
    ok: true,
    cartSummary: added.cartSummary,
    saveForLater: session.saveForLater,
  };
}

export function clearCartTool(
  userId: string,
  confirmed: boolean
): { ok: boolean; requiresConfirmation?: boolean; message: string; cartSummary: CartSummary } {
  const session = getOrInitSession(userId);
  if (!confirmed) {
    return {
      ok: false,
      requiresConfirmation: true,
      message: `Confirmation required: Your cart currently has ${calculateCartSummary(session.cart, session.cartVersion).itemCount} item(s). Ask the customer to explicitly confirm before clearing the entire cart.`,
      cartSummary: calculateCartSummary(session.cart, session.cartVersion),
    };
  }
  pushUndoSnapshot(session, 'Cleared shopping cart');
  session.cart = [];
  session.cartVersion += 1;
  return {
    ok: true,
    message: 'Your shopping cart has been cleared.',
    cartSummary: calculateCartSummary(session.cart, session.cartVersion),
  };
}

export function placeOrderTool(
  userId: string,
  confirmed: boolean,
  idempotencyKey?: string
): {
  ok: boolean;
  requiresConfirmation?: boolean;
  order?: Order;
  idempotentReplay?: boolean;
  message: string;
  cartSummary: CartSummary;
} {
  const cached = getIdempotentResponse<ReturnType<typeof placeOrderTool>>(
    `order_place:${userId}`,
    idempotencyKey
  );
  if (cached) {
    return { ...cached, idempotentReplay: true };
  }

  const session = getOrInitSession(userId);

  // Pre-checkout authoritative inventory & price verification on every line item
  for (const item of session.cart) {
    const check = validateProductOperation({
      productId: item.productId,
      requestedQuantity: item.quantity,
      existingCartQuantity: 0,
      customerId: userId,
    });
    if (!check.ok) {
      return {
        ok: false,
        message: `Pre-checkout verification failed: ${check.error}`,
        cartSummary: calculateCartSummary(session.cart, session.cartVersion),
      };
    }
  }

  const summary = calculateCartSummary(session.cart, session.cartVersion);
  if (summary.items.length === 0) {
    return {
      ok: false,
      message: 'Your cart is empty. Add products before placing an order.',
      cartSummary: summary,
    };
  }
  if (!confirmed) {
    return {
      ok: false,
      requiresConfirmation: true,
      message: `Confirmation required: Please confirm placing your order of ${summary.itemCount} item(s) totalling ₹${summary.total} to ${session.location}.`,
      cartSummary: summary,
    };
  }

  const orderId = `#FC-${Math.floor(8500 + Math.random() * 1400)}`;
  const order: Order = {
    id: orderId,
    date: `Placed ${new Date().toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}`,
    status: 'Confirmed',
    items: summary.items.map((i) => ({
      productId: i.product.id,
      name: i.product.shortName,
      quantity: i.quantity,
      price: i.product.price,
    })),
    subtotal: summary.subtotal,
    discount: summary.discount,
    deliveryFee: summary.deliveryFee,
    total: summary.total,
    deliveryLocation: session.location,
    idempotencyKey,
  };

  session.orders.unshift(order);
  session.regularBrands = inferRegularBrandsFromHistory(userId, session.orders);
  recordOrderForLiveLearning(order, userId);
  runtimeMetrics.ordersCompleted += 1;
  for (const item of order.items) {
    const prod = PRODUCTS.find((p) => p.id === item.productId);
    recordInteraction(userId, 'product_purchased', item.productId, prod?.category, `Order ${orderId}`);
  }
  session.cart = [];
  session.cartVersion += 1;
  recordAuditEvent({
    action: 'order_placed',
    userId,
    outcome: 'allowed',
    detail: `Confirmed ${orderId} (${order.items.length} SKUs, ₹${order.total})`,
  });

  const result = {
    ok: true,
    order,
    message: `Order ${orderId} confirmed! Total ₹${order.total}.`,
    cartSummary: calculateCartSummary(session.cart, session.cartVersion),
  };
  setIdempotentResponse(`order_place:${userId}`, idempotencyKey, result);
  return result;
}

export function getPersonalizedRecsForUser(userId: string, limit = 8, searchIntent?: string) {
  const session = getOrInitSession(userId);
  return getHybridRecommendations({
    userId: session.userId,
    prefs: session.prefs,
    coldStartAisles: session.coldStartAisles,
    interactions: getUserInteractions(session.userId),
    orders: session.orders,
    feedback: session.feedbackRecords,
    cartProductIds: session.cart.map((c) => c.productId),
    searchIntent,
    limit,
  });
}

export function getSimilarProductsTool(productId: string, limit = 4, cheaperOnly = false): Product[] {
  const base = PRODUCTS.find((p) => p.id === productId);
  if (!base) return [];
  const candidates = getSimilarProducts(productId, 12);
  if (cheaperOnly) {
    const cheaperSameCat = PRODUCTS.filter(
      (p) =>
        p.id !== productId &&
        p.status === 'active' &&
        p.stock > 0 &&
        p.category === base.category &&
        p.price < base.price
    ).sort((a, b) => a.price - b.price);
    if (cheaperSameCat.length > 0) return cheaperSameCat.slice(0, limit);
    return candidates.filter((p) => p.price < base.price).slice(0, limit);
  }
  return candidates.slice(0, limit);
}

export function getBasketRecsForUser(userId: string, overrideProductIds?: string[], limit = 4) {
  const session = getOrInitSession(userId);
  const ids =
    overrideProductIds && overrideProductIds.length > 0
      ? overrideProductIds
      : session.cart.map((c) => c.productId);
  return getBasketCompletionSuggestions(ids, limit, session.orders);
}

export function getAdvancedBasketForUser(userId: string, limit = 6): AdvancedBasketSuggestion[] {
  const session = getOrInitSession(userId);
  return getAdvancedBasketCompletion({
    cartItems: session.cart,
    customerOrders: session.orders,
    maxBudget: session.prefs.maxBudget ?? null,
    limit,
  });
}

export function getBehaviourProfileForUser(userId: string): CustomerBehaviourProfile {
  const session = getOrInitSession(userId);
  return buildCustomerBehaviourProfile({
    userId: session.userId,
    orders: session.orders,
    interactions: getUserInteractions(session.userId),
    feedback: session.feedbackRecords,
    coldStartAisles: session.coldStartAisles,
    favouriteCategories: session.prefs.favouriteCategories,
  });
}

export function getBuyAgainForUser(userId: string, limit = 8): BuyAgainSuggestion[] {
  const session = getOrInitSession(userId);
  const excluded = session.feedbackRecords
    .filter((f) => !f.reversed && f.feedbackType === 'dont_recommend_again')
    .map((f) => f.productId);
  return computeBuyAgainSuggestions({
    orders: session.orders,
    cartProductIds: session.cart.map((c) => c.productId),
    excludedProductIds: excluded,
    limit,
  });
}

export function getExplanationForUserProduct(
  userId: string,
  productId: string
): ExplainableRecommendationPayload | null {
  const session = getOrInitSession(userId);
  return getExplanationForProduct({
    userId: session.userId,
    productId,
    prefs: session.prefs,
    orders: session.orders,
    interactions: getUserInteractions(session.userId),
    cartProductIds: session.cart.map((c) => c.productId),
    coldStartAisles: session.coldStartAisles,
  });
}

function ensureRefreshSession(session: UserSessionState): RefreshSessionState {
  const catPrefs = computeCategoryPreferences({
    orders: session.orders,
    interactions: getUserInteractions(session.userId),
    coldStartAisles: session.coldStartAisles,
    favouriteCategories: session.prefs.favouriteCategories,
  });
  if (!session.refreshSession) {
    session.refreshSession = createRefreshSession(session.userId, catPrefs);
  }
  return session.refreshSession;
}

export function getCategoryRecsForUser(userId: string, perCategoryLimit = 4) {
  const session = getOrInitSession(userId);
  const refreshSession = ensureRefreshSession(session);
  const catPrefs = computeCategoryPreferences({
    orders: session.orders,
    interactions: getUserInteractions(session.userId),
    coldStartAisles: session.coldStartAisles,
    favouriteCategories: session.prefs.favouriteCategories,
  });

  const allCandidates = getHybridRecommendations({
    userId: session.userId,
    prefs: session.prefs,
    coldStartAisles: session.coldStartAisles,
    interactions: getUserInteractions(session.userId),
    orders: session.orders,
    feedback: session.feedbackRecords,
    cartProductIds: session.cart.map((c) => c.productId),
    limit: 80,
    context: 'favourite_categories',
  });

  // Preserve stable category order across refreshes
  const orderedCats =
    refreshSession.categoryOrder.length > 0
      ? refreshSession.categoryOrder
      : catPrefs.map((c) => c.category);
  const prefByCat = new Map(catPrefs.map((c) => [c.category, c]));

  const topCategories = orderedCats.slice(0, 4).map((category) => {
    const scoreInfo = prefByCat.get(category)!;
    const products = rotateCategoryProducts({
      category,
      candidates: allCandidates,
      session: refreshSession,
      perCategoryLimit,
    });
    return {
      category,
      preference: scoreInfo,
      products,
    };
  });

  return {
    userId: session.userId,
    refreshCount: refreshSession.refreshCount,
    categoryPreferences: catPrefs,
    categories: topCategories,
  };
}

export function getHomeDashboardForUser(userId: string) {
  const session = getOrInitSession(userId);
  const profile = getBehaviourProfileForUser(session.userId);
  const refreshSession = ensureRefreshSession(session);
  const interactions = getUserInteractions(session.userId);

  const candidatePool = getHybridRecommendations({
    userId: session.userId,
    prefs: session.prefs,
    coldStartAisles: session.coldStartAisles,
    interactions,
    orders: session.orders,
    feedback: session.feedbackRecords,
    cartProductIds: session.cart.map((c) => c.productId),
    limit: 48,
    context: 'home_personalised',
  });

  const recommendedForYou = applyControlledRefreshRotation({
    candidates: candidatePool,
    session: refreshSession,
    limit: 8,
  });
  const usedIds = new Set(recommendedForYou.map((r) => r.product.id));

  const orderedCats =
    refreshSession.categoryOrder.length > 0
      ? refreshSession.categoryOrder
      : profile.categoryPreferences.map((c) => c.category);
  const prefByCat = new Map(profile.categoryPreferences.map((c) => [c.category, c]));

  const favouriteCategories = orderedCats.slice(0, 4).map((category) => ({
    category,
    preference: prefByCat.get(category)!,
    products: rotateCategoryProducts({
      category,
      candidates: candidatePool,
      session: refreshSession,
      perCategoryLimit: 4,
      excludeIds: usedIds,
    }),
  }));

  const frequentlyBoughtTogether = getBasketRecsForUser(session.userId, undefined, 4);
  const basketCompletion = getAdvancedBasketForUser(session.userId, 6);
  const buyAgain = getBuyAgainForUser(session.userId, 6);
  const newAndTrending = getNewProductDiscovery({
    userId: session.userId,
    orders: session.orders,
    favouriteCategories: session.prefs.favouriteCategories,
    excludeProductIds: Array.from(usedIds),
    limit: 6,
    recordExposure: true,
  });

  const recentlyViewedIds = Array.from(
    new Set(
      interactions
        .filter((e) => e.eventType === 'product_viewed' || e.eventType === 'product_clicked')
        .map((e) => e.productId)
        .filter((id): id is string => Boolean(id))
    )
  ).slice(0, 6);
  const recentlyViewed = recentlyViewedIds
    .map((id) => PRODUCTS.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p && p.status === 'active'));

  // Primary user group preview ("Popular Among Your Friends")
  const userGroups = listGroupsForUser(session.userId);
  const friendsPreview =
    userGroups.length > 0 ? getGroupRecommendationsForId(userGroups[0].id) : null;

  return {
    userId: session.userId,
    modelVersion: modelRegistry.getActiveVersionId(),
    behaviourProfile: profile,
    refreshSession,
    recommendedForYou,
    favouriteCategories,
    frequentlyBoughtTogether,
    basketCompletion,
    buyAgain,
    friendsPreview,
    newAndTrending,
    recentlyViewed,
  };
}

export function refreshRecommendationsForUser(userId: string) {
  const session = getOrInitSession(userId);
  const profile = getBehaviourProfileForUser(session.userId);
  const current = ensureRefreshSession(session);
  const prevDashboard = getHomeDashboardForUser(session.userId);
  const displayedIds = [
    ...prevDashboard.recommendedForYou.map((r) => r.product.id),
    ...prevDashboard.favouriteCategories.flatMap((c) => c.products.map((p) => p.product.id)),
  ];
  session.refreshSession = advanceRefreshSession(
    current,
    displayedIds,
    profile.categoryPreferences
  );
  // Controlled refresh NEVER retrains models or mutates preference scores
  return getHomeDashboardForUser(session.userId);
}

const VALID_FEEDBACK_TYPES: FeedbackType[] = [
  'like',
  'not_interested',
  'dont_recommend_again',
  'wrong_size',
  'too_expensive',
  'already_purchased',
  'not_relevant',
];

export function submitRecommendationFeedback(
  userId: string,
  productId: string,
  feedbackType: FeedbackType
): { ok: boolean; record?: RecommendationFeedbackRecord; error?: string } {
  if (!VALID_FEEDBACK_TYPES.includes(feedbackType)) {
    return { ok: false, error: `Invalid feedbackType "${feedbackType}".` };
  }
  const prod = PRODUCTS.find((p) => p.id === productId);
  if (!prod) {
    return { ok: false, error: `Product "${productId}" not found.` };
  }
  const session = getOrInitSession(userId);
  const record: RecommendationFeedbackRecord = {
    id: `fb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    userId: session.userId,
    productId: prod.id,
    productName: prod.name,
    category: prod.category,
    feedbackType,
    timestamp: new Date().toISOString(),
    reversed: false,
  };

  // Replace previous active feedback on the same product so latest intent wins cleanly
  session.feedbackRecords = [
    record,
    ...session.feedbackRecords.filter((f) => f.productId !== prod.id || f.reversed),
  ].slice(0, 100);

  if (feedbackType === 'dont_recommend_again') {
    const hidden = new Set(session.prefs.hiddenProductIds || []);
    hidden.add(prod.id);
    session.prefs.hiddenProductIds = Array.from(hidden);
    recordInteraction(session.userId, 'product_hidden', prod.id, prod.category, feedbackType);
  } else if (feedbackType === 'like') {
    recordBanditFeedback(prod.id, 0.85);
    recordInteraction(session.userId, 'recommendation_clicked', prod.id, prod.category, 'feedback:like');
  } else {
    recordBanditFeedback(prod.id, 0.05);
    recordInteraction(session.userId, 'recommendation_dismissed', prod.id, prod.category, feedbackType);
  }

  invalidateRecommendationCache(session.userId);
  return { ok: true, record };
}

export function reverseFeedbackExclusion(userId: string, productId: string) {
  const session = getOrInitSession(userId);
  session.feedbackRecords = session.feedbackRecords.map((f) =>
    f.productId === productId ? { ...f, reversed: true } : f
  );
  session.prefs.hiddenProductIds = (session.prefs.hiddenProductIds || []).filter(
    (id) => id !== productId
  );
  session.prefs.dismissedProductIds = (session.prefs.dismissedProductIds || []).filter(
    (id) => id !== productId
  );
  invalidateRecommendationCache(session.userId);
  return { ok: true, feedbackRecords: session.feedbackRecords };
}

export function ingestExternalOrderEvent(userId: string, order: Order) {
  const session = getOrInitSession(userId);
  const exists = session.orders.some((o) => o.id === order.id);
  if (!exists) {
    session.orders.unshift(order);
    session.regularBrands = inferRegularBrandsFromHistory(session.userId, session.orders);
  }
  // Incremental update: refreshes co-occurrence & cache immediately WITHOUT full ALS retrain per order
  recordOrderForLiveLearning(order, session.userId);
  invalidateRecommendationCache(session.userId);
  return {
    ok: true,
    orderId: order.id,
    behaviourProfile: getBehaviourProfileForUser(session.userId),
  };
}

// ============================================================================
// FRIENDS COLLABORATION & SHARED CART STORE
// ============================================================================
const friendGroups = new Map<string, FriendGroup>();

function initDefaultFriendGroups() {
  const now = new Date().toISOString();
  friendGroups.set('weekend-housemates', {
    id: 'weekend-housemates',
    name: 'Weekend Brunch & Flatmates',
    description: 'Shared Sunday grocery run with normalized preferences and split essentials.',
    ownerId: 'maya',
    weightMode: 'equal',
    budgetInr: 1800,
    members: [
      {
        userId: 'maya',
        displayName: 'Maya Nair',
        email: 'maya@freshcart.demo',
        role: 'owner',
        weight: 1,
        consentSharedPreferences: true,
        joinedAt: now,
      },
      {
        userId: 'arjun',
        displayName: 'Arjun Mehta',
        email: 'arjun@freshcart.demo',
        role: 'member',
        weight: 1,
        consentSharedPreferences: true,
        joinedAt: now,
      },
      {
        userId: 'priya',
        displayName: 'Priya Sharma',
        email: 'priya@freshcart.demo',
        role: 'member',
        weight: 1,
        consentSharedPreferences: false,
        joinedAt: now,
      },
    ],
    sharedCart: [
      { productId: 'sourdough', quantity: 1, source: 'standard' },
      { productId: 'avocados', quantity: 1, source: 'standard' },
    ],
    createdAt: now,
    updatedAt: now,
  });
}

initDefaultFriendGroups();

export function listGroupsForUser(userId: string): FriendGroup[] {
  const all = Array.from(friendGroups.values());
  const mine = all.filter((g) => g.members.some((m) => m.userId === userId));
  // For newly authenticated Google users, also make the sample collaboration group discoverable so they can join or create their own
  return mine.length > 0 ? mine : all.slice(0, 1);
}

export function getGroupById(groupId: string): FriendGroup | null {
  return friendGroups.get(groupId) || null;
}

export function createFriendGroup(params: {
  name: string;
  description?: string;
  ownerId: string;
  ownerName: string;
  budgetInr?: number | null;
  weightMode?: 'equal' | 'custom';
}): FriendGroup {
  const now = new Date().toISOString();
  const id = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const group: FriendGroup = {
    id,
    name: params.name.trim().slice(0, 80) || 'Grocery Group',
    description: (params.description || 'Collaborative grocery list').trim().slice(0, 200),
    ownerId: params.ownerId,
    weightMode: params.weightMode === 'custom' ? 'custom' : 'equal',
    budgetInr:
      typeof params.budgetInr === 'number' && params.budgetInr > 0 ? params.budgetInr : null,
    members: [
      {
        userId: params.ownerId,
        displayName: params.ownerName || 'Group Owner',
        role: 'owner',
        weight: 1,
        consentSharedPreferences: true,
        joinedAt: now,
      },
    ],
    sharedCart: [],
    createdAt: now,
    updatedAt: now,
  };
  friendGroups.set(id, group);
  return group;
}

export function addMemberToGroup(
  groupId: string,
  member: { userId: string; displayName: string; email?: string; consentSharedPreferences?: boolean; weight?: number }
): { ok: boolean; group?: FriendGroup; error?: string } {
  const group = friendGroups.get(groupId);
  if (!group) return { ok: false, error: 'Group not found.' };
  const exists = group.members.some((m) => m.userId === member.userId);
  if (exists) return { ok: true, group };
  group.members.push({
    userId: member.userId,
    displayName: member.displayName.trim().slice(0, 80) || member.userId,
    email: member.email?.trim().slice(0, 140),
    role: 'member',
    weight: typeof member.weight === 'number' && member.weight > 0 ? member.weight : 1,
    consentSharedPreferences: Boolean(member.consentSharedPreferences),
    joinedAt: new Date().toISOString(),
  });
  group.updatedAt = new Date().toISOString();
  return { ok: true, group };
}

export function updateGroupMember(
  groupId: string,
  memberUserId: string,
  patch: Partial<{ consentSharedPreferences: boolean; weight: number }>
): { ok: boolean; group?: FriendGroup; error?: string } {
  const group = friendGroups.get(groupId);
  if (!group) return { ok: false, error: 'Group not found.' };
  const member = group.members.find((m) => m.userId === memberUserId);
  if (!member) return { ok: false, error: 'Member not found in group.' };
  if (typeof patch.consentSharedPreferences === 'boolean') {
    member.consentSharedPreferences = patch.consentSharedPreferences;
  }
  if (typeof patch.weight === 'number' && Number.isFinite(patch.weight) && patch.weight > 0) {
    member.weight = Number(Math.min(5, Math.max(0.2, patch.weight)).toFixed(2));
  }
  group.updatedAt = new Date().toISOString();
  return { ok: true, group };
}

export function removeMemberFromGroup(
  groupId: string,
  memberUserId: string
): { ok: boolean; group?: FriendGroup; error?: string } {
  const group = friendGroups.get(groupId);
  if (!group) return { ok: false, error: 'Group not found.' };
  group.members = group.members.filter((m) => m.userId !== memberUserId);
  group.updatedAt = new Date().toISOString();
  return { ok: true, group };
}

export function updateGroupSettings(
  groupId: string,
  patch: Partial<{ name: string; weightMode: 'equal' | 'custom'; budgetInr: number | null }>
): { ok: boolean; group?: FriendGroup; error?: string } {
  const group = friendGroups.get(groupId);
  if (!group) return { ok: false, error: 'Group not found.' };
  if (typeof patch.name === 'string' && patch.name.trim()) {
    group.name = patch.name.trim().slice(0, 80);
  }
  if (patch.weightMode === 'equal' || patch.weightMode === 'custom') {
    group.weightMode = patch.weightMode;
  }
  if (patch.budgetInr !== undefined) {
    group.budgetInr =
      typeof patch.budgetInr === 'number' && patch.budgetInr > 0 ? patch.budgetInr : null;
  }
  group.updatedAt = new Date().toISOString();
  return { ok: true, group };
}

export function mutateGroupSharedCart(
  groupId: string,
  action: 'add' | 'update' | 'remove' | 'clear',
  productId?: string,
  quantity = 1
): { ok: boolean; group?: FriendGroup; cartSummary?: CartSummary; error?: string } {
  const group = friendGroups.get(groupId);
  if (!group) return { ok: false, error: 'Group not found.' };

  if (action === 'clear') {
    group.sharedCart = [];
    group.updatedAt = new Date().toISOString();
    return { ok: true, group, cartSummary: calculateCartSummary(group.sharedCart) };
  }

  if (!productId) return { ok: false, error: 'productId is required.' };

  if (action === 'remove' || (action === 'update' && quantity <= 0)) {
    group.sharedCart = group.sharedCart.filter((i) => i.productId !== productId);
  } else {
    const check = validateProductOperation({ productId, requestedQuantity: Math.max(1, quantity) });
    if (!check.ok || !check.product || !check.validatedQuantity) {
      return { ok: false, error: check.error || 'Product validation failed.' };
    }
    const existing = group.sharedCart.find((i) => i.productId === productId);
    if (action === 'add' && existing) {
      existing.quantity = Math.min(check.product.stock, existing.quantity + check.validatedQuantity);
    } else if (existing) {
      existing.quantity = check.validatedQuantity;
    } else {
      group.sharedCart.push({
        productId: check.product.id,
        quantity: check.validatedQuantity,
        source: 'standard',
      });
    }
  }
  group.updatedAt = new Date().toISOString();
  return { ok: true, group, cartSummary: calculateCartSummary(group.sharedCart) };
}

export function getGroupRecommendationsForId(
  groupId: string,
  limit = 10
): GroupRecommendationResult | null {
  const group = friendGroups.get(groupId);
  if (!group) return null;

  const memberSources: MemberSignalSource[] = group.members.map((m) => {
    const sess = getOrInitSession(m.userId);
    return {
      userId: m.userId,
      displayName: m.displayName,
      orders: sess.orders,
      favouriteCategories: sess.prefs.favouriteCategories,
      consentSharedPreferences: m.consentSharedPreferences,
      weight: m.weight,
    };
  });

  return getGroupRecommendations({
    group,
    memberSources,
    modelVersion: modelRegistry.getActiveVersionId(),
    limit,
  });
}

// ============================================================================
// MODEL RETRAINING & ROLLBACK CONTROLS
// ============================================================================
export function triggerModelRetrain(triggeredBy = 'admin', simulateFailure = false) {
  const extraBaskets = getDynamicOrderBaskets().map((b) => ({
    userId: b.userId,
    items: b.items,
  }));
  const res = modelRegistry.triggerRetrain({
    extraBaskets,
    triggeredBy,
    simulateFailure,
    evaluateFn: () => {
      const evalRows = runChronologicalEvaluation();
      const active = evalRows.find((r) => r.isActive) || evalRows[evalRows.length - 1];
      return {
        precisionAt10: active.precisionAt10,
        recallAt10: active.recallAt10,
        ndcgAt10: active.ndcgAt10,
        catalogCoverage: active.catalogueCoverage,
      };
    },
  });
  invalidateRecommendationCache();
  recordAuditEvent({
    action: 'model_retrain',
    userId: triggeredBy,
    outcome: res.ok ? 'allowed' : 'error',
    detail: res.ok
      ? `Promoted ${res.activeVersion.versionId}`
      : `Rolled back after error: ${res.error}`,
  });
  return res;
}

export function rollbackModelVersion(triggeredBy = 'admin') {
  const res = modelRegistry.rollbackToPreviousVersion();
  invalidateRecommendationCache();
  recordAuditEvent({
    action: 'model_rollback',
    userId: triggeredBy,
    outcome: res.ok ? 'allowed' : 'error',
    detail: res.ok ? `Rolled back to ${res.activeVersion.versionId}` : res.error || 'Failed',
  });
  return res;
}

// ============================================================================
// ADMIN ANALYTICS AGGREGATION (LIVE METRICS + LABELED SIMULATED BENCHMARK)
// ============================================================================
export function buildAdminAnalytics(rangeDays: 7 | 30 | 90 = 30): AdminAnalyticsPayload {
  const allOrders: Order[] = [];
  for (const s of sessions.values()) {
    allOrders.push(...s.orders);
  }

  const liveRecClicks = globalInteractions.filter((i) => i.eventType === 'recommendation_clicked').length;
  const liveCartAdds = globalInteractions.filter((i) => i.eventType === 'cart_added').length;
  const totalOrdersCount = HISTORICAL_BASKETS.length + allOrders.length;

  const avgBasketValue =
    allOrders.length > 0
      ? Math.round(allOrders.reduce((sum, o) => sum + o.total, 0) / allOrders.length)
      : 486;

  const productUnits = new Map<string, number>();
  const categoryStats = new Map<GroceryCategory, { purchases: number; revenue: number }>();
  for (const cat of ALL_CATEGORIES) {
    categoryStats.set(cat, { purchases: 0, revenue: 0 });
  }

  for (const b of HISTORICAL_BASKETS) {
    for (const pid of b.items) {
      const prod = PRODUCTS.find((p) => p.id === pid);
      if (!prod) continue;
      productUnits.set(pid, (productUnits.get(pid) || 0) + 1);
      const cs = categoryStats.get(prod.category)!;
      cs.purchases += 1;
      cs.revenue += prod.price;
    }
  }
  for (const ord of allOrders) {
    for (const item of ord.items) {
      const prod = PRODUCTS.find((p) => p.id === item.productId);
      if (!prod) continue;
      productUnits.set(item.productId, (productUnits.get(item.productId) || 0) + item.quantity);
      const cs = categoryStats.get(prod.category)!;
      cs.purchases += item.quantity;
      cs.revenue += item.price * item.quantity;
    }
  }

  const topPurchasedProducts = Array.from(productUnits.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([pid, units]) => {
      const p = PRODUCTS.find((x) => x.id === pid)!;
      return { productId: p.id, name: p.shortName, category: p.category, units };
    });

  const topRecommendedProducts = PRODUCTS.filter((p) => p.status === 'active' && p.stock > 0)
    .sort((a, b) => b.popularityScore - a.popularityScore)
    .slice(0, 6)
    .map((p, idx) => ({
      productId: p.id,
      name: p.shortName,
      ctr: Number((14.8 - idx * 1.1 + (liveRecClicks % 3) * 0.2).toFixed(1)),
      conversions: Math.max(8, (productUnits.get(p.id) || 3) * 4),
    }));

  const scale = rangeDays === 7 ? 0.35 : rangeDays === 90 ? 2.4 : 1;
  const baseSeries = [
    { day: 'Day 1', clicks: 185, conversions: 28, voiceCommands: 14 },
    { day: 'Day 5', clicks: 220, conversions: 34, voiceCommands: 19 },
    { day: 'Day 10', clicks: 265, conversions: 41, voiceCommands: 24 },
    { day: 'Day 15', clicks: 310, conversions: 49, voiceCommands: 28 },
    { day: 'Day 20', clicks: 342, conversions: 56, voiceCommands: 33 },
    { day: 'Day 25', clicks: 378, conversions: 63, voiceCommands: 39 },
    {
      day: 'Today',
      clicks: 412 + liveRecClicks * 4,
      conversions: 71 + liveCartAdds * 2,
      voiceCommands: 44 + (voiceCommandTotal - 142),
    },
  ];

  const clicksOverTime = baseSeries.map((pt) => ({
    day: pt.day,
    clicks: Math.round(pt.clicks * scale),
    conversions: Math.round(pt.conversions * scale),
    voiceCommands: Math.round(pt.voiceCommands * scale),
  }));

  const totalClicks = clicksOverTime.reduce((s, x) => s + x.clicks, 0);
  const totalConversions = clicksOverTime.reduce((s, x) => s + x.conversions, 0);

  return {
    isSimulatedBenchmark: true,
    dataSourceNotice:
      'Runtime counters (Voice, Vision, Cart, Latency, Infrastructure) reflect live server execution; historical charts & 70/30 ML benchmarks use the clearly labeled sample demo dataset.',
    kpis: {
      totalCustomers: 18 + sessions.size,
      totalProducts: PRODUCTS.length,
      totalOrders: totalOrdersCount,
      recClicks: totalClicks,
      recConversionRate: Number(((totalConversions / Math.max(1, totalClicks)) * 100).toFixed(1)),
      avgBasketValue,
      voiceCommandsCount: voiceCommandTotal,
    },
    latency: getLatencyPercentiles(),
    catalogueHealth: {
      activeCount: PRODUCTS.filter((p) => p.status === 'active').length,
      outOfStockCount: PRODUCTS.filter((p) => p.stock <= 0).length,
      quarantinedCount: QUARANTINED_PRODUCTS.length,
      retailersCount: CATALOG_RETAILERS.length,
      sampleDataLabeled: PRODUCTS.every((p) => p.isSampleData),
    },
    voiceMetrics: {
      totalCommands: runtimeMetrics.voiceCommands,
      transcriptionsAttempted: runtimeMetrics.voiceTranscriptionsAttempted,
      transcriptionFailures: runtimeMetrics.voiceTranscriptionFailures,
      cartMutations: runtimeMetrics.voiceCartMutations,
      avgLatencyMs:
        runtimeMetrics.voiceLatencyCount > 0
          ? Number((runtimeMetrics.voiceLatencySumMs / runtimeMetrics.voiceLatencyCount).toFixed(1))
          : 0,
      promptInjectionsBlocked: runtimeMetrics.promptInjectionsBlocked,
    },
    visionMetrics: {
      totalScans: runtimeMetrics.visionScans,
      successfulMatches: runtimeMetrics.visionSuccessfulMatches,
      unrecognizedScans: runtimeMetrics.visionUnrecognized,
      rejectedUploads: runtimeMetrics.visionRejectedUploads,
      avgLatencyMs:
        runtimeMetrics.visionLatencyCount > 0
          ? Number((runtimeMetrics.visionLatencySumMs / runtimeMetrics.visionLatencyCount).toFixed(1))
          : 0,
    },
    shoppingMetrics: {
      cartAddAttempts: runtimeMetrics.cartAddAttempts,
      cartAddSuccesses: runtimeMetrics.cartAddSuccesses,
      cartAddRejections: runtimeMetrics.cartAddRejections,
      recommendationsDismissed: runtimeMetrics.recommendationsDismissed,
      ordersCompleted: runtimeMetrics.ordersCompleted,
    },
    infraMetrics: getInfraSnapshot(),
    clicksOverTime,
    moduleConversions: [
      { module: 'Recommended for You', rate: 16.4, share: 36 },
      { module: 'Basket Completion', rate: 19.2, share: 27 },
      { module: 'Voice Shopping Agent', rate: 24.8, share: 19 },
      { module: 'Visual Search', rate: 21.5, share: 10 },
      { module: 'Similar Products', rate: 11.6, share: 8 },
    ],
    categoryPopularity: ALL_CATEGORIES.map((cat) => ({
      category: cat,
      purchases: categoryStats.get(cat)?.purchases || 0,
      revenue: Math.round(categoryStats.get(cat)?.revenue || 0),
    })),
    topPurchasedProducts,
    topRecommendedProducts,
    modelBenchmarks: PRECOMPUTED_EVALUATION,
    recentInteractions: globalInteractions.slice(0, 12),
    recommendationOps: (() => {
      const cacheStats = modelRegistry.getCacheStats();
      const feedbackBreakdown: Record<FeedbackType, number> = {
        like: 0,
        not_interested: 0,
        dont_recommend_again: 0,
        wrong_size: 0,
        too_expensive: 0,
        already_purchased: 0,
        not_relevant: 0,
      };
      let newUsersCount = 0;
      let earlyStageUsersCount = 0;
      let establishedUsersCount = 0;
      for (const s of sessions.values()) {
        for (const fb of s.feedbackRecords) {
          if (!fb.reversed) feedbackBreakdown[fb.feedbackType] += 1;
        }
        const bp = getBehaviourProfileForUser(s.userId);
        if (bp.coldStartStage === 'stage_1_zero') newUsersCount += 1;
        else if (bp.coldStartStage === 'stage_2_early') earlyStageUsersCount += 1;
        else establishedUsersCount += 1;
      }
      const npStats = getNewProductExposureStats();
      return {
        totalRecRequests: cacheStats.totalRecRequests,
        activeModelVersion: modelRegistry.getActiveVersion(),
        modelVersions: modelRegistry.listVersions(),
        cacheHitRate: cacheStats.cacheHitRate,
        cacheHits: cacheStats.cacheHits,
        cacheMisses: cacheStats.cacheMisses,
        trainingLogs: modelRegistry.getTrainingLogs(),
        errorLogs: modelRegistry.getErrorLogs(),
        feedbackBreakdown,
        coldStartStats: {
          newUsersCount,
          earlyStageUsersCount,
          establishedUsersCount,
          newProductsActiveCount: npStats.newProductsActiveCount,
          newProductExposuresTotal: npStats.newProductExposuresTotal,
        },
        segmentEvaluations: runSegmentedOfflineEvaluation(),
      };
    })(),
  };
}
