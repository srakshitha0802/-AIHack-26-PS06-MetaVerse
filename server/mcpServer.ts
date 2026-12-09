import { PRODUCTS } from '../src/data/products';
import { analyzeNaturalLanguageQuery, neuralCfModel } from '../src/engine/advancedMl';
import { calculateCartSummary, PRECOMPUTED_EVALUATION } from '../src/engine/recommender';
import {
  addToCartTool,
  analyzeProductTool,
  getBasketRecsForUser,
  getOrInitSession,
  getPersonalizedRecsForUser,
  placeOrderTool,
} from './store';
import { getRagDiagnostics, runSemanticRagSearch } from './ragEngine';

export interface McpJsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: Record<string, unknown>;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

const MCP_PROTOCOL_VERSION = '2024-11-05';
const MCP_SERVER_INFO = {
  name: 'freshcart-commerce-mcp',
  version: '2.0.0',
};

export const MCP_TOOLS = [
  {
    name: 'analyze_product',
    description:
      'Analyze a grocery product request with NLP unit/weight conversion, freshness quality notes, stock status, exact total price in INR, and alternatives.',
    inputSchema: {
      type: 'object',
      properties: {
        userId: { type: 'string', description: 'Customer ID (defaults to "maya")' },
        query: { type: 'string', description: 'Grocery item name or natural query' },
        requestedQuantity: { type: 'number', description: 'Requested quantity (e.g., 2)' },
        requestedUnit: { type: 'string', description: 'Requested unit (e.g., kg, g, L, pack)' },
        brand: { type: 'string', description: 'Optional preferred brand' },
      },
      required: ['query'],
    },
  },
  {
    name: 'semantic_rag_search',
    description:
      'Hybrid Semantic RAG search powered by Gemini Embeddings (gemini-embedding-2) + Okapi BM25+ Reciprocal Rank Fusion and multilingual NLP fuzzy correction.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Natural language query (e.g., "ingredients for tomato curry under 150", "high protein breakfast")',
        },
        limit: { type: 'integer', description: 'Maximum results to return (default 6)' },
        maxPrice: { type: 'number', description: 'Optional price cap in INR' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_frequently_bought_together',
    description:
      'Retrieve dynamic Frequently Bought Together pairings learned live from the customer previous orders and FP-Growth association rules.',
    inputSchema: {
      type: 'object',
      properties: {
        userId: { type: 'string', description: 'Customer ID' },
        productIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional seed product IDs (defaults to active cart items)',
        },
        limit: { type: 'integer', description: 'Max suggestions (default 4)' },
      },
    },
  },
  {
    name: 'get_neural_recommendations',
    description:
      'Get Deep Learning Neural Collaborative Filtering (GMF + 2-layer MLP) + UCB1 Multi-Armed Bandit + TF-IDF Hybrid grocery recommendations.',
    inputSchema: {
      type: 'object',
      properties: {
        userId: { type: 'string', description: 'Customer ID' },
        limit: { type: 'integer', description: 'Max recommendations (default 6)' },
        intent: { type: 'string', description: 'Optional search intent context' },
      },
    },
  },
  {
    name: 'add_to_cart',
    description: 'Validate stock & pricing and add an item directly to the customer cart.',
    inputSchema: {
      type: 'object',
      properties: {
        userId: { type: 'string' },
        productId: { type: 'string' },
        quantity: { type: 'integer' },
      },
      required: ['productId', 'quantity'],
    },
  },
  {
    name: 'get_cart',
    description: 'Fetch authoritative shopping cart contents and deterministic totals in INR.',
    inputSchema: {
      type: 'object',
      properties: {
        userId: { type: 'string' },
      },
    },
  },
  {
    name: 'place_order',
    description:
      'Confirm and place a grocery order, automatically updating Frequently Bought Together rules and Neural CF embeddings online.',
    inputSchema: {
      type: 'object',
      properties: {
        userId: { type: 'string' },
        confirmed: { type: 'boolean' },
      },
      required: ['confirmed'],
    },
  },
  {
    name: 'nlp_parse_query',
    description:
      'Run multilingual fuzzy NLP tokenization, typo correction, intent classification, and entity extraction on a shopping utterance.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
      },
      required: ['query'],
    },
  },
];

export const MCP_RESOURCES = [
  {
    uri: 'freshcart://catalogue/summary',
    name: 'FreshCart Catalogue Summary',
    description: 'Active inventory counts, categories, and pricing summary across the grocery catalogue.',
    mimeType: 'application/json',
  },
  {
    uri: 'freshcart://ml/architecture',
    name: 'MetaVerse AI/ML, Deep Learning & RAG Diagnostics',
    description: 'Live model diagnostics for Neural CF (GMF+MLP), UCB1 Bandit, Hybrid RAG, and 70/30 chronological benchmarks.',
    mimeType: 'application/json',
  },
  {
    uri: 'freshcart://fbt/maya',
    name: 'Frequently Bought Together Graph (Active Shopper)',
    description: 'Dynamic previous-order and FP-Growth association rules for customer maya.',
    mimeType: 'application/json',
  },
  {
    uri: 'freshcart://orders/maya',
    name: 'Customer Previous Orders',
    description: 'Recent order history used for live Frequently Bought Together and online NCF learning.',
    mimeType: 'application/json',
  },
];

