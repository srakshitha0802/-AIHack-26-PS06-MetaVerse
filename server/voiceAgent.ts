import { GoogleGenAI, Type, FunctionDeclaration, Content, ThinkingLevel } from '@google/genai';
import {
  AppRoute,
  CartSummary,
  ProductAnalysisResult,
  VoiceLanguage,
  VoiceToolTrace,
} from '../src/types';
import { PRODUCTS } from '../src/data/products';
import { calculateCartSummary } from '../src/engine/recommender';
import {
  addToCartTool,
  analyzeProductTool,
  clearCartTool,
  getAdvancedBasketForUser,
  getBasketRecsForUser,
  getBuyAgainForUser,
  getCustomerRegularBrands,
  getExplanationForUserProduct,
  getGroupRecommendationsForId,
  getIdempotentResponse,
  getOrInitSession,
  getPersonalizedRecsForUser,
  getSimilarProductsTool,
  listGroupsForUser,
  placeOrderTool,
  processShoppingListTool,
  recordInteraction,
  removeFromCartTool,
  saveRegularBrandPreference,
  searchCatalogue,
  setIdempotentResponse,
  undoLastCartActionTool,
  updateCartQuantityTool,
} from './store';
import { runtimeMetrics, sanitizeUserPrompt, withTimeoutAndRetry } from './resilience';
import { isTransientOverloadError, requireGeminiApiKey } from './geminiConfig';
import { runSemanticRagSearch } from './ragEngine';

const MODEL_NAME = 'gemini-4-hydrogen';
const FALLBACK_MODEL_NAME = 'gemini-3.1-flash-lite';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/wav',
  'audio/mp4',
  'audio/mpeg',
  'audio/flac',
]);
const MAX_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MB

let cachedApiKey: string | null = null;
let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

function resolveGeminiApiKey(): string {
  return requireGeminiApiKey('Gemini voice shopping agent');
}

function getAiClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!cachedAi || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedTtsAi = null;
  }
  return cachedAi;
}

function getTtsClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!cachedTtsAi || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedTtsAi;
}

/**
 * Normalizes chat history for Gemini multi-turn `contents`:
 * - Strips leading assistant/welcome messages so `contents[0]` is ALWAYS `role: 'user'`
 * - Merges/normalizes consecutive same-role turns so roles strictly alternate `user` / `model`
 * - Ensures the final turn is always the current `user` message
 */
export function buildGeminiConversationContents(
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
  currentUserMessage: string
): Content[] {
  const normalized: Array<{ role: 'user' | 'model'; text: string }> = [];
  const recent = (history || []).slice(-10);

  for (const h of recent) {
    const rawText = typeof h?.text === 'string' ? h.text.trim() : '';
    if (!rawText) continue;
    const cleanText = sanitizeUserPrompt(rawText, 400).sanitized;
    if (!cleanText) continue;

    const role: 'user' | 'model' = h.role === 'user' ? 'user' : 'model';

    // Gemini rejects multi-turn contents that start with a 'model' turn (e.g. UI welcome bubble)
    if (normalized.length === 0 && role === 'model') {
      continue;
    }

    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === role) {
      prev.text = `${prev.text}\n${cleanText}`;
    } else {
      normalized.push({ role, text: cleanText });
    }
  }

  // If history ended on an unanswered user turn, merge or drop before appending current message
  if (normalized.length > 0 && normalized[normalized.length - 1].role === 'user') {
    normalized.pop();
  }

  const contents: Content[] = normalized.map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.text }],
  }));

  contents.push({
    role: 'user',
    parts: [{ text: currentUserMessage }],
  });

  return contents;
}

