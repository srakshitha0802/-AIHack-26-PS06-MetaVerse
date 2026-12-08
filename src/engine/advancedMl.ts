import { NlpQueryAnalysis, Product } from '../types';
import { HISTORICAL_BASKETS, PRODUCTS } from '../data/products';

// ============================================================================
// 1. DEEP LEARNING: NEURAL COLLABORATIVE FILTERING (GMF + 2-LAYER MLP)
//    Trained with deterministic SGD + L2 regularization & supports online
//    incremental updates whenever a customer completes a new order.
// ============================================================================

const LATENT_DIM = 12;
const HIDDEN_DIM = 16;

function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function sigmoid(x: number): number {
  const clamped = Math.max(-12, Math.min(12, x));
  return 1 / (1 + Math.exp(-clamped));
}

function relu(x: number): number {
  return x > 0 ? x : 0;
}

class NeuralCollaborativeFilter {
  private rng = mulberry32(20260401);
  private userEmbeddings = new Map<string, Float64Array>();
  private itemEmbeddings = new Map<string, Float64Array>();
  private itemBias = new Map<string, number>();
  private userBias = new Map<string, number>();
  // MLP Layer 1: input [u_emb (12), i_emb (12), u*i (12)] = 36 -> 16
  private mlpW1: Float64Array;
  private mlpB1: Float64Array;
  // MLP Layer 2: 16 -> 1
  private mlpW2: Float64Array;
  private mlpB2 = 0;
  private trainedSteps = 0;
  private trainedBaskets = 0;

  constructor() {
    const inputDim = LATENT_DIM * 3;
    this.mlpW1 = new Float64Array(HIDDEN_DIM * inputDim);
    this.mlpB1 = new Float64Array(HIDDEN_DIM);
    this.mlpW2 = new Float64Array(HIDDEN_DIM);

    // Xavier/He initialization
    const scale1 = Math.sqrt(2 / inputDim);
    for (let i = 0; i < this.mlpW1.length; i++) {
      this.mlpW1[i] = (this.rng() * 2 - 1) * scale1;
    }
    const scale2 = Math.sqrt(2 / HIDDEN_DIM);
    for (let i = 0; i < this.mlpW2.length; i++) {
      this.mlpW2[i] = (this.rng() * 2 - 1) * scale2;
    }

    for (const p of PRODUCTS) {
      this.ensureItemEmbedding(p.id);
    }

    this.fitOffline(HISTORICAL_BASKETS, 10);
  }

  private createRandomVec(): Float64Array {
    const v = new Float64Array(LATENT_DIM);
    for (let k = 0; k < LATENT_DIM; k++) {
      v[k] = (this.rng() * 2 - 1) * 0.22;
    }
    return v;
  }

  private ensureUserEmbedding(userId: string): Float64Array {
    let vec = this.userEmbeddings.get(userId);
    if (!vec) {
      vec = this.createRandomVec();
      this.userEmbeddings.set(userId, vec);
      this.userBias.set(userId, 0);
    }
    return vec;
  }

  private ensureItemEmbedding(productId: string): Float64Array {
    let vec = this.itemEmbeddings.get(productId);
    if (!vec) {
      vec = this.createRandomVec();
      this.itemEmbeddings.set(productId, vec);
      this.itemBias.set(productId, 0);
    }
    return vec;
  }

  private forward(uVec: Float64Array, iVec: Float64Array, uBias: number, iBias: number) {
    const inputDim = LATENT_DIM * 3;
    const x = new Float64Array(inputDim);
    let gmfDot = 0;
    for (let k = 0; k < LATENT_DIM; k++) {
      const prod = uVec[k] * iVec[k];
      gmfDot += prod;
      x[k] = uVec[k];
      x[LATENT_DIM + k] = iVec[k];
      x[LATENT_DIM * 2 + k] = prod;
    }

    const hidden = new Float64Array(HIDDEN_DIM);
    let mlpOut = this.mlpB2;
    for (let h = 0; h < HIDDEN_DIM; h++) {
      let sum = this.mlpB1[h];
      const offset = h * inputDim;
      for (let j = 0; j < inputDim; j++) {
        sum += this.mlpW1[offset + j] * x[j];
      }
      const act = relu(sum);
      hidden[h] = act;
      mlpOut += this.mlpW2[h] * act;
    }

    const logit = gmfDot + 0.35 * mlpOut + uBias + iBias;
    const prob = sigmoid(logit);
    return { prob, hidden, x };
  }