export const MCP_PROMPTS = [
  {
    name: 'analyze_and_add_grocery',
    description: 'Analyze freshness, pack math, and total ₹ price for a grocery request before adding to cart.',
    arguments: [
      { name: 'itemRequest', description: 'e.g. "2 kgs of tomatoes"', required: true },
    ],
  },
  {
    name: 'meal_plan_rag_shopping',
    description: 'Use Hybrid Semantic RAG to retrieve all in-stock ingredients for a dish within budget.',
    arguments: [
      { name: 'dish', description: 'e.g. "tomato curry" or "high protein breakfast"', required: true },
      { name: 'budgetInr', description: 'Optional budget cap in ₹', required: false },
    ],
  },
  {
    name: 'reorder_frequently_bought_together',
    description: 'Surface companion items bought together in previous orders and offer one-step basket completion.',
    arguments: [
      { name: 'userId', description: 'Customer ID', required: false },
    ],
  },
];

export function getMcpManifest() {
  return {
    protocolVersion: MCP_PROTOCOL_VERSION,
    serverInfo: MCP_SERVER_INFO,
    endpoint: '/api/mcp',
    transport: 'streamable-http-jsonrpc-2.0',
    capabilities: {
      tools: { listChanged: false },
      resources: { subscribe: false, listChanged: false },
      prompts: { listChanged: false },
    },
    toolsCount: MCP_TOOLS.length,
    resourcesCount: MCP_RESOURCES.length,
    promptsCount: MCP_PROMPTS.length,
    mlDiagnostics: neuralCfModel.getDiagnostics(),
    ragDiagnostics: getRagDiagnostics(),
  };
}

