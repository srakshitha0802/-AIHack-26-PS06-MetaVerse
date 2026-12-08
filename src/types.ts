export type AppRoute =
  | 'landing'
  | 'voice'
  | 'home'
  | 'friends'
  | 'catalogue'
  | 'product'
  | 'cart'
  | 'profile'
  | 'admin';

export type ShoppingMode = 'personal' | 'friends' | 'shared_cart';

export type ColdStartStage = 'stage_1_zero' | 'stage_2_early' | 'stage_3_established';

export type FeedbackType =
  | 'like'
  | 'not_interested'
  | 'dont_recommend_again'
  | 'wrong_size'
  | 'too_expensive'
  | 'already_purchased'
  | 'not_relevant';

export type GroceryCategory =
  | 'Fruits & Vegetables'
  | 'Dairy & Eggs'
  | 'Staples & Pantry'
  | 'Bakery'
  | 'Snacks'
  | 'Instant & Breakfast'
  | 'Beverages'
  | 'Meat & Frozen'
  | 'Personal Care'
  | 'Household'
  | 'Baby & Pet Care'
  | 'Home & Stationery';

export type ColdStartAisle = GroceryCategory;

export type VoiceLanguage = 'en-IN' | 'hi-IN' | 'te-IN' | 'ta-IN' | 'kn-IN';

export type VoiceState = 'idle' | 'listening' | 'processing' | 'speaking' | 'error';

export type InteractionEventType =
  | 'product_viewed'
  | 'product_clicked'
  | 'cart_added'
  | 'cart_removed'
  | 'product_purchased'
  | 'recommendation_clicked'
  | 'recommendation_dismissed'
  | 'product_hidden'
  | 'voice_command_executed'
  | 'visual_search_executed';

export type InventoryStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'unverified';

export type ProductStatus = 'active' | 'inactive' | 'quarantined';

export type ProductIllustrationKey =
  | 'yogurt'
  | 'avocados'
  | 'oat_milk'
  | 'granola'
  | 'strawberries'
  | 'sourdough'
  | 'butter'
  | 'jam'
  | 'cold_brew'
  | 'spinach'
  | 'dish_soap'
  | 'tomatoes'
  | 'milk_toned'
  | 'milk_full'
  | 'eggs'
  | 'paneer'
  | 'apples'
  | 'bananas'
  | 'bread_wheat'
  | 'bread_multi'
  | 'almonds'
  | 'chocolate'
  | 'green_tea'
  | 'laundry'
  | 'handwash'
  | 'lotion'
  | 'rice'
  | 'atta'
  | 'oil'
  | 'onions'
  | 'potatoes'
  | 'dal'
  | 'salt'
  | 'tea_black'
  | 'coffee_instant'
  | 'fruit_citrus'
  | 'fruit_tropical'
  | 'fruit_grapes'
  | 'fruit_melon'
  | 'veg_green'
  | 'veg_root'
  | 'veg_herb'
  | 'cheese'
  | 'ghee'
  | 'dairy_drink'
  | 'flour'
  | 'pulses'
  | 'spices'
  | 'sweetener'
  | 'biscuits'
  | 'chips'
  | 'namkeen'
  | 'noodles'
  | 'cereal'
  | 'spread'
  | 'sauce'
  | 'bakery_treat'
  | 'soda'
  | 'juice'
  | 'water'
  | 'health_drink'
  | 'soap'
  | 'shampoo'
  | 'skincare'
  | 'oral_care'
  | 'hygiene'
  | 'detergent'
  | 'cleaner'
  | 'home_wrap'
  | 'baby_care'
  | 'pet_care'
  | 'meat'
  | 'seafood'
  | 'frozen'
  | 'stationery'
  | 'electrical'
  | 'kitchenware';

export interface RetailerListing {
  retailerId: string;
  retailerName: string;
  price: number;
  mrp: number;
  inventoryStatus: InventoryStatus;
  isSampleData: boolean;
  lastUpdatedAt: string;
}