  private sgdStep(userId: string, productId: string, label: number, lr: number, reg: number) {
    const uVec = this.ensureUserEmbedding(userId);
    const iVec = this.ensureItemEmbedding(productId);
    const uB = this.userBias.get(userId) || 0;
    const iB = this.itemBias.get(productId) || 0;

    const { prob, hidden, x } = this.forward(uVec, iVec, uB, iB);
    const err = prob - label; // d(BCE)/d(logit)

    // Update biases
    this.userBias.set(userId, uB - lr * (err + reg * uB));
    this.itemBias.set(productId, iB - lr * (err + reg * iB));

    // Backprop through MLP output & hidden layer
    const inputDim = LATENT_DIM * 3;
    const dMlpOut = err * 0.35;
    this.mlpB2 -= lr * dMlpOut;

    const dX = new Float64Array(inputDim);
    for (let h = 0; h < HIDDEN_DIM; h++) {
      const w2 = this.mlpW2[h];
      this.mlpW2[h] -= lr * (dMlpOut * hidden[h] + reg * w2);
      if (hidden[h] > 0) {
        const dH = dMlpOut * w2;
        this.mlpB1[h] -= lr * dH;
        const offset = h * inputDim;
        for (let j = 0; j < inputDim; j++) {
          const w1 = this.mlpW1[offset + j];
          dX[j] += dH * w1;
          this.mlpW1[offset + j] -= lr * (dH * x[j] + reg * w1);
        }
      }
    }

    // Update latent embeddings (GMF + MLP gradient)
    for (let k = 0; k < LATENT_DIM; k++) {
      const uVal = uVec[k];
      const iVal = iVec[k];
      const dU = err * iVal + dX[k] + dX[LATENT_DIM * 2 + k] * iVal;
      const dI = err * uVal + dX[LATENT_DIM + k] + dX[LATENT_DIM * 2 + k] * uVal;
      uVec[k] = Math.max(-2.5, Math.min(2.5, uVal - lr * (dU + reg * uVal)));
      iVec[k] = Math.max(-2.5, Math.min(2.5, iVal - lr * (dI + reg * iVal)));
    }

    this.trainedSteps += 1;
  }

  private fitOffline(baskets: Array<{ userId: string; items: string[] }>, epochs: number) {
    const activeIds = PRODUCTS.filter((p) => p.status === 'active').map((p) => p.id);
    if (activeIds.length === 0) return;

    const userPurchasedSet = new Map<string, Set<string>>();
    for (const b of baskets) {
      if (!userPurchasedSet.has(b.userId)) userPurchasedSet.set(b.userId, new Set());
      for (const id of b.items) userPurchasedSet.get(b.userId)!.add(id);
    }

    const lrBase = 0.045;
    const reg = 0.008;

    for (let epoch = 0; epoch < epochs; epoch++) {
      const lr = lrBase / (1 + epoch * 0.12);
      for (const b of baskets) {
        const owned = userPurchasedSet.get(b.userId)!;
        for (const posId of b.items) {
          this.sgdStep(b.userId, posId, 1, lr, reg);
          // 2 negative samples per positive interaction
          for (let neg = 0; neg < 2; neg++) {
            const negId = activeIds[Math.floor(this.rng() * activeIds.length)];
            if (!owned.has(negId)) {
              this.sgdStep(b.userId, negId, 0, lr, reg);
            }
          }
        }
      }
    }
    this.trainedBaskets = baskets.length;
  }

  /**
   * Online incremental neural update when a customer completes an order or adds items.
   */
  public ingestOrderOnline(userId: string, productIds: string[]) {
    if (!userId || productIds.length === 0) return;
    const unique = Array.from(new Set(productIds));
    const owned = new Set(unique);
    const activeIds = PRODUCTS.filter((p) => p.status === 'active').map((p) => p.id);

    for (let pass = 0; pass < 8; pass++) {
      for (const pid of unique) {
        this.sgdStep(userId, pid, 1, 0.085, 0.004);
        if (pass % 2 === 1) {
          const negId = activeIds[(pass * 37 + pid.length * 13) % activeIds.length];
          if (negId && !owned.has(negId)) {
            this.sgdStep(userId, negId, 0, 0.02, 0.004);
          }
        }
      }
    }
    this.trainedBaskets += 1;
  }