export const VOICE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'analyze_product',
    description:
      'PRIMARY INTERACTIVE TOOL: Analyze a grocery item the customer asks for (e.g. "2 kgs of tomatoes", "1 kg onions", "2 litres milk", "fresh apples"). Computes exact pack count needed, per-unit price, total price in INR (₹), quality/freshness notes, rating, stock status, and comparable alternatives — WITHOUT adding to cart yet. Always call this FIRST when a customer asks for an item or asks its price, then tell them the analysis & total price and ask if they would like to add it to their cart.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Product name in English or regional language (e.g. "tomatoes", "onions", "milk", "tamatar", "టమాటా").',
        },
        requestedQuantity: {
          type: Type.NUMBER,
          description: 'Numeric quantity requested by the customer (e.g. 2 for "2 kgs of tomatoes", 500 for "500g carrots"). Defaults to 1.',
        },
        requestedUnit: {
          type: Type.STRING,
          description: 'Unit requested by the customer (e.g. "kg", "g", "L", "ml", "pack", "dozen", "pcs").',
        },
        brand: {
          type: Type.STRING,
          description: 'Optional brand name if customer specifically mentioned one.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'process_shopping_list',
    description:
      'Add multiple grocery items to the cart at once ONLY when the customer explicitly commands to add a multi-item list right away (e.g. "Add 2 litres milk, 1 kg onions, bread and 6 eggs directly to my cart"). For single-item requests like "I want 2 kgs of tomatoes", prefer analyze_product first!',
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          description: 'List of grocery items extracted from the customer request.',
          items: {
            type: Type.OBJECT,
            properties: {
              itemName: {
                type: Type.STRING,
                description: 'Product name in English or regional language.',
              },
              quantity: {
                type: Type.INTEGER,
                description: 'Positive integer pack/unit count (6 eggs = 1 pack; 12 eggs = 2 packs).',
              },
              brand: {
                type: Type.STRING,
                description: 'Optional brand name if customer explicitly specified one.',
              },
            },
            required: ['itemName'],
          },
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'semantic_rag_search',
    description:
      'HYBRID SEMANTIC RAG SEARCH (Gemini Embeddings + Okapi BM25+ + Fuzzy NLP): Use whenever the customer asks recipe/dish queries ("ingredients for tomato curry", "high protein breakfast"), budget/dietary queries ("healthy snacks under 150"), or natural descriptive shopping requests. Returns grounded in-stock catalogue matches with exact ₹ prices and match reasons.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Natural language query, recipe, meal idea, or nutrition request.',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Maximum results to return (default 6).',
        },
        maxPrice: {
          type: Type.NUMBER,
          description: 'Optional budget ceiling per item in INR (₹).',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'search_products',
    description:
      'Search the FreshCart grocery catalogue by name, brand, alias, barcode, category, or price range.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Product name, brand, keyword, or alias.' },
        category: { type: Type.STRING, description: 'Optional category filter.' },
        maxPrice: { type: Type.NUMBER, description: 'Optional maximum price in INR (₹).' },
        minPrice: { type: Type.NUMBER, description: 'Optional minimum price in INR (₹).' },
        inStockOnly: { type: Type.BOOLEAN, description: 'If true, only return in-stock items.' },
        ignoreRegularHabit: {
          type: Type.BOOLEAN,
          description: 'Set true when the user wants to compare or switch between all brands.',
        },
      },
    },
  },
  {
    name: 'get_customer_regular_brands',
    description: 'Retrieve saved regular brand preferences learned from purchase history.',
  },
  {
    name: 'save_regular_brand_preference',
    description: 'Save a product as the customer regular preferred brand for future quick voice ordering.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'Exact product ID to save as regular brand.' },
      },
      required: ['productId'],
    },
  },
  {
    name: 'get_product_details',
    description: 'Get full details, brand, stock count, pack size, and authoritative price for a productId.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'Exact product ID from catalogue.' },
      },
      required: ['productId'],
    },
  },
  {
    name: 'add_to_cart',
    description: 'Add a validated in-stock product by exact productId to the customer shopping cart.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'Exact product ID from the FreshCart catalogue.' },
        quantity: { type: Type.INTEGER, description: 'Positive integer quantity (1–50).' },
      },
      required: ['productId', 'quantity'],
    },
  },
  {
    name: 'remove_from_cart',
    description: 'Remove an item completely from the customer shopping cart by productId.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'Exact product ID currently in the cart.' },
      },
      required: ['productId'],
    },
  },
  {
    name: 'update_cart_quantity',
    description: 'Set exact quantity of a product in the cart. Setting quantity to 0 removes it.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'Exact product ID.' },
        quantity: { type: Type.INTEGER, description: 'New desired quantity (>= 0).' },
      },
      required: ['productId', 'quantity'],
    },
  },
  {
    name: 'undo_last_cart_action',
    description: 'Undo the most recent cart addition, removal, or quantity change when the user asks to undo or cancel their last action.',
  },
  {
    name: 'get_cart',
    description: 'Get current contents of the customer shopping cart with exact prices and totals.',
  },
  {
    name: 'calculate_cart_total',
    description: 'Calculate exact deterministic subtotal, discount, delivery fee, and final total in INR (₹).',
  },
  {
    name: 'get_personalized_recommendations',
    description: 'Get AI hybrid personalised product recommendations tailored to the active customer.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: 'Maximum recommendations to fetch (default 4).' },
      },
    },
  },
  {
    name: 'get_similar_products',
    description: 'Get similar products or cheaper alternatives to a given productId.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'Reference product ID.' },
        cheaperOnly: { type: Type.BOOLEAN, description: 'Set true for cheaper alternatives.' },
        limit: { type: Type.INTEGER, description: 'Number of results (default 3).' },
      },
      required: ['productId'],
    },
  },
  {
    name: 'get_basket_recommendations',
    description:
      'Get Frequently Bought Together pairings learned live from the customer previous orders plus FP-Growth association rules.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional list of product IDs. Omit to use current cart items and previous orders.',
        },
        limit: { type: Type.INTEGER, description: 'Maximum suggestions (default 4).' },
      },
    },
  },
  {
    name: 'get_order_history',
    description: 'Retrieve the customer recently purchased items and past orders.',
  },
  {
    name: 'get_popular_products',
    description: 'Get top popular products overall or within a specific category.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING, description: 'Optional category name.' },
        limit: { type: Type.INTEGER, description: 'Number of products (default 5).' },
      },
    },
  },
  {
    name: 'clear_cart',
    description: 'Clear all items from the shopping cart. Only pass confirmed=true AFTER explicit customer confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        confirmed: { type: Type.BOOLEAN, description: 'Must be true ONLY after explicit customer confirmation.' },
      },
      required: ['confirmed'],
    },
  },
  {
    name: 'place_order',
    description: 'Place the grocery order for the current cart. Only pass confirmed=true AFTER explicit customer confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        confirmed: { type: Type.BOOLEAN, description: 'Must be true ONLY after explicit customer confirmation.' },
      },
      required: ['confirmed'],
    },
  },
  {
    name: 'get_advanced_basket_completion',
    description:
      'Use when the customer asks "what else should I buy?", "complete my basket", or "any missing items?". Returns complementary FBT items, value substitutions, replenishments due soon, and quantity hints from live catalogue data.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: 'Maximum suggestions (default 5).' },
      },
    },
  },
  {
    name: 'get_buy_again_suggestions',
    description:
      'Get gentle replenishment / "Buy Again" suggestions based on the customer purchase intervals and typical order quantities.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.INTEGER, description: 'Maximum items (default 5).' },
      },
    },
  },
  {
    name: 'get_group_recommendations',
    description:
      'Get privacy-safe shared group recommendations for the customer Friends Collaboration group.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        groupId: { type: Type.STRING, description: 'Optional group ID. Defaults to the customer active group.' },
        limit: { type: Type.INTEGER, description: 'Maximum items (default 5).' },
      },
    },
  },
  {
    name: 'explain_recommendation',
    description:
      'Return traceable, data-backed reasons explaining why a specific product was recommended to the customer.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        productId: { type: Type.STRING, description: 'Exact product ID to explain.' },
      },
      required: ['productId'],
    },
  },
  {
    name: 'navigate_to_page',
    description: 'Navigate the customer UI to cart, catalogue, friends, profile, or home.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        route: {
          type: Type.STRING,
          description: 'One of: home, friends, catalogue, cart, profile',
        },
      },
      required: ['route'],
    },
  },
];

function getLanguageInstruction(language: VoiceLanguage): string {
  switch (language) {
    case 'hi-IN':
      return 'Respond naturally and warmly in conversational Hindi (Devanagari script) with exact ₹ prices. Also understand Hinglish commands seamlessly.';
    case 'te-IN':
      return 'Respond naturally and warmly in conversational Telugu (Telugu script, e.g., "మీ కార్ట్‌లో 2 లీటర్ల అమూల్ పాలు చేర్చాను") with exact ₹ prices. Also understand Telugu-English mixed ("Tenglish") commands like "2 litres paalu add cheyandi" or "ullipayalu 1 kg pettu".';
    case 'ta-IN':
      return 'Respond naturally and warmly in conversational Tamil (Tamil script) with exact ₹ prices. Also understand Tanglish mixed commands.';
    case 'kn-IN':
      return 'Respond naturally and warmly in conversational Kannada (Kannada script) with exact ₹ prices. Also understand Kanglish mixed commands.';
    default:
      return 'Respond in concise, warm, natural Indian English suitable for voice playback, using ₹ for all prices. Also seamlessly understand Telugu-English ("paalu", "ullipayalu", "add cheyandi") and Hindi-English ("doodh", "pyaaz") grocery terms.';
  }
}