export interface RawProductInput {
  id: string;
  name: string;
  shortName: string;
  category: GroceryCategory;
  subcategory?: string;
  brand: string;
  weight: string;
  packSize?: string;
  unitLabel: string;
  price: number;
  originalPrice?: number;
  mrp?: number;
  discountPercent?: number;
  discountLabel?: string;
  rating: number;
  reviewCount: number;
  stock: number;
  inventoryStatus?: InventoryStatus;
  status?: ProductStatus;
  barcode?: string;
  retailerId?: string;
  retailerListings?: RetailerListing[];
  lastUpdatedAt?: string;
  isOrganic: boolean;
  isNewProduct?: boolean;
  tags: string[];
  aliases: string[];
  description: string;
  imageUrl?: string;
  illustrationKey: ProductIllustrationKey;
  popularityScore: number;
}

export interface Product extends RawProductInput {
  subcategory: string;
  mrp: number;
  discountPercent: number;
  packSize: string;
  retailerId: string;
  retailerListings: RetailerListing[];
  inventoryStatus: InventoryStatus;
  status: ProductStatus;
  lastUpdatedAt: string;
  isSampleData: boolean;
}

export interface QuarantinedProductRecord {
  rawId: string;
  rawName: string;
  reasons: string[];
  quarantinedAt: string;
}

export interface ProductValidationCheck {
  check: string;
  passed: boolean;
  detail: string;
}

export interface ProductValidationInput {
  productId?: string;
  expectedBrand?: string;
  expectedPackSize?: string;
  expectedVariant?: string;
  expectedPrice?: number;
  requestedQuantity?: number;
  existingCartQuantity?: number;
  customerId?: string;
  source?: string;
}

export interface ProductValidationResult {
  ok: boolean;
  code:
    | 'VALID'
    | 'INVALID_ID'
    | 'NOT_FOUND'
    | 'INACTIVE_PRODUCT'
    | 'BRAND_MISMATCH'
    | 'PACK_SIZE_MISMATCH'
    | 'PRICE_MISMATCH'
    | 'OUT_OF_STOCK'
    | 'INSUFFICIENT_STOCK'
    | 'QUANTITY_LIMIT_EXCEEDED'
    | 'INVALID_QUANTITY'
    | 'CUSTOMER_INELIGIBLE';
  error?: string;
  product?: Product;
  authoritativePrice?: number;
  validatedQuantity?: number;
  checks: ProductValidationCheck[];
  alternatives?: Product[];
}

export interface CartItem {
  productId: string;
  quantity: number;
  source?: 'standard' | 'ai-pick' | 'bundle' | 'basket-completion' | 'voice-agent' | 'visual-search';
}

export interface SaveForLaterItem {
  productId: string;
  quantity: number;
  savedAt: number;
}

export interface CartUndoAction {
  id: string;
  label: string;
  previousCart: CartItem[];
  timestamp: number;
}

export interface CartSummary {
  items: Array<{
    product: Product;
    quantity: number;
    lineTotal: number;
    source: NonNullable<CartItem['source']>;
  }>;
  itemCount: number;
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  freeDeliveryThreshold: number;
  version?: number;
}

export interface OrderItemSummary {
  productId: string;
  name: string;
  quantity: number;
  price: number;
}