  public predict(userId: string, productId: string): number {
    const uVec = this.userEmbeddings.get(userId);
    const iVec = this.itemEmbeddings.get(productId);
    if (!uVec || !iVec) return 0.5;
    const uB = this.userBias.get(userId) || 0;
    const iB = this.itemBias.get(productId) || 0;
    return Number(this.forward(uVec, iVec, uB, iB).prob.toFixed(4));
  }

  public hasUser(userId: string): boolean {
    return this.userEmbeddings.has(userId);
  }

  public getDiagnostics() {
    return {
      architecture: 'Neural Collaborative Filtering (GMF + 2-Layer ReLU MLP)',
      latentDim: LATENT_DIM,
      hiddenDim: HIDDEN_DIM,
      usersEmbedded: this.userEmbeddings.size,
      itemsEmbedded: this.itemEmbeddings.size,
      trainedBaskets: this.trainedBaskets,
      sgdUpdates: this.trainedSteps,
    };
  }
}

export const neuralCfModel = new NeuralCollaborativeFilter();

// ============================================================================
// 2. CONTEXTUAL MULTI-ARMED BANDIT (UCB1 EXPLORATION-EXPLOITATION RERANKER)
// ============================================================================

interface BanditArm {
  impressions: number;
  rewards: number;
}

const banditArms = new Map<string, BanditArm>();
let totalBanditPulls = 240;

for (const prod of PRODUCTS) {
  const basePulls = Math.max(2, Math.round(prod.reviewCount / 180));
  const baseReward = basePulls * Math.min(0.92, Math.max(0.2, prod.popularityScore / 120));
  banditArms.set(prod.id, { impressions: basePulls, rewards: baseReward });
}

export function recordBanditFeedback(productId: string, reward: number) {
  const arm = banditArms.get(productId) || { impressions: 1, rewards: 0.4 };
  arm.impressions += 1;
  arm.rewards = Math.max(0, arm.rewards + Math.max(0, Math.min(1.5, reward)));
  banditArms.set(productId, arm);
  totalBanditPulls += 1;
}

/**
 * Returns a bounded UCB1 exploration-exploitation score in [0, 0.14]
 * so high-converting & under-explored items get balanced visibility.
 */
export function getBanditScore(productId: string): number {
  const arm = banditArms.get(productId) || { impressions: 1, rewards: 0.4 };
  const meanReward = arm.rewards / Math.max(1, arm.impressions);
  const exploration = Math.sqrt((1.2 * Math.log(Math.max(2, totalBanditPulls))) / Math.max(1, arm.impressions));
  return Number(Math.min(0.14, (meanReward * 0.65 + exploration * 0.35) * 0.12).toFixed(4));
}

// ============================================================================
// 3. MULTILINGUAL NLP PIPELINE (FUZZY TYPO CORRECTION + INTENT + ENTITIES)
// ============================================================================

const REGIONAL_LEXICON: Record<string, string> = {
  tamatar: 'tomato',
  tamataralu: 'tomato',
  tomatoes: 'tomato',
  tomatos: 'tomato',
  tamatr: 'tomato',
  pyaaz: 'onion',
  pyaz: 'onion',
  ullipayalu: 'onion',
  vengayam: 'onion',
  eerulli: 'onion',
  aloo: 'potato',
  alu: 'potato',
  bangaladumpa: 'potato',
  doodh: 'milk',
  dudh: 'milk',
  paalu: 'milk',
  palu: 'milk',
  haalu: 'milk',
  dahi: 'curd',
  perugu: 'curd',
  thayir: 'curd',
  mosaru: 'curd',
  paneer: 'paneer',
  panir: 'paneer',
  chawal: 'rice',
  biyyam: 'rice',
  arisi: 'rice',
  akki: 'rice',
  atta: 'wheat flour',
  aata: 'wheat flour',
  chai: 'tea',
  kaapi: 'coffee',
  dhaniya: 'coriander',
  kothimeera: 'coriander',
  palak: 'spinach',
  mirchi: 'chilli',
  adrak: 'ginger',
  lahsun: 'garlic',
  nimbu: 'lemon',
  kela: 'banana',
  seb: 'apple',
  anda: 'eggs',
  guddu: 'eggs',
  muttai: 'eggs',
  tel: 'oil',
  nune: 'oil',
  ghee: 'ghee',
  neyyi: 'ghee',
  makkhan: 'butter',
  cheeni: 'sugar',
  namak: 'salt',
  dal: 'dal',
  pappu: 'dal',
};