/**
 * Checks whether a voice transcript looks garbled/too short/uncertain so we ask
 * for confirmation instead of guessing or silently mutating the cart.
 */
export function assessTranscriptConfidence(rawText: string): {
  confident: boolean;
  confidenceScore: number;
  clarificationPrompt?: string;
} {
  const cleaned = rawText.trim();
  if (cleaned.length < 2) {
    return {
      confident: false,
      confidenceScore: 0.2,
      clarificationPrompt: 'I did not catch that clearly. Could you please repeat which grocery item you would like?',
    };
  }
  const letters = cleaned.replace(/[^a-zA-Z0-9\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF]/g, '');
  if (letters.length < 2) {
    return {
      confident: false,
      confidenceScore: 0.25,
      clarificationPrompt: 'That sounded unclear. Please tell me the product name and quantity you want to add or search for.',
    };
  }
  return { confident: true, confidenceScore: 0.94 };
}

export interface VoiceAgentRequest {
  userId: string;
  message: string;
  language: VoiceLanguage;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  activeProductId?: string;
  idempotencyKey?: string;
}

export interface VoiceAgentResponse {
  reply: string;
  toolsUsed: VoiceToolTrace[];
  cartSummary: CartSummary;
  cartMutated: boolean;
  analysis?: ProductAnalysisResult;
  navigateTo?: AppRoute;
  suggestedActions: Array<{ label: string; command: string }>;
  orderPlacedId?: string;
  regularBrands: ReturnType<typeof getCustomerRegularBrands>;
  confidence: number;
  requiresConfirmation?: boolean;
  backendConfirmed: boolean;
  idempotentReplay?: boolean;
}

export function buildVoiceSystemInstruction(params: {
  userId: string;
  language: VoiceLanguage;
  activeProductId?: string;
  isLiveVoice?: boolean;
}): string {
  const session = getOrInitSession(params.userId);
  const currentCart = calculateCartSummary(session.cart, session.cartVersion);
  const regularBrands = getCustomerRegularBrands(params.userId);
  const activeProduct = params.activeProductId
    ? PRODUCTS.find((p) => p.id === params.activeProductId)
    : undefined;

  const habitsSummary =
    regularBrands.length > 0
      ? regularBrands
          .map((h) => `${h.family} → ${h.brand} (${h.productName}, ordered ${h.count}×)`)
          .join('; ')
      : 'None yet (ask brand preference for multi-brand staples like milk, bread, curd, tea, coffee).';

  return `You are FreshCart Voice AI, a warm, super-responsive, interactive grocery shopping voice assistant (just like Gemini Live).

ACTIVE CUSTOMER CONTEXT:
- Customer: ${session.name} (ID: ${session.userId}, Delivery: ${session.location})
- Current Cart: ${currentCart.itemCount} item(s), Total ₹${currentCart.total}
- Learned Regular Brand Habits: ${habitsSummary}
${activeProduct ? `- Currently viewing product: ${activeProduct.name} (id: ${activeProduct.id}, price: ₹${activeProduct.price})` : ''}

CORE INTERACTIVE SHOPPING FLOW (FOLLOW THIS STRICTLY!):
1. ANALYZE FIRST, QUOTE EXACT PRICE, THEN ASK TO ADD:
   - Whenever the customer asks for an item or asks about a product (for example: "I want 2 kgs of tomatoes", "2 kg tomatoes", "can I get 1 kg onions?", "how much is 2 litres of milk?", "tell me about apples"), ALWAYS call \`analyze_product\` FIRST (passing query, requestedQuantity, and requestedUnit).
   - Give a crisp, helpful spoken analysis using the exact data returned:
     * Variety/brand and freshness or quality note (e.g., firm, ripe farm-fresh tomatoes)
     * Per-unit price (e.g., ₹45 per kg) AND exact calculated total for their requested weight (e.g., ₹90 for 2 kg)
     * Stock availability and briefly mention if there is another popular option (e.g., organic Heirloom Cherry Tomatoes at ₹110 for 300g)
     * End by warmly asking: "Would you like me to add that to your cart?"
   - Do NOT silently add the item before telling the price and getting their go-ahead, UNLESS the customer explicitly confirms ("yes", "add it", "sure, add them", "put it in my cart") or explicitly says "directly add [items] to my cart".
2. DIRECT CART ADDITION ON CONFIRMATION:
   - As soon as the customer says "yes", "add it", "add 2 kg", "go ahead", "put it in cart", or picks one of the analyzed options, IMMEDIATELY call \`add_to_cart\` with the exact \`productId\` and \`packsNeeded\` quantity from the analysis!
   - Confirm clearly what was added, its price, and the updated cart total in ₹.
3. SEMANTIC RAG FOR RECIPES, MEALS & NUTRITION:
   - Whenever the customer asks for meal/recipe ingredients (e.g. "ingredients for tomato curry", "high protein breakfast under 150", "healthy organic snacks"), call \`semantic_rag_search\` to retrieve grounded in-stock items with exact ₹ prices, summarize the top matches, and offer to add them to their cart.
4. FREQUENTLY BOUGHT TOGETHER, BASKET COMPLETION, BUY AGAIN & EXPLANATIONS:
   - When the customer asks "what else should I buy?", "complete my basket", or "frequently bought together", call \`get_advanced_basket_completion\` or \`get_basket_recommendations\` to suggest real complementary items, substitutions, or replenishments with exact ₹ prices, and ALWAYS ask for confirmation before adding suggested items to the cart.
   - When the customer asks "what do I usually buy again?" or "buy again suggestions", call \`get_buy_again_suggestions\`.
   - When the customer asks about group shopping or friends recommendations, call \`get_group_recommendations\`.
   - When the customer asks "why did you recommend this?", call \`explain_recommendation\` and share only the real returned reasons.
5. MULTI-ITEM SHOPPING LISTS:
   - Only when the customer explicitly gives a multi-item add list (e.g. "Add 2 litres milk, 1 kg onions, bread and 6 eggs"), call \`process_shopping_list\`. If any item has \`needsBrandChoice: true\`, list the exact returned brands with ₹ prices and ask which brand they prefer.
6. CORRECTIONS, QUANTITY UPDATES & UNDO:
   - If the customer says "make it 3 kg", "remove tomatoes", or "undo", call \`update_cart_quantity\`, \`remove_from_cart\`, or \`undo_last_cart_action\` right away and confirm.
7. STRICT BACKEND TRUTH:
   - NEVER invent products, brands, prices, weights, or product IDs. Always rely 100% on tool results.
   - NEVER claim an item was added unless the tool returned \`ok: true\`.
   - ALWAYS require explicit confirmation before \`clear_cart(confirmed: true)\` or \`place_order(confirmed: true)\`.
8. NATURAL CONVERSATIONAL VOICE STYLE:
   - ${params.isLiveVoice ? 'Speak naturally, warmly, and concisely like a real-time Gemini voice conversation — 2 to 3 crisp spoken sentences without markdown bullets or asterisks. Say "rupees" naturally when speaking prices.' : 'Keep replies concise (2–3 crisp conversational sentences) with exact ₹ prices and no cluttered markdown.'}
   - ${getLanguageInstruction(params.language)}`;
}