export interface Order {
  id: string;
  date: string;
  status: 'Confirmed' | 'Preparing' | 'Delivered' | 'Cancelled';
  items: OrderItemSummary[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  deliveryLocation?: string;
  idempotencyKey?: string;
}

export interface PrivacyConsentState {
  voiceHistoryRetention: boolean;
  personalizationConsent: boolean;
  analyticsConsent: boolean;
  updatedAt: string;
}

export interface PersonalisationPrefs {
  collaborativeFiltering: boolean;
  prioritiseOrganic: boolean;
  showAiExplanations: boolean;
  favouriteCategories: GroceryCategory[];
  hybridCfWeight: number;
  preferredLanguage: VoiceLanguage;
  personalizationEnabled?: boolean;
  maxBudget?: number | null;
  dismissedProductIds?: string[];
  hiddenProductIds?: string[];
}

export interface CustomerPersona {
  id: string;
  name: string;
  email: string;
  badge: string;
  location: string;
  isColdStart: boolean;
  initialOrders: Order[];
  initialCart: CartItem[];
  initialWishlist: string[];
  initialColdStartAisles: ColdStartAisle[];
  initialPrefs: PersonalisationPrefs;
}

export interface RecommendationReason {
  type:
    | 'collaborative_filtering'
    | 'content_based'
    | 'category_preference'
    | 'frequently_bought_together'
    | 'replenishment'
    | 'cold_start'
    | 'new_product_discovery'
    | 'group_consensus'
    | 'popularity'
    | 'budget';
  message: string;
  evidence?: Record<string, string | number | boolean>;
}

export interface ExplainableRecommendationPayload {
  product_id: string;
  product_name: string;
  score: number;
  recommendation_type: string;
  contributing_signals: Record<string, number>;
  reasons: RecommendationReason[];
  model_version: string;
  context: string;
}

export interface RecommendationItem {
  product: Product;
  hybridScore: number;
  collaborativeScore: number;
  contentScore: number;
  neuralScore?: number;
  alsScore?: number;
  categoryPreferenceScore?: number;
  banditBoost?: number;
  contextScore?: number;
  matchPercent: number;
  reason: string;
  reasonType: 'collaborative' | 'content' | 'category' | 'cold-start' | 'basket' | 'budget';
  badgeLabel?: string;
  explanations: {
    contentBased: string;
    collaborative: string;
    categoryMatch: string;
  };
  explanationPayload?: ExplainableRecommendationPayload;
}

export interface BasketRuleSuggestion {
  product: Product;
  antecedentNames: string[];
  support: number;
  confidence: number;
  lift: number;
  reason: string;
  fromPreviousOrder?: boolean;
  sourceOrderId?: string;
}

export interface NlpQueryAnalysis {
  originalQuery: string;
  normalizedQuery: string;
  correctedTokens: Array<{ raw: string; corrected: string }>;
  intent:
    | 'analyze_product'
    | 'recipe_rag'
    | 'reorder_fbt'
    | 'budget_search'
    | 'nutrition_search'
    | 'general_search';
  detectedQuantity?: number;
  detectedUnit?: string;
  maxPriceInr?: number;
  dietaryTraits: string[];
  culinaryContext?: string;
  expandedKeywords: string[];
}

export interface RagSearchItem {
  product: Product;
  rrfScore: number;
  bm25Score: number;
  semanticScore: number;
  usedDenseEmbeddings: boolean;
  matchReason: string;
}

export interface RagSearchResponse {
  ok: boolean;
  query: string;
  nlp: NlpQueryAnalysis;
  retrievalMode: 'hybrid_gemini_embedding_bm25' | 'bm25_nlp_lexical';
  embeddingModel?: string;
  latencyMs: number;
  results: RagSearchItem[];
}

export interface InteractionRecord {
  id: string;
  userId: string;
  eventType: InteractionEventType;
  productId?: string;
  category?: GroceryCategory;
  detail?: string;
  timestamp: number;
}

export interface VoiceToolTrace {
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
}

export interface ProductAnalysisOption {
  productId: string;
  name: string;
  shortName: string;
  brand: string;
  category: GroceryCategory;
  weight: string;
  unitLabel: string;
  unitPrice: number;
  mrp: number;
  discountPercent: number;
  packsNeeded: number;
  totalPrice: number;
  totalMrp: number;
  savings: number;
  effectiveQuantityLabel: string;
  pricePerBaseUnitLabel: string;
  packNote?: string;
  rating: number;
  reviewCount: number;
  stock: number;
  inStock: boolean;
  isOrganic: boolean;
  description: string;
  imageUrl?: string;
  illustrationKey: ProductIllustrationKey;
  usedRegularBrand?: boolean;
}

export interface ProductAnalysisResult {
  query: string;
  requestedQuantity: number;
  requestedUnit: string;
  requestedSummary: string;
  found: boolean;
  needsBrandChoice: boolean;
  primary?: ProductAnalysisOption;
  alternatives: ProductAnalysisOption[];
  message: string;
}

export interface VoiceMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  language: VoiceLanguage;
  toolsUsed?: VoiceToolTrace[];
  suggestedActions?: Array<{ label: string; command: string }>;
  analysis?: ProductAnalysisResult;
  cartMutated?: boolean;
  navigateTo?: AppRoute;
  confidence?: number;
  requiresConfirmation?: boolean;
  backendConfirmed?: boolean;
  isLive?: boolean;
}

export interface VisionMatchedProduct {
  product: Product;
  matchScore: number;
  matchConfidence: 'high' | 'medium' | 'low';
  requiresConfirmation: boolean;
  validationStatus: ProductValidationResult['code'];
  matchedBy: string[];
}