const CULINARY_EXPANSIONS: Array<{ pattern: RegExp; context: string; keywords: string[] }> = [
  {
    pattern: /\b(tomato\s*curry|curry|gravy|sabzi|sabji|masala)\b/i,
    context: 'Indian Curry & Sabzi',
    keywords: ['tomato', 'onion', 'garlic', 'ginger', 'coriander', 'turmeric', 'chilli', 'oil', 'paneer'],
  },
  {
    pattern: /\b(biryani|pulao|fried\s*rice)\b/i,
    context: 'Biryani & Pulao',
    keywords: ['basmati rice', 'onion', 'tomato', 'curd', 'ghee', 'coriander', 'ginger', 'garlic', 'garam masala'],
  },
  {
    pattern: /\b(pasta|italian|spaghetti|macaroni)\b/i,
    context: 'Italian Pasta Meal',
    keywords: ['pasta', 'tomato', 'olive oil', 'garlic', 'cheese', 'butter', 'basil'],
  },
  {
    pattern: /\b(breakfast|morning|nashta|tiffin|oats|pancake|omelette)\b/i,
    context: 'Quick Healthy Breakfast',
    keywords: ['milk', 'bread', 'eggs', 'butter', 'oats', 'banana', 'coffee', 'tea', 'yogurt', 'granola'],
  },
  {
    pattern: /\b(high\s*protein|protein|gym|workout|fitness|muscle|keto)\b/i,
    context: 'High-Protein Fitness',
    keywords: ['eggs', 'paneer', 'greek yogurt', 'almonds', 'peanut butter', 'tofu', 'chicken', 'dal', 'oats'],
  },
  {
    pattern: /\b(salad|detox|weight\s*loss|healthy\s*greens|diet)\b/i,
    context: 'Fresh Salad & Detox',
    keywords: ['spinach', 'avocado', 'cucumber', 'cherry tomatoes', 'lemon', 'olive oil', 'green tea', 'berries'],
  },
  {
    pattern: /\b(chai|tea\s*time|evening\s*snack|snacks|party)\b/i,
    context: 'Chai & Evening Snacks',
    keywords: ['tea', 'milk', 'sugar', 'ginger', 'biscuits', 'chips', 'namkeen', 'coffee'],
  },
  {
    pattern: /\b(dal\s*tadka|dal\s*chawal|sambar|rasam)\b/i,
    context: 'Comfort Dal & Rice',
    keywords: ['toor dal', 'rice', 'tomato', 'onion', 'ghee', 'turmeric', 'salt', 'coriander', 'lemon'],
  },
];