export interface VoiceToolExecutionContext {
  userId: string;
  activeProductId?: string;
  idempotencyKey?: string;
  toolsUsed: VoiceToolTrace[];
  suggestedActions: Array<{ label: string; command: string }>;
  onCartMutated?: (info: {
    actionLabel: string;
    cartSummary: CartSummary;
    orderPlacedId?: string;
  }) => void;
  onAnalysis?: (analysis: ProductAnalysisResult) => void;
  onNavigate?: (route: AppRoute) => void;
  onRequiresConfirmation?: () => void;
}

export async function executeVoiceToolCall(
  ctx: VoiceToolExecutionContext,
  name: string,
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  switch (name) {
    case 'semantic_rag_search': {
      const query = String(args.query || '').trim();
      const lim = Math.min(10, Math.max(1, Number(args.limit) || 6));
      const maxPrice =
        typeof args.maxPrice === 'number' && Number.isFinite(args.maxPrice)
          ? args.maxPrice
          : undefined;
      const rag = await runSemanticRagSearch({ query, limit: lim, maxPrice });
      for (const hit of rag.results.slice(0, 3)) {
        if (hit.product.stock > 0) {
          ctx.suggestedActions.push({
            label: `Add ${hit.product.shortName} · ₹${hit.product.price}`,
            command: `Add 1 ${hit.product.shortName} (${hit.product.id}) to my cart`,
          });
        }
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: rag.results.length > 0,
        summary: `RAG (${rag.retrievalMode === 'hybrid_gemini_embedding_bm25' ? 'Gemini Vector + BM25' : 'BM25 + NLP'}): ${rag.results.length} match(es)`,
      });
      return {
        ok: true,
        retrievalMode: rag.retrievalMode,
        embeddingModel: rag.embeddingModel,
        nlp: rag.nlp,
        results: rag.results.map((r) => ({
          productId: r.product.id,
          name: r.product.name,
          shortName: r.product.shortName,
          brand: r.product.brand,
          weight: r.product.weight,
          price: r.product.price,
          stock: r.product.stock,
          matchReason: r.matchReason,
          semanticScore: r.semanticScore,
        })),
      };
    }

    case 'analyze_product': {
      const query = String(args.query || '');
      const requestedQuantity =
        typeof args.requestedQuantity === 'number' && args.requestedQuantity > 0
          ? args.requestedQuantity
          : undefined;
      const requestedUnit =
        typeof args.requestedUnit === 'string' && args.requestedUnit.trim()
          ? args.requestedUnit.trim()
          : undefined;
      const brand =
        typeof args.brand === 'string' && args.brand.trim() ? args.brand.trim() : undefined;

      const analysis = analyzeProductTool(ctx.userId, {
        query,
        requestedQuantity,
        requestedUnit,
        brand,
      });

      if (analysis.found && analysis.primary) {
        ctx.onAnalysis?.(analysis);
        const p = analysis.primary;
        if (p.inStock) {
          ctx.suggestedActions.push({
            label: `Add ${p.effectiveQuantityLabel} · ₹${p.totalPrice}`,
            command: `Yes, add ${p.packsNeeded} of ${p.shortName} (${p.productId}) to my cart`,
          });
        }
        for (const alt of analysis.alternatives.slice(0, 2)) {
          if (alt.inStock) {
            ctx.suggestedActions.push({
              label: `Add ${alt.shortName} · ₹${alt.unitPrice}`,
              command: `Add 1 ${alt.shortName} (${alt.productId}) to my cart`,
            });
          }
        }
        if (analysis.needsBrandChoice) {
          ctx.onRequiresConfirmation?.();
        }
      }

      ctx.toolsUsed.push({
        name,
        args,
        ok: analysis.found,
        summary:
          analysis.found && analysis.primary
            ? `${analysis.primary.shortName}: ${analysis.primary.effectiveQuantityLabel} = ₹${analysis.primary.totalPrice}`
            : `No match for "${query}"`,
      });

      return {
        ok: analysis.found,
        requestedSummary: analysis.requestedSummary,
        needsBrandChoice: analysis.needsBrandChoice,
        primary: analysis.primary || null,
        alternatives: analysis.alternatives,
        message: analysis.message,
      };
    }

    case 'process_shopping_list': {
      const rawItems = Array.isArray(args.items) ? args.items : [];
      const parsed = rawItems.map((it: Record<string, unknown>) => ({
        itemName: String(it?.itemName || ''),
        quantity: typeof it?.quantity === 'number' ? it.quantity : 1,
        brand: typeof it?.brand === 'string' ? it.brand : undefined,
      }));
      const res = processShoppingListTool(ctx.userId, parsed);
      if (res.addedItems.length > 0) {
        runtimeMetrics.voiceCartMutations += 1;
        ctx.onCartMutated?.({
          actionLabel: `Added ${res.addedItems.length} item(s) to cart`,
          cartSummary: res.cartSummary,
        });
      }
      if (res.needsBrandChoice.length > 0) {
        ctx.onRequiresConfirmation?.();
      }

      for (const need of res.needsBrandChoice) {
        for (const opt of need.options.slice(0, 4)) {
          ctx.suggestedActions.push({
            label: `${opt.brand} · ₹${opt.price}`,
            command: `Add ${need.quantity} ${opt.shortName}`,
          });
        }
      }

      const summaryParts: string[] = [];
      if (res.addedItems.length > 0) {
        const regularCount = res.addedItems.filter((a) => a.usedRegularBrand).length;
        summaryParts.push(
          `Validated & added ${res.addedItems.length} item(s)${regularCount > 0 ? ` (${regularCount} regular brand)` : ''}`
        );
      }
      if (res.needsBrandChoice.length > 0) {
        summaryParts.push(`Ask brand for ${res.needsBrandChoice.map((n) => n.family).join(', ')}`);
      }
      if (res.unavailableItems.length > 0) {
        summaryParts.push(`${res.unavailableItems.length} unavailable`);
      }

      ctx.toolsUsed.push({
        name,
        args,
        ok: res.addedItems.length > 0 || res.needsBrandChoice.length > 0,
        summary: summaryParts.join(' · ') || 'Processed shopping list',
      });

      return {
        ok: true,
        addedItems: res.addedItems,
        needsBrandChoice: res.needsBrandChoice,
        unavailableItems: res.unavailableItems,
        cartTotal: res.cartSummary.total,
        itemCount: res.cartSummary.itemCount,
      };
    }

    case 'search_products': {
      const res = searchCatalogue({
        query: typeof args.query === 'string' ? args.query : undefined,
        category: typeof args.category === 'string' ? args.category : undefined,
        maxPrice: typeof args.maxPrice === 'number' ? args.maxPrice : undefined,
        minPrice: typeof args.minPrice === 'number' ? args.minPrice : undefined,
        inStockOnly: typeof args.inStockOnly === 'boolean' ? args.inStockOnly : undefined,
        ignoreRegularHabit: Boolean(args.ignoreRegularHabit),
        userId: ctx.userId,
        limit: 8,
      });
      if (res.ambiguous) {
        ctx.onRequiresConfirmation?.();
        for (const m of res.matches.slice(0, 4)) {
          ctx.suggestedActions.push({
            label: `${m.brand} · ₹${m.price}`,
            command: `Add ${m.name}`,
          });
        }
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: true,
        summary: res.autoSelectedRegular
          ? `Matched regular brand: ${res.autoSelectedRegular.brand}`
          : res.ambiguous
          ? `Found ${res.matches.length} brands (asking preference)`
          : `Found ${res.matches.length} product(s)`,
      });
      return {
        ok: true,
        ambiguous: res.ambiguous,
        ambiguityPrompt: res.ambiguityPrompt,
        autoSelectedRegular: res.autoSelectedRegular || null,
        products: res.matches.map((p) => ({
          id: p.id,
          name: p.name,
          shortName: p.shortName,
          category: p.category,
          brand: p.brand,
          weight: p.weight,
          packSize: p.packSize,
          unitLabel: p.unitLabel,
          price: p.price,
          mrp: p.mrp,
          stock: p.stock,
          inStock: p.stock > 0,
          rating: p.rating,
        })),
      };
    }

    case 'get_customer_regular_brands': {
      const habits = getCustomerRegularBrands(ctx.userId);
      ctx.toolsUsed.push({ name, args, ok: true, summary: `${habits.length} regular brand habit(s)` });
      return { ok: true, regularBrands: habits };
    }

    case 'save_regular_brand_preference': {
      const pid = String(args.productId || '');
      const res = saveRegularBrandPreference(ctx.userId, pid);
      ctx.toolsUsed.push({
        name,
        args,
        ok: res.ok,
        summary: res.ok ? `Saved regular: ${res.habit?.brand} (${res.habit?.family})` : res.error || 'Failed',
      });
      return res;
    }

    case 'get_product_details': {
      const pid = String(args.productId || '');
      const p = PRODUCTS.find((x) => x.id === pid);
      ctx.toolsUsed.push({
        name,
        args,
        ok: Boolean(p),
        summary: p ? `${p.shortName} (₹${p.price}, stock ${p.stock})` : `Not found: ${pid}`,
      });
      if (!p) return { ok: false, error: `Product "${pid}" not found.` };
      return {
        ok: true,
        product: {
          id: p.id,
          name: p.name,
          category: p.category,
          brand: p.brand,
          weight: p.weight,
          packSize: p.packSize,
          price: p.price,
          mrp: p.mrp,
          stock: p.stock,
          status: p.status,
          rating: p.rating,
          description: p.description,
        },
      };
    }

    case 'add_to_cart': {
      const pid = String(args.productId || '');
      const qty = Number(args.quantity ?? 1);
      const res = addToCartTool(ctx.userId, pid, qty, 'voice-agent');
      if (res.ok) {
        runtimeMetrics.voiceCartMutations += 1;
        ctx.onCartMutated?.({
          actionLabel: `Added ${qty}× ${res.product?.shortName || pid} to cart`,
          cartSummary: res.cartSummary,
        });
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: res.ok,
        summary: res.ok
          ? `Added ${qty}× ${res.product?.shortName} (Total ₹${res.cartSummary.total})`
          : res.error || 'Failed validation',
      });
      return {
        ok: res.ok,
        error: res.error,
        validationCode: res.validationCode,
        addedProduct: res.product?.name,
        shortName: res.product?.shortName,
        brand: res.product?.brand,
        unitPrice: res.product?.price,
        quantityAdded: qty,
        lineAddedTotal: res.product ? res.product.price * qty : 0,
        alternatives: res.alternatives?.map((a) => ({
          productId: a.id,
          name: a.shortName,
          price: a.price,
        })),
        cartTotal: res.cartSummary.total,
        itemCount: res.cartSummary.itemCount,
      };
    }

    case 'remove_from_cart': {
      const pid = String(args.productId || '');
      const res = removeFromCartTool(ctx.userId, pid);
      if (res.ok) {
        runtimeMetrics.voiceCartMutations += 1;
        ctx.onCartMutated?.({
          actionLabel: `Removed item from cart`,
          cartSummary: res.cartSummary,
        });
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: res.ok,
        summary: res.ok ? `Removed ${pid} (Total ₹${res.cartSummary.total})` : res.error || 'Not in cart',
      });
      return {
        ok: res.ok,
        error: res.error,
        cartTotal: res.cartSummary.total,
        itemCount: res.cartSummary.itemCount,
      };
    }

    case 'update_cart_quantity': {
      const pid = String(args.productId || '');
      const qty = Number(args.quantity ?? 1);
      const res = updateCartQuantityTool(ctx.userId, pid, qty);
      if (res.ok) {
        runtimeMetrics.voiceCartMutations += 1;
        ctx.onCartMutated?.({
          actionLabel: `Updated quantity to ${qty}`,
          cartSummary: res.cartSummary,
        });
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: res.ok,
        summary: res.ok ? `Set ${pid} qty to ${qty}` : res.error || 'Update failed',
      });
      return {
        ok: res.ok,
        error: res.error,
        cartTotal: res.cartSummary.total,
        itemCount: res.cartSummary.itemCount,
      };
    }

    case 'undo_last_cart_action': {
      const res = undoLastCartActionTool(ctx.userId);
      if (res.ok) {
        ctx.onCartMutated?.({
          actionLabel: `Undid: ${res.undoneAction}`,
          cartSummary: res.cartSummary,
        });
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: res.ok,
        summary: res.ok ? `Undid: ${res.undoneAction}` : res.error || 'Nothing to undo',
      });
      return {
        ok: res.ok,
        undoneAction: res.undoneAction,
        error: res.error,
        cartTotal: res.cartSummary.total,
        itemCount: res.cartSummary.itemCount,
      };
    }

    case 'get_cart':
    case 'calculate_cart_total': {
      const s = getOrInitSession(ctx.userId);
      const summary = calculateCartSummary(s.cart, s.cartVersion);
      ctx.toolsUsed.push({
        name,
        args,
        ok: true,
        summary: `${summary.itemCount} item(s), Total ₹${summary.total}`,
      });
      return {
        ok: true,
        itemCount: summary.itemCount,
        subtotal: summary.subtotal,
        discount: summary.discount,
        deliveryFee: summary.deliveryFee,
        total: summary.total,
        freeDeliveryThreshold: summary.freeDeliveryThreshold,
        items: summary.items.map((i) => ({
          productId: i.product.id,
          name: i.product.name,
          brand: i.product.brand,
          quantity: i.quantity,
          unitPrice: i.product.price,
          lineTotal: i.lineTotal,
        })),
      };
    }

    case 'get_personalized_recommendations': {
      const lim = Math.min(8, Math.max(1, Number(args.limit) || 4));
      const recs = getPersonalizedRecsForUser(ctx.userId, lim);
      ctx.toolsUsed.push({ name, args, ok: true, summary: `Fetched ${recs.length} personalised picks` });
      return {
        ok: true,
        recommendations: recs.map((r) => ({
          productId: r.product.id,
          name: r.product.name,
          brand: r.product.brand,
          price: r.product.price,
          category: r.product.category,
          matchPercent: r.matchPercent,
          reason: r.reason,
        })),
      };
    }

    case 'get_similar_products': {
      const pid = String(args.productId || ctx.activeProductId || '');
      const cheaperOnly = Boolean(args.cheaperOnly);
      const lim = Math.min(6, Math.max(1, Number(args.limit) || 3));
      const items = getSimilarProductsTool(pid, lim, cheaperOnly);
      ctx.toolsUsed.push({
        name,
        args,
        ok: true,
        summary: `Found ${items.length} ${cheaperOnly ? 'cheaper ' : ''}similar product(s)`,
      });
      return {
        ok: true,
        products: items.map((p) => ({
          productId: p.id,
          name: p.name,
          brand: p.brand,
          price: p.price,
          category: p.category,
          weight: p.weight,
          rating: p.rating,
        })),
      };
    }

    case 'get_basket_recommendations': {
      const ids = Array.isArray(args.productIds) ? args.productIds.map((x) => String(x)) : undefined;
      const lim = Math.min(6, Math.max(1, Number(args.limit) || 4));
      const suggestions = getBasketRecsForUser(ctx.userId, ids, lim);
      const fromPrevCount = suggestions.filter((s) => s.fromPreviousOrder).length;
      for (const s of suggestions.slice(0, 3)) {
        ctx.suggestedActions.push({
          label: `Add ${s.product.shortName} · ₹${s.product.price}`,
          command: `Add 1 ${s.product.shortName} (${s.product.id}) to my cart`,
        });
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: true,
        summary:
          fromPrevCount > 0
            ? `Found ${suggestions.length} FBT pairing(s) (${fromPrevCount} from previous orders)`
            : `Found ${suggestions.length} FBT pairing(s)`,
      });
      return {
        ok: true,
        suggestions: suggestions.map((s) => ({
          productId: s.product.id,
          name: s.product.name,
          shortName: s.product.shortName,
          brand: s.product.brand,
          price: s.product.price,
          fromPreviousOrder: Boolean(s.fromPreviousOrder),
          sourceOrderId: s.sourceOrderId,
          confidence: s.confidence,
          lift: s.lift,
          reason: s.reason,
        })),
      };
    }

    case 'get_order_history': {
      const ord = getOrInitSession(ctx.userId).orders;
      ctx.toolsUsed.push({ name, args, ok: true, summary: `Loaded ${ord.length} past order(s)` });
      return {
        ok: true,
        orders: ord.slice(0, 5).map((o) => ({
          id: o.id,
          date: o.date,
          status: o.status,
          total: o.total,
          items: o.items,
        })),
      };
    }

    case 'get_popular_products': {
      const cat = typeof args.category === 'string' ? args.category.toLowerCase() : '';
      const lim = Math.min(8, Math.max(1, Number(args.limit) || 5));
      const list = PRODUCTS.filter(
        (p) => p.status === 'active' && p.stock > 0 && (!cat || p.category.toLowerCase().includes(cat))
      )
        .sort((a, b) => b.popularityScore - a.popularityScore)
        .slice(0, lim);
      ctx.toolsUsed.push({ name, args, ok: true, summary: `Returned ${list.length} popular item(s)` });
      return {
        ok: true,
        products: list.map((p) => ({
          productId: p.id,
          name: p.name,
          brand: p.brand,
          price: p.price,
          category: p.category,
          rating: p.rating,
        })),
      };
    }

    case 'clear_cart': {
      const confirmed = Boolean(args.confirmed);
      const res = clearCartTool(ctx.userId, confirmed);
      if (res.ok) {
        ctx.onCartMutated?.({ actionLabel: 'Cleared shopping cart', cartSummary: res.cartSummary });
      }
      if (res.requiresConfirmation) {
        ctx.onRequiresConfirmation?.();
        ctx.suggestedActions.push(
          { label: 'Yes, clear my cart', command: 'Yes, confirm clearing my entire cart.' },
          { label: 'No, keep my items', command: 'No, keep my cart items.' }
        );
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: res.ok,
        summary: res.ok ? 'Cleared shopping cart' : 'Awaiting user confirmation',
      });
      return res;
    }

    case 'place_order': {
      const confirmed = Boolean(args.confirmed);
      const res = placeOrderTool(ctx.userId, confirmed, ctx.idempotencyKey);
      if (res.ok) {
        ctx.onCartMutated?.({
          actionLabel: `Placed order ${res.order?.id}`,
          cartSummary: res.cartSummary,
          orderPlacedId: res.order?.id,
        });
      }
      if (res.requiresConfirmation) {
        ctx.onRequiresConfirmation?.();
        ctx.suggestedActions.push(
          { label: 'Confirm & Place Order', command: 'Yes, confirm and place my order now.' },
          { label: 'Cancel', command: 'No, do not place the order yet.' }
        );
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: res.ok,
        summary: res.ok ? `Placed ${res.order?.id}` : 'Awaiting confirmation',
      });
      return res;
    }

    case 'get_advanced_basket_completion': {
      const lim = Math.min(8, Math.max(1, Number(args.limit) || 5));
      const items = getAdvancedBasketForUser(ctx.userId, lim);
      for (const s of items.slice(0, 3)) {
        ctx.suggestedActions.push({
          label: `Add ${s.product.shortName} · ₹${s.product.price}`,
          command: `Yes, add ${s.suggestedQuantity || 1} ${s.product.shortName} (${s.product.id}) to my cart`,
        });
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: true,
        summary: `Found ${items.length} smart basket completion suggestion(s)`,
      });
      return {
        ok: true,
        suggestions: items.map((s) => ({
          productId: s.product.id,
          name: s.product.name,
          brand: s.product.brand,
          price: s.product.price,
          suggestionType: s.suggestionType,
          suggestedQuantity: s.suggestedQuantity || 1,
          reason: s.reason,
        })),
      };
    }

    case 'get_buy_again_suggestions': {
      const lim = Math.min(8, Math.max(1, Number(args.limit) || 5));
      const items = getBuyAgainForUser(ctx.userId, lim);
      for (const s of items.slice(0, 3)) {
        ctx.suggestedActions.push({
          label: `Reorder ${s.product.shortName} · ₹${s.product.price}`,
          command: `Yes, add ${s.typicalQuantity} ${s.product.shortName} (${s.product.id}) to my cart`,
        });
      }
      ctx.toolsUsed.push({
        name,
        args,
        ok: true,
        summary: `Found ${items.length} Buy Again replenishment pick(s)`,
      });
      return {
        ok: true,
        suggestions: items.map((s) => ({
          productId: s.product.id,
          name: s.product.name,
          price: s.product.price,
          purchaseCount: s.purchaseCount,
          typicalQuantity: s.typicalQuantity,
          isDueSoon: s.isDueSoon,
          message: s.gentleMessage,
        })),
      };
    }

    case 'get_group_recommendations': {
      const groups = listGroupsForUser(ctx.userId);
      const targetGroupId =
        typeof args.groupId === 'string' && args.groupId.trim()
          ? args.groupId.trim()
          : groups[0]?.id;
      const lim = Math.min(8, Math.max(1, Number(args.limit) || 5));
      const groupRecs = targetGroupId ? getGroupRecommendationsForId(targetGroupId, lim) : null;
      ctx.toolsUsed.push({
        name,
        args,
        ok: Boolean(groupRecs),
        summary: groupRecs
          ? `${groupRecs.groupName}: ${groupRecs.recommendations.length} shared pick(s)`
          : 'No active friend group found',
      });
      if (!groupRecs) {
        return { ok: false, error: 'No friend group found yet. You can create one on the Friends page.' };
      }
      return {
        ok: true,
        groupName: groupRecs.groupName,
        includedMemberCount: groupRecs.includedMemberCount,
        recommendations: groupRecs.recommendations.map((r) => ({
          productId: r.product.id,
          name: r.product.name,
          price: r.product.price,
          reason: r.reason,
        })),
      };
    }

    case 'explain_recommendation': {
      const pid = String(args.productId || ctx.activeProductId || '');
      const explanation = getExplanationForUserProduct(ctx.userId, pid);
      ctx.toolsUsed.push({
        name,
        args,
        ok: Boolean(explanation),
        summary: explanation
          ? `Explained ${explanation.product_name} (${explanation.reasons.length} reason(s))`
          : `Product "${pid}" not found`,
      });
      if (!explanation) return { ok: false, error: `Product "${pid}" not found.` };
      return { ok: true, explanation };
    }

    case 'navigate_to_page': {
      const r = String(args.route || 'voice') as AppRoute;
      if (['voice', 'home', 'friends', 'catalogue', 'cart', 'profile'].includes(r)) {
        ctx.onNavigate?.(r);
        ctx.toolsUsed.push({ name, args, ok: true, summary: `Navigating to ${r}` });
        return { ok: true, navigatedTo: r };
      }
      return { ok: false, error: `Unknown route ${r}` };
    }

    default:
      return { ok: false, error: `Unknown tool: ${name}` };
  }
}