export interface VisionDetectedItem {
  label: string;
  brand?: string;
  packSize?: string;
  categoryGuess?: string;
  ocrText?: string;
  barcode?: string;
  confidence: number;
  matches: VisionMatchedProduct[];
  similarAlternatives: Product[];
}

export interface VisionIdentifyResponse {
  ok: boolean;
  imageQuality: 'good' | 'fair' | 'poor';
  qualityFeedback?: string;
  extractedText: string[];
  detectedBarcodes: string[];
  items: VisionDetectedItem[];
  latencyMs: number;
  fallbackSearchSuggestion?: string;
  error?: string;
}

export interface ModelBenchmarkRow {
  model: string;
  precisionAt10: number;
  recallAt10: number;
  ndcgAt10: number;
  mapAt10: number;
  hitRateAt10: number;
  catalogueCoverage: number;
  diversityScore: number;
  avgLatencyMs: number;
  isActive: boolean;
}

export interface AdminAnalyticsPayload {
  isSimulatedBenchmark: boolean;
  dataSourceNotice: string;
  kpis: {
    totalCustomers: number;
    totalProducts: number;
    totalOrders: number;
    recClicks: number;
    recConversionRate: number;
    avgBasketValue: number;
    voiceCommandsCount: number;
  };
  latency: {
    p50Ms: number;
    p95Ms: number;
    p99Ms: number;
    sampleCount: number;
  };
  catalogueHealth: {
    activeCount: number;
    outOfStockCount: number;
    quarantinedCount: number;
    retailersCount: number;
    sampleDataLabeled: boolean;
  };
  voiceMetrics: {
    totalCommands: number;
    transcriptionsAttempted: number;
    transcriptionFailures: number;
    cartMutations: number;
    avgLatencyMs: number;
    promptInjectionsBlocked: number;
  };
  visionMetrics: {
    totalScans: number;
    successfulMatches: number;
    unrecognizedScans: number;
    rejectedUploads: number;
    avgLatencyMs: number;
  };
  shoppingMetrics: {
    cartAddAttempts: number;
    cartAddSuccesses: number;
    cartAddRejections: number;
    recommendationsDismissed: number;
    ordersCompleted: number;
  };
  infraMetrics: {
    uptimeSeconds: number;
    memoryRssMb: number;
    heapUsedMb: number;
    apiErrors: number;
    rateLimitedRequests: number;
    externalApiFailures: number;
    geminiCircuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  };
  clicksOverTime: Array<{ day: string; clicks: number; conversions: number; voiceCommands: number }>;
  moduleConversions: Array<{ module: string; rate: number; share: number }>;
  categoryPopularity: Array<{ category: string; purchases: number; revenue: number }>;
  topPurchasedProducts: Array<{ productId: string; name: string; category: string; units: number }>;
  topRecommendedProducts: Array<{ productId: string; name: string; ctr: number; conversions: number }>;
  modelBenchmarks: ModelBenchmarkRow[];
  recentInteractions: InteractionRecord[];
  recommendationOps?: {
    totalRecRequests: number;
    activeModelVersion: ModelVersionRecord;
    modelVersions: ModelVersionRecord[];
    cacheHitRate: number;
    cacheHits: number;
    cacheMisses: number;
    trainingLogs: TrainingJobRecord[];
    errorLogs: Array<{ id: string; timestamp: string; source: string; message: string }>;
    feedbackBreakdown: Record<FeedbackType, number>;
    coldStartStats: ColdStartMetricsSnapshot;
    segmentEvaluations: SegmentEvaluationRow[];
  };
}

export interface CategoryPreferenceScore {
  category: GroceryCategory;
  score: number;
  orderFrequency: number;
  quantityShare: number;
  recencyScore: number;
  ordersContainingCategory: number;
  totalQuantity: number;
  totalSpend: number;
  repeatRate: number;
  varietyCount: number;
}