// Build canonical grocery vocabulary from real catalogue for fuzzy Levenshtein correction
const CATALOGUE_VOCAB: string[] = Array.from(
  new Set(
    PRODUCTS.flatMap((p) =>
      `${p.name} ${p.shortName} ${p.brand} ${p.category} ${p.subcategory} ${p.tags.join(' ')} ${p.aliases.join(' ')}`
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3)
    )
  )
);

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) dp[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

const STOP_WORDS = new Set([
  'the', 'for', 'and', 'with', 'from', 'that', 'this', 'want', 'need', 'give', 'please',
  'some', 'about', 'what', 'much', 'price', 'cost', 'under', 'below', 'less', 'than',
  'rupees', 'inr', 'make', 'cook', 'recipe', 'ingredients', 'buy', 'order', 'add', 'cart',
  'previous', 'last', 'bought', 'together', 'frequently', 'best', 'good', 'fresh',
]);

function fuzzyCorrectToken(token: string): string {
  if (token.length < 4 || STOP_WORDS.has(token) || /^\d+$/.test(token)) return token;
  if (REGIONAL_LEXICON[token]) return REGIONAL_LEXICON[token];
  if (CATALOGUE_VOCAB.includes(token)) return token;

  let best = token;
  let bestDist = 2; // Max edit distance 1 for len <= 5, 2 for len >= 6
  const maxAllowed = token.length <= 5 ? 1 : 2;

  for (const vocab of CATALOGUE_VOCAB) {
    if (vocab[0] !== token[0]) continue;
    const d = levenshtein(token, vocab);
    if (d <= maxAllowed && d < bestDist) {
      bestDist = d;
      best = vocab;
      if (d === 1) break;
    }
  }
  return best;
}

export function analyzeNaturalLanguageQuery(rawQuery: string): NlpQueryAnalysis {
  const originalQuery = String(rawQuery || '').trim();
  const lower = originalQuery.toLowerCase();

  // 1. Entity extraction: quantity + unit
  let detectedQuantity: number | undefined;
  let detectedUnit: string | undefined;
  const qtyMatch = lower.match(/\b(\d+(?:\.\d+)?)\s*(kgs?|kilograms?|g|gms?|grams?|l|litres?|liters?|ml|packs?|dozens?|pcs?|pieces?)\b/i);
  if (qtyMatch) {
    detectedQuantity = Number(qtyMatch[1]);
    const rawU = qtyMatch[2].toLowerCase();
    if (/^(kg|kgs|kilogram|kilograms)$/.test(rawU)) detectedUnit = 'kg';
    else if (/^(g|gm|gms|gram|grams)$/.test(rawU)) detectedUnit = 'g';
    else if (/^(l|litre|litres|liter|liters)$/.test(rawU)) detectedUnit = 'L';
    else if (/^ml$/.test(rawU)) detectedUnit = 'ml';
    else if (/^packs?$/.test(rawU)) detectedUnit = 'pack';
    else if (/^dozens?$/.test(rawU)) detectedUnit = 'dozen';
    else if (/^(pc|pcs|piece|pieces)$/.test(rawU)) detectedUnit = 'pcs';
    else detectedUnit = rawU;
  }

  // 2. Entity extraction: budget ceiling ("under 150", "below ₹200", "within 100 rupees")
  let maxPriceInr: number | undefined;
  const priceMatch = lower.match(/\b(?:under|below|within|less\s*than|max|upto|up\s*to)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})\b/i);
  if (priceMatch) {
    maxPriceInr = Number(priceMatch[1]);
  }

  // 3. Dietary traits
  const dietaryTraits: string[] = [];
  if (/\borganic\b/i.test(lower)) dietaryTraits.push('organic');
  if (/\b(high\s*protein|protein)\b/i.test(lower)) dietaryTraits.push('high-protein');
  if (/\b(vegan|plant[\s-]*based|dairy[\s-]*free)\b/i.test(lower)) dietaryTraits.push('plant-based');
  if (/\b(sugar[\s-]*free|low\s*sugar|healthy|diet)\b/i.test(lower)) dietaryTraits.push('healthy');
  if (/\b(gluten[\s-]*free|millet|whole\s*wheat|multigrain)\b/i.test(lower)) dietaryTraits.push('whole-grain');

  // 4. Culinary / recipe RAG expansion
  let culinaryContext: string | undefined;
  const expandedKeywords: string[] = [];
  for (const exp of CULINARY_EXPANSIONS) {
    if (exp.pattern.test(lower)) {
      culinaryContext = culinaryContext || exp.context;
      expandedKeywords.push(...exp.keywords);
    }
  }

  // 5. Fuzzy typo correction + regional translation
  const rawTokens = lower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const correctedTokens: Array<{ raw: string; corrected: string }> = [];
  const normalizedTokens: string[] = [];

  for (const tok of rawTokens) {
    const fixed = fuzzyCorrectToken(tok);
    if (fixed !== tok) {
      correctedTokens.push({ raw: tok, corrected: fixed });
    }
    normalizedTokens.push(fixed);
  }

  const normalizedQuery = normalizedTokens.join(' ').trim();

  // 6. Intent classification
  let intent: NlpQueryAnalysis['intent'] = 'general_search';
  if (/\b(frequently\s*bought|bought\s*together|previous\s*order|last\s*order|reorder|repeat\s*order)\b/i.test(lower)) {
    intent = 'reorder_fbt';
  } else if (culinaryContext || /\b(recipe|ingredients\s*for|make|cook|meal\s*plan|dinner|lunch)\b/i.test(lower)) {
    intent = 'recipe_rag';
  } else if (dietaryTraits.length > 0 && !detectedQuantity) {
    intent = 'nutrition_search';
  } else if (maxPriceInr !== undefined) {
    intent = 'budget_search';
  } else if (detectedQuantity !== undefined || /\b(price|how\s*much|cost|rate|analyze)\b/i.test(lower)) {
    intent = 'analyze_product';
  }

  return {
    originalQuery,
    normalizedQuery,
    correctedTokens,
    intent,
    detectedQuantity,
    detectedUnit,
    maxPriceInr,
    dietaryTraits,
    culinaryContext,
    expandedKeywords: Array.from(new Set(expandedKeywords)),
  };
}