export async function transcribeVoiceAudio(params: {
  audioBase64: string;
  mimeType: string;
  language: VoiceLanguage;
}): Promise<string> {
  runtimeMetrics.voiceTranscriptionsAttempted += 1;

  const baseMime = String(params.mimeType || 'audio/webm').toLowerCase().split(';')[0].trim();
  if (!ALLOWED_AUDIO_MIMES.has(baseMime)) {
    runtimeMetrics.voiceTranscriptionFailures += 1;
    throw new Error(`Unsupported audio format "${baseMime}".`);
  }

  const stripped = params.audioBase64.replace(/^data:audio\/[a-z0-9.+-]+;base64,/i, '').replace(/\s+/g, '');
  const buf = Buffer.from(stripped, 'base64');
  if (buf.length < 100 || buf.length > MAX_AUDIO_BYTES) {
    runtimeMetrics.voiceTranscriptionFailures += 1;
    throw new Error('Audio clip size must be between 100 bytes and 8 MB.');
  }

  try {
    const ai = getAiClient();
    const langLabel: Record<VoiceLanguage, string> = {
      'en-IN': 'Indian English (may include Telugu/Hindi grocery names)',
      'hi-IN': 'Hindi (Devanagari) or Hinglish',
      'te-IN': 'Telugu or Telugu-English mixed (Tenglish)',
      'ta-IN': 'Tamil or Tanglish',
      'kn-IN': 'Kannada or Kanglish',
    };

    const transcript = await withTimeoutAndRetry(
      async () => {
        const response = await ai.models.generateContent({
          model: TRANSCRIBE_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: baseMime,
                  data: stripped,
                },
              },
              {
                text: `Transcribe this grocery shopping voice command accurately in ${langLabel[params.language] || 'English'}. Output ONLY the transcribed words with no extra commentary.`,
              },
            ],
          },
        });
        return (response.text || '').trim();
      },
      { timeoutMs: 20_000, maxRetries: 1, label: 'Gemini Audio Transcribe' }
    );

    if (!transcript) {
      runtimeMetrics.voiceTranscriptionFailures += 1;
    }
    return transcript;
  } catch (err) {
    runtimeMetrics.voiceTranscriptionFailures += 1;
    throw err;
  }
}