export interface CustomerBehaviourProfile {
  userId: string;
  totalOrders: number;
  totalProductsPurchased: number;
  avgOrderValue: number;
  avgDaysBetweenPurchases: number;
  daysSinceLastOrder: number | null;
  frequentProducts: Array<{
    productId: string;
    name: string;
    orderCount: number;
    totalQuantity: number;
  }>;
  categoryPreferences: CategoryPreferenceScore[];
  preferredBrands: Array<{ brand: string; count: number }>;
  typicalPackSizes: Array<{ packSize: string; count: number }>;
  priceStats: { min: number; avg: number; median: number; max: number };
  interactionSummary: {
    views: number;
    clicks: number;
    cartAdds: number;
    cartRemovals: number;
    searches: number;
    feedbackCount: number;
  };
  coldStartStage: ColdStartStage;
  coldStartStageLabel: string;
  personalizationConfidence: number;
  updatedAt: string;
}

export interface RecommendationFeedbackRecord {
  id: string;
  userId: string;
  productId: string;
  productName: string;
  category: GroceryCategory;
  feedbackType: FeedbackType;
  timestamp: string;
  reversed?: boolean;
}

export interface RefreshSessionState {
  sessionId: string;
  userId: string;
  refreshCount: number;
  categoryOrder: GroceryCategory[];
  shownProductIds: string[];
  exposureCounts: Record<string, number>;
  splitConfig: { strong: number; related: number; discovery: number };
  lastRefreshedAt: string;
}

export interface BuyAgainSuggestion {
  product: Product;
  purchaseCount: number;
  avgDaysBetweenOrders: number;
  daysSinceLastPurchase: number;
  typicalQuantity: number;
  regularityScore: number;
  isDueSoon: boolean;
  score: number;
  gentleMessage: string;
  reasons: RecommendationReason[];
}

export interface NewProductDiscoveryItem {
  product: Product;
  similarityScore: number;
  exposureCount: number;
  matchReason: string;
  explanationPayload: ExplainableRecommendationPayload;
}

export interface AdvancedBasketSuggestion {
  product: Product;
  suggestionType: 'complementary' | 'substitution' | 'replenishment' | 'quantity_hint';
  confidence: number;
  lift: number;
  reason: string;
  suggestedQuantity?: number;
  explanationPayload: ExplainableRecommendationPayload;
}

export interface GroupMember {
  userId: string;
  displayName: string;
  email?: string;
  role: 'owner' | 'member';
  weight: number;
  consentSharedPreferences: boolean;
  joinedAt: string;
}

export interface FriendGroup {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  weightMode: 'equal' | 'custom';
  budgetInr: number | null;
  members: GroupMember[];
  sharedCart: CartItem[];
  createdAt: string;
  updatedAt: string;
}

export interface GroupCategoryScore {
  category: GroceryCategory;
  score: number;
  contributingMembersCount: number;
}

export interface GroupBasketCompletionItem {
  product: Product;
  score: number;
  reason: string;
}

export interface GroupRecommendationResult {
  groupId: string;
  groupName: string;
  weightMode: 'equal' | 'custom';
  includedMemberCount: number;
  excludedForPrivacyCount: number;
  budgetInr: number | null;
  sharedCartSubtotal: number;
  remainingBudgetInr: number | null;
  categoryScores: GroupCategoryScore[];
  recommendations: RecommendationItem[];
  basketCompletion: GroupBasketCompletionItem[];
  privacyNotice: string;
}

export interface ModelVersionRecord {
  versionId: string;
  createdAt: string;
  datasetSource: string;
  status: 'active' | 'archived' | 'rolled_back';
  algorithm: string;
  metrics: {
    precisionAt10: number;
    recallAt10: number;
    ndcgAt10: number;
    catalogCoverage: number;
  };
}

export interface TrainingJobRecord {
  jobId: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  status: 'completed' | 'failed' | 'rolled_back';
  triggeredBy: string;
  promotedVersionId?: string;
  basketsTrained: number;
  metrics?: ModelVersionRecord['metrics'];
  error?: string;
}

export interface SegmentEvaluationRow {
  segment: string;
  sampleSize: number;
  precisionAt10: number;
  recallAt10: number;
  ndcgAt10: number;
  coveragePct: number;
  diversityScore: number;
  avgLatencyMs: number;
  notes: string;
}

export interface ColdStartMetricsSnapshot {
  newUsersCount: number;
  earlyStageUsersCount: number;
  establishedUsersCount: number;
  newProductsActiveCount: number;
  newProductExposuresTotal: number;
}

