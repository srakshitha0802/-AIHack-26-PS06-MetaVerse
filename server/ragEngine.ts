import { GoogleGenAI } from '@google/genai';
import { Product, RagSearchItem, RagSearchResponse } from '../src/types';
import { PRODUCTS } from '../src/data/products';
import {
  analyzeNaturalLanguageQuery,
  bm25SearchCatalogue,
  getProductRichDocumentText,
} from '../src/engine/advancedMl';
import { getConfiguredGeminiApiKey } from './geminiConfig';

const EMBEDDING_MODEL = 'gemini-embedding-2';

let cachedKey: string | null = null;
let cachedEmbedAi: GoogleGenAI | null = null;

// In-memory vector store caches dense embeddings per productId and recent queries
const productEmbeddingCache = new Map<string, number[]>();
const queryEmbeddingCache = new Map<string, { vector: number[]; expiresAt: number }>();

function getEmbedClient(): GoogleGenAI | null {
  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) return null;
  if (!cachedEmbedAi || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedEmbedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedEmbedAi;
}

function denseCosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function getRagDiagnostics() {
  return {
    embeddingModel: EMBEDDING_MODEL,
    cachedProductVectors: productEmbeddingCache.size,
    cachedQueryVectors: queryEmbeddingCache.size,
    totalIndexedProducts: PRODUCTS.length,
    hybridFusion: 'Reciprocal Rank Fusion (Okapi BM25+ + Gemini Dense Embeddings)',
  };
}

/**
 * Two-stage Hybrid RAG retrieval over the FreshCart grocery catalogue:
 * 1. Multilingual Fuzzy NLP query analysis + Okapi BM25+ lexical retrieval (fast candidate generation)
 * 2. Gemini dense embeddings (`gemini-embedding-2`) cosine reranking + Reciprocal Rank Fusion (RRF)
 */