export async function handleMcpRpcRequest(
  req: McpJsonRpcRequest
): Promise<McpJsonRpcResponse> {
  const id = req.id ?? null;
  if (!req || req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
    };
  }

  const params = req.params || {};

  try {
    switch (req.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: MCP_PROTOCOL_VERSION,
            serverInfo: MCP_SERVER_INFO,
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
          },
        };

      case 'ping':
        return { jsonrpc: '2.0', id, result: { ok: true, timestamp: new Date().toISOString() } };

      case 'tools/list':
        return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };

      case 'resources/list':
        return { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } };

      case 'prompts/list':
        return { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } };

      case 'prompts/get': {
        const name = String(params.name || '');
        const args = (params.arguments as Record<string, string>) || {};
        if (name === 'analyze_and_add_grocery') {
          const itemReq = args.itemRequest || '2 kgs of tomatoes';
          return {
            jsonrpc: '2.0',
            id,
            result: {
              description: 'Analyze item quality and total price before adding to cart',
              messages: [
                {
                  role: 'user',
                  content: {
                    type: 'text',
                    text: `Analyze "${itemReq}" using analyze_product, explain freshness and total ₹ price, and ask if I want to add it to my cart.`,
                  },
                },
              ],
            },
          };
        }
        if (name === 'meal_plan_rag_shopping') {
          const dish = args.dish || 'tomato curry';
          const budget = args.budgetInr ? ` under ₹${args.budgetInr}` : '';
          return {
            jsonrpc: '2.0',
            id,
            result: {
              description: 'Retrieve grounded ingredients via Hybrid Semantic RAG',
              messages: [
                {
                  role: 'user',
                  content: {
                    type: 'text',
                    text: `Use semantic_rag_search to find in-stock ingredients for ${dish}${budget} and summarize exact prices.`,
                  },
                },
              ],
            },
          };
        }
        if (name === 'reorder_frequently_bought_together') {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              description: 'Check previous orders and Frequently Bought Together pairings',
              messages: [
                {
                  role: 'user',
                  content: {
                    type: 'text',
                    text: 'Check my previous orders and Frequently Bought Together pairings using get_frequently_bought_together and suggest what to add next.',
                  },
                },
              ],
            },
          };
        }
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown MCP prompt: ${name}` },
        };
      }

      case 'resources/read': {
        const uri = String(params.uri || '');
        let data: unknown;
        if (uri === 'freshcart://catalogue/summary') {
          const active = PRODUCTS.filter((p) => p.status === 'active' && p.stock > 0);
          data = {
            totalProducts: PRODUCTS.length,
            activeInStock: active.length,
            organicCount: active.filter((p) => p.isOrganic).length,
            avgPriceInr: Math.round(
              active.reduce((s, p) => s + p.price, 0) / Math.max(1, active.length)
            ),
          };
        } else if (uri === 'freshcart://ml/architecture') {
          data = {
            neuralCf: neuralCfModel.getDiagnostics(),
            rag: getRagDiagnostics(),
            chronologicalBenchmarks: PRECOMPUTED_EVALUATION,
          };
        } else if (uri.startsWith('freshcart://fbt/')) {
          const uid = uri.replace('freshcart://fbt/', '').trim() || 'maya';
          const suggestions = getBasketRecsForUser(uid, undefined, 6);
          data = {
            userId: uid,
            suggestions: suggestions.map((s) => ({
              productId: s.product.id,
              name: s.product.shortName,
              price: s.product.price,
              fromPreviousOrder: Boolean(s.fromPreviousOrder),
              sourceOrderId: s.sourceOrderId,
              confidence: s.confidence,
              lift: s.lift,
              reason: s.reason,
            })),
          };
        } else if (uri.startsWith('freshcart://orders/')) {
          const uid = uri.replace('freshcart://orders/', '').trim() || 'maya';
          const session = getOrInitSession(uid);
          data = { userId: uid, orders: session.orders };
        } else {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `Unknown MCP resource URI: ${uri}` },
          };
        }

        return {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(data),
              },
            ],
          },
        };
      }

      case 'tools/call': {
        const toolName = String(params.name || '');
        const args = (params.arguments as Record<string, unknown>) || {};
        const userId = typeof args.userId === 'string' && args.userId.trim() ? args.userId.trim() : 'maya';
        let output: unknown;

        switch (toolName) {
          case 'analyze_product': {
            output = analyzeProductTool(userId, {
              query: String(args.query || ''),
              requestedQuantity:
                typeof args.requestedQuantity === 'number' ? args.requestedQuantity : undefined,
              requestedUnit:
                typeof args.requestedUnit === 'string' ? args.requestedUnit : undefined,
              brand: typeof args.brand === 'string' ? args.brand : undefined,
            });
            break;
          }

          case 'semantic_rag_search': {
            output = await runSemanticRagSearch({
              query: String(args.query || ''),
              limit: typeof args.limit === 'number' ? args.limit : 6,
              maxPrice: typeof args.maxPrice === 'number' ? args.maxPrice : undefined,
            });
            break;
          }

          case 'get_frequently_bought_together': {
            const ids = Array.isArray(args.productIds)
              ? args.productIds.map((x) => String(x))
              : undefined;
            const limit = typeof args.limit === 'number' ? args.limit : 4;
            const recs = getBasketRecsForUser(userId, ids, limit);
            output = {
              ok: true,
              userId,
              suggestions: recs.map((r) => ({
                productId: r.product.id,
                name: r.product.shortName,
                brand: r.product.brand,
                price: r.product.price,
                fromPreviousOrder: Boolean(r.fromPreviousOrder),
                sourceOrderId: r.sourceOrderId,
                confidence: r.confidence,
                lift: r.lift,
                reason: r.reason,
              })),
            };
            break;
          }

          case 'get_neural_recommendations': {
            const limit = typeof args.limit === 'number' ? args.limit : 6;
            const intent = typeof args.intent === 'string' ? args.intent : undefined;
            const recs = getPersonalizedRecsForUser(userId, limit, intent);
            output = {
              ok: true,
              userId,
              recommendations: recs.map((r) => ({
                productId: r.product.id,
                name: r.product.shortName,
                price: r.product.price,
                hybridScore: r.hybridScore,
                neuralScore: r.neuralScore,
                banditBoost: r.banditBoost,
                matchPercent: r.matchPercent,
                reason: r.reason,
              })),
            };
            break;
          }

          case 'add_to_cart': {
            output = addToCartTool(
              userId,
              String(args.productId || ''),
              Number(args.quantity ?? 1),
              'voice-agent'
            );
            break;
          }

          case 'get_cart': {
            const session = getOrInitSession(userId);
            output = {
              ok: true,
              cartSummary: calculateCartSummary(session.cart, session.cartVersion),
            };
            break;
          }

          case 'place_order': {
            output = placeOrderTool(userId, Boolean(args.confirmed));
            break;
          }

          case 'nlp_parse_query': {
            output = analyzeNaturalLanguageQuery(String(args.query || ''));
            break;
          }

          default:
            return {
              jsonrpc: '2.0',
              id,
              error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
            };
        }

        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(output) }],
            structuredContent: output,
            isError: false,
          },
        };
      }

      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${req.method}` },
        };
    }
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32603,
        message: err instanceof Error ? err.message : 'Internal MCP execution error.',
      },
    };
  }
}