const ALLOWED_TTS_VOICES = new Set(['Zephyr', 'Kore', 'Aoede', 'Puck']);

export async function synthesizeVoiceSpeech(params: {
  text: string;
  language: VoiceLanguage;
  voiceName?: string;
}): Promise<{ audioBase64: string; mimeType: string }> {
  const ttsAi = getTtsClient();
  const cleanText = params.text.replace(/₹/g, 'rupees ').replace(/\*\*/g, '').slice(0, 600);
  const voiceName =
    params.voiceName && ALLOWED_TTS_VOICES.has(params.voiceName) ? params.voiceName : 'Kore';

  return withTimeoutAndRetry(
    async () => {
      const response = await ttsAi.models.generateContent({
        model: TTS_MODEL,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: 'Warm, friendly, crisp grocery shopping assistant speaking clearly',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        throw new Error('No audio returned from Gemini TTS.');
      }

      return { audioBase64: base64Audio, mimeType: 'audio/wav' };
    },
    { timeoutMs: 18_000, maxRetries: 1, label: 'Gemini TTS' }
  );
}

export async function runVoiceShoppingAgent(req: VoiceAgentRequest): Promise<VoiceAgentResponse> {
  const t0 = performance.now();

  // Duplicate voice request protection via idempotency key
  const cached = getIdempotentResponse<VoiceAgentResponse>(
    `voice_agent:${req.userId}`,
    req.idempotencyKey
  );
  if (cached) {
    return { ...cached, idempotentReplay: true };
  }

  runtimeMetrics.voiceCommands += 1;
  const session = getOrInitSession(req.userId);
  const currentCart = calculateCartSummary(session.cart, session.cartVersion);
  const regularBrands = getCustomerRegularBrands(req.userId);

  // Prompt injection sanitization
  const sanitized = sanitizeUserPrompt(req.message);
  if (sanitized.flagged) {
    const blockedRes: VoiceAgentResponse = {
      reply:
        'I can only help with grocery shopping, product search, recommendations, and your FreshCart basket. Please tell me which groceries you would like to find or add.',
      toolsUsed: [],
      cartSummary: currentCart,
      cartMutated: false,
      suggestedActions: [
        { label: 'Show my cart', command: 'What is in my cart?' },
        { label: 'Recommended picks', command: 'Recommend groceries for me' },
      ],
      regularBrands,
      confidence: 1,
      backendConfirmed: true,
    };
    return blockedRes;
  }

  // Uncertain transcription check
  const confidenceCheck = assessTranscriptConfidence(sanitized.sanitized);
  if (!confidenceCheck.confident) {
    return {
      reply: confidenceCheck.clarificationPrompt!,
      toolsUsed: [],
      cartSummary: currentCart,
      cartMutated: false,
      suggestedActions: [],
      regularBrands,
      confidence: confidenceCheck.confidenceScore,
      requiresConfirmation: true,
      backendConfirmed: true,
    };
  }

  const ai = getAiClient();
  const activeProduct = req.activeProductId
    ? PRODUCTS.find((p) => p.id === req.activeProductId)
    : undefined;

  if (session.privacyConsent.voiceHistoryRetention) {
    recordInteraction(
      req.userId,
      'voice_command_executed',
      activeProduct?.id,
      activeProduct?.category,
      sanitized.sanitized
    );
  }

  const systemInstruction = buildVoiceSystemInstruction({
    userId: req.userId,
    language: req.language,
    activeProductId: req.activeProductId,
    isLiveVoice: false,
  });

  const contents: Content[] = buildGeminiConversationContents(
    req.history || [],
    sanitized.sanitized
  );

  const toolsUsed: VoiceToolTrace[] = [];
  let cartMutated = false;
  let requiresConfirmation = false;
  let navigateTo: AppRoute | undefined;
  let orderPlacedId: string | undefined;
  let latestAnalysis: ProductAnalysisResult | undefined;
  const suggestedActions: Array<{ label: string; command: string }> = [];

  const toolCtx: VoiceToolExecutionContext = {
    userId: req.userId,
    activeProductId: req.activeProductId,
    idempotencyKey: req.idempotencyKey,
    toolsUsed,
    suggestedActions,
    onCartMutated: (info) => {
      cartMutated = true;
      if (info.orderPlacedId) orderPlacedId = info.orderPlacedId;
    },
    onAnalysis: (analysis) => {
      latestAnalysis = analysis;
    },
    onNavigate: (route) => {
      navigateTo = route;
    },
    onRequiresConfirmation: () => {
      requiresConfirmation = true;
    },
  };

  let finalReply = '';
  let activeModel = MODEL_NAME;

  for (let round = 0; round < 6; round++) {
    let response;
    try {
      response = await withTimeoutAndRetry(
        () =>
          ai.models.generateContent({
            model: activeModel,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              tools: [{ functionDeclarations: VOICE_TOOLS }],
            },
          }),
        { timeoutMs: 22_000, maxRetries: 1, label: `Gemini Voice Agent (${activeModel})` }
      );
    } catch (err) {
      if (activeModel === MODEL_NAME && isTransientOverloadError(err)) {
        activeModel = FALLBACK_MODEL_NAME;
        response = await withTimeoutAndRetry(
          () =>
            ai.models.generateContent({
              model: activeModel,
              contents,
              config: {
                systemInstruction,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                tools: [{ functionDeclarations: VOICE_TOOLS }],
              },
            }),
          { timeoutMs: 22_000, maxRetries: 1, label: `Gemini Voice Agent (${activeModel})` }
        );
      } else {
        throw err;
      }
    }

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (functionCalls && functionCalls.length > 0) {
      if (candidateContent) {
        contents.push({
          role: 'model',
          parts: candidateContent.parts || [],
        });
      }

      const functionResponseParts = await Promise.all(
        functionCalls.map(async (fc) => {
          const toolResult = await executeVoiceToolCall(
            toolCtx,
            fc.name || '',
            (fc.args as Record<string, unknown>) || {}
          );
          return {
            functionResponse: {
              ...(fc.id ? { id: fc.id } : {}),
              name: fc.name || '',
              response: toolResult,
            },
          };
        })
      );

      contents.push({
        role: 'user',
        parts: functionResponseParts,
      });
      continue;
    }

    finalReply = (response.text || '').trim();
    break;
  }

  if (!finalReply) {
    finalReply = 'Done! Let me know what else you would like to check or add to your FreshCart basket.';
  }

  const latestSession = getOrInitSession(req.userId);
  const latestCart = calculateCartSummary(latestSession.cart, latestSession.cartVersion);

  const elapsed = performance.now() - t0;
  runtimeMetrics.voiceLatencySumMs += elapsed;
  runtimeMetrics.voiceLatencyCount += 1;

  const finalResponse: VoiceAgentResponse = {
    reply: finalReply,
    toolsUsed,
    cartSummary: latestCart,
    cartMutated,
    analysis: latestAnalysis,
    navigateTo,
    suggestedActions: suggestedActions.slice(0, 4),
    orderPlacedId,
    regularBrands: getCustomerRegularBrands(req.userId),
    confidence: confidenceCheck.confidenceScore,
    requiresConfirmation,
    backendConfirmed: true,
  };

  setIdempotentResponse(`voice_agent:${req.userId}`, req.idempotencyKey, finalResponse);
  return finalResponse;
}