// ============================================================================
// 4. OKAPI BM25+ SPARSE RETRIEVAL INDEX (FOR HYBRID RAG FUSION)
// ============================================================================

interface Bm25Doc {
  product: Product;
  tf: Map<string, number>;
  length: number;
  richText: string;
}

function buildProductRichDocument(p: Product): string {
  const nutritionHint =
    p.category === 'Dairy & Eggs'
      ? 'high protein calcium fresh dairy breakfast'
      : p.category === 'Fruits & Vegetables'
      ? 'fresh produce vitamins fiber healthy salad curry cooking'
      : p.category === 'Staples & Pantry'
      ? 'indian cooking pantry everyday staple kitchen dal curry rice'
      : p.category === 'Instant & Breakfast'
      ? 'quick morning breakfast energy convenient'
      : p.category === 'Snacks'
      ? 'evening snack chai time crunchy tasty'
      : p.category === 'Beverages'
      ? 'refreshing drink hydration tea coffee'
      : p.category.toLowerCase();

  return [
    p.name,
    p.shortName,
    p.brand,
    p.category,
    p.subcategory,
    p.weight,
    p.isOrganic ? 'organic farm fresh natural chemical free' : 'fresh quality',
    p.tags.join(' '),
    p.aliases.join(' '),
    p.description,
    nutritionHint,
    `price ${p.price} rupees`,
  ].join(' ');
}

function tokenizeForBm25(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .map((w) => {
      if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
      if (w.endsWith('es') && w.length > 4) return w.slice(0, -2);
      if (w.endsWith('s') && w.length > 3 && !w.endsWith('ss')) return w.slice(0, -1);
      return w;
    });
}

const bm25Docs: Bm25Doc[] = [];
const bm25Df = new Map<string, number>();
let avgDocLen = 0;

for (const product of PRODUCTS) {
  const richText = buildProductRichDocument(product);
  const tokens = tokenizeForBm25(richText);
  const tf = new Map<string, number>();
  for (const t of tokens) {
    tf.set(t, (tf.get(t) || 0) + 1);
  }
  for (const term of tf.keys()) {
    bm25Df.set(term, (bm25Df.get(term) || 0) + 1);
  }
  bm25Docs.push({ product, tf, length: tokens.length, richText });
  avgDocLen += tokens.length;
}
avgDocLen = bm25Docs.length > 0 ? avgDocLen / bm25Docs.length : 20;

export function getProductRichDocumentText(productId: string): string {
  return bm25Docs.find((d) => d.product.id === productId)?.richText || '';
}

export function bm25SearchCatalogue(
  nlp: NlpQueryAnalysis,
  limit = 16
): Array<{ product: Product; score: number }> {
  const queryTerms = tokenizeForBm25(
    `${nlp.normalizedQuery} ${nlp.expandedKeywords.join(' ')} ${nlp.dietaryTraits.join(' ')}`
  );
  const uniqueTerms = Array.from(new Set(queryTerms.filter((t) => !STOP_WORDS.has(t))));
  const N = bm25Docs.length;
  const k1 = 1.5;
  const b = 0.75;

  const scored: Array<{ product: Product; score: number }> = [];

  for (const doc of bm25Docs) {
    const p = doc.product;
    if (p.status !== 'active' || p.stock <= 0) continue;
    if (nlp.maxPriceInr !== undefined && p.price > nlp.maxPriceInr) continue;

    let score = 0;
    for (const term of uniqueTerms) {
      const f = doc.tf.get(term) || 0;
      if (f === 0) continue;
      const df = bm25Df.get(term) || 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const tfNorm = (f * (k1 + 1)) / (f + k1 * (1 - b + (b * doc.length) / avgDocLen));
      score += idf * (tfNorm + 0.15);
    }

    if (nlp.dietaryTraits.includes('organic') && p.isOrganic) {
      score += 1.4;
    }

    if (score > 0) {
      scored.push({ product: p, score: Number(score.toFixed(4)) });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || b.product.popularityScore - a.product.popularityScore)
    .slice(0, limit);
}