export async function runSemanticRagSearch(params: {
  query: string;
  limit?: number;
  maxPrice?: number;
  useDenseEmbeddings?: boolean;
}): Promise<RagSearchResponse> {
  const t0 = performance.now();
  const limit = Math.min(20, Math.max(1, params.limit ?? 8));
  const nlp = analyzeNaturalLanguageQuery(params.query);
  if (params.maxPrice !== undefined && Number.isFinite(params.maxPrice) && params.maxPrice > 0) {
    nlp.maxPriceInr = params.maxPrice;
  }

  // Stage 1: Okapi BM25+ retrieval with NLP typo correction + culinary expansion
  const bm25Hits = bm25SearchCatalogue(nlp, 24);
  const candidateMap = new Map<string, { product: Product; bm25Score: number; bm25Rank: number }>();

  bm25Hits.forEach((hit, idx) => {
    candidateMap.set(hit.product.id, {
      product: hit.product,
      bm25Score: hit.score,
      bm25Rank: idx + 1,
    });
  });

  // Ensure enough diverse active in-stock candidates for semantic embedding rerank
  if (candidateMap.size < 12) {
    const extras = PRODUCTS.filter(
      (p) =>
        p.status === 'active' &&
        p.stock > 0 &&
        !candidateMap.has(p.id) &&
        (nlp.maxPriceInr === undefined || p.price <= nlp.maxPriceInr)
    )
      .sort((a, b) => b.popularityScore - a.popularityScore)
      .slice(0, 14 - candidateMap.size);

    extras.forEach((prod, i) => {
      candidateMap.set(prod.id, {
        product: prod,
        bm25Score: 0,
        bm25Rank: bm25Hits.length + i + 1,
      });
    });
  }

  const candidates = Array.from(candidateMap.values());
  let usedDenseEmbeddings = false;
  const semanticScores = new Map<string, number>();

  // Stage 2: Real Gemini Embedding (`gemini-embedding-2`) semantic vector reranking
  const embedAi = params.useDenseEmbeddings === false ? null : getEmbedClient();
  if (embedAi && candidates.length > 0 && nlp.originalQuery.length >= 2) {
    try {
      const enrichedQuery = [
        nlp.originalQuery,
        nlp.normalizedQuery !== nlp.originalQuery.toLowerCase() ? nlp.normalizedQuery : '',
        nlp.culinaryContext ? `Culinary context: ${nlp.culinaryContext}` : '',
        nlp.dietaryTraits.length > 0 ? `Dietary: ${nlp.dietaryTraits.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join(' | ');

      const cachedQ = queryEmbeddingCache.get(enrichedQuery);
      let queryVec: number[] | null =
        cachedQ && cachedQ.expiresAt > Date.now() ? cachedQ.vector : null;

      const uncachedCandidates = candidates.filter(
        (c) => !productEmbeddingCache.has(c.product.id)
      );

      // Batch embed query (if uncached) + uncached candidate product documents in one API call
      const textsToEmbed: string[] = [];
      const textTargets: Array<{ kind: 'query' } | { kind: 'product'; productId: string }> = [];

      if (!queryVec) {
        textsToEmbed.push(enrichedQuery);
        textTargets.push({ kind: 'query' });
      }
      for (const c of uncachedCandidates) {
        textsToEmbed.push(getProductRichDocumentText(c.product.id) || `${c.product.name} ${c.product.description}`);
        textTargets.push({ kind: 'product', productId: c.product.id });
      }

      if (textsToEmbed.length > 0) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8_000);
        try {
          const embedRes = await embedAi.models.embedContent({
            model: EMBEDDING_MODEL,
            contents: textsToEmbed.map((text) => ({ parts: [{ text }] })),
            config: { outputDimensionality: 256 },
          });
          const vectors = embedRes.embeddings || [];
          vectors.forEach((emb, idx) => {
            const values = emb?.values;
            const target = textTargets[idx];
            if (!values || values.length === 0 || !target) return;
            if (target.kind === 'query') {
              queryVec = values;
              queryEmbeddingCache.set(enrichedQuery, {
                vector: values,
                expiresAt: Date.now() + 10 * 60 * 1000,
              });
            } else {
              productEmbeddingCache.set(target.productId, values);
            }
          });
        } finally {
          clearTimeout(timeout);
        }
      }

      if (queryVec && queryVec.length > 0) {
        for (const c of candidates) {
          const prodVec = productEmbeddingCache.get(c.product.id);
          if (prodVec && prodVec.length > 0) {
            const sim = denseCosineSimilarity(queryVec, prodVec);
            semanticScores.set(c.product.id, Number(sim.toFixed(4)));
          }
        }
        if (semanticScores.size > 0) {
          usedDenseEmbeddings = true;
        }
      }
    } catch (err) {
      // Do not fail search if embedding endpoint has a transient blip; accurately report lexical mode
      console.warn(
        '[RAG Embedding Notice]',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  // Compute dense ranks for Reciprocal Rank Fusion (RRF)
  const denseSortedIds = Array.from(semanticScores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
  const denseRankMap = new Map<string, number>();
  denseSortedIds.forEach((id, idx) => denseRankMap.set(id, idx + 1));

  const RRF_K = 28;
  const fused: RagSearchItem[] = candidates
    .map((c) => {
      const bm25Rank = c.bm25Rank;
      const semScore = semanticScores.get(c.product.id) || 0;
      const denseRank = denseRankMap.get(c.product.id) || candidates.length + 5;

      const rrfScore = usedDenseEmbeddings
        ? 1 / (RRF_K + denseRank) + 0.92 / (RRF_K + bm25Rank)
        : 1 / (RRF_K + bm25Rank) + (c.bm25Score > 0 ? 0.015 : 0);

      let matchReason: string;
      if (nlp.culinaryContext) {
        matchReason = `Matched for ${nlp.culinaryContext}${
          usedDenseEmbeddings ? ` (${Math.round(semScore * 100)}% semantic match)` : ''
        }.`;
      } else if (nlp.correctedTokens.length > 0) {
        const fix = nlp.correctedTokens[0];
        matchReason = `Auto-corrected "${fix.raw}" → "${fix.corrected}"${
          usedDenseEmbeddings ? ` · ${Math.round(semScore * 100)}% semantic match` : ''
        }.`;
      } else if (usedDenseEmbeddings) {
        matchReason = `${Math.round(semScore * 100)}% Gemini semantic match + BM25 lexical relevance.`;
      } else {
        matchReason = `BM25 lexical match in ${c.product.category}.`;
      }

      return {
        product: c.product,
        rrfScore: Number(rrfScore.toFixed(5)),
        bm25Score: c.bm25Score,
        semanticScore: semScore,
        usedDenseEmbeddings,
        matchReason,
      };
    })
    .filter((item) => item.bm25Score > 0 || item.semanticScore >= 0.42)
    .sort((a, b) => b.rrfScore - a.rrfScore || b.semanticScore - a.semanticScore)
    .slice(0, limit);

  return {
    ok: true,
    query: params.query,
    nlp,
    retrievalMode: usedDenseEmbeddings ? 'hybrid_gemini_embedding_bm25' : 'bm25_nlp_lexical',
    embeddingModel: usedDenseEmbeddings ? EMBEDDING_MODEL : undefined,
    latencyMs: Number((performance.now() - t0).toFixed(1)),
    results: fused,
  };
}
