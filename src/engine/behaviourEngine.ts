import {
  BuyAgainSuggestion,
  CategoryPreferenceScore,
  ColdStartAisle,
  ColdStartStage,
  CustomerBehaviourProfile,
  GroceryCategory,
  InteractionRecord,
  Order,
  Product,
  RecommendationFeedbackRecord,
  RecommendationReason,
} from '../types';
import { ALL_CATEGORIES, PRODUCTS } from '../data/products';

export interface CategoryWeightConfig {
  frequency: number;
  quantity: number;
  recency: number;
  recencyHalfLifeDays: number;
}

export const DEFAULT_CATEGORY_WEIGHTS: CategoryWeightConfig = {
  frequency: 0.45,
  quantity: 0.25,
  recency: 0.30,
  recencyHalfLifeDays: 21,
};

const productMap = new Map<string, Product>(PRODUCTS.map((p) => [p.id, p]));

function parseOrderTimestamp(dateStr: string, fallbackOffsetDays: number): number {
  const parsed = Date.parse(dateStr);
  if (!Number.isNaN(parsed)) return parsed;
  // Fallback deterministic offset when human-readable dates lack a year
  return Date.now() - fallbackOffsetDays * 86_400_000;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function determineColdStartStage(
  completedOrderCount: number,
  interactionCount: number
): { stage: ColdStartStage; confidenceWeight: number; stageLabel: string } {
  if (completedOrderCount === 0 && interactionCount < 3) {
    return {
      stage: 'stage_1_zero',
      confidenceWeight: 0.0,
      stageLabel: 'Stage 1 · New Shopper (No Order History)',
    };
  }
  if (completedOrderCount < 3) {
    // Smooth ramp from 0.20 to 0.65 as first interactions and 1–2 orders arrive
    const weight = Math.min(0.65, 0.20 + completedOrderCount * 0.2 + Math.min(interactionCount, 10) * 0.015);
    return {
      stage: 'stage_2_early',
      confidenceWeight: Number(weight.toFixed(3)),
      stageLabel: 'Stage 2 · Early Personalisation (Building Taste Profile)',
    };
  }
  // Stage 3: established history with smooth ramp to 1.0
  const weight = Math.min(1.0, 0.70 + Math.min(completedOrderCount - 2, 6) * 0.05);
  return {
    stage: 'stage_3_established',
    confidenceWeight: Number(weight.toFixed(3)),
    stageLabel: 'Stage 3 · Established Personalisation',
  };
}

/**
 * Computes Dynamic Category Preference Scores:
 *   CategoryScore = w_freq * Freq + w_qty * Qty + w_rec * Recency
 * where:
 *   Freq = OrdersContainingCategory / TotalCompletedOrders (non-exclusive; does NOT need to sum to 100%)
 *   Qty = Normalized quantity share in that category
 *   Recency = Exponential recency decay over days since last order in that category
 */
export function computeCategoryPreferences(params: {
  orders: Order[];
  interactions?: InteractionRecord[];
  coldStartAisles?: ColdStartAisle[];
  favouriteCategories?: GroceryCategory[];
  weights?: Partial<CategoryWeightConfig>;
  nowMs?: number;
}): CategoryPreferenceScore[] {
  const {
    orders,
    interactions = [],
    coldStartAisles = [],
    favouriteCategories = [],
    nowMs = Date.now(),
  } = params;

  const w: CategoryWeightConfig = {
    ...DEFAULT_CATEGORY_WEIGHTS,
    ...(params.weights || {}),
  };

  const completedOrders = orders.filter((o) => o.status !== 'Cancelled');
  const totalOrders = completedOrders.length;

  const ordersWithCat = new Map<GroceryCategory, number>();
  const qtyByCat = new Map<GroceryCategory, number>();
  const spendByCat = new Map<GroceryCategory, number>();
  const lastTsByCat = new Map<GroceryCategory, number>();
  const uniqueProdsByCat = new Map<GroceryCategory, Set<string>>();
  const repeatProdsByCat = new Map<GroceryCategory, Map<string, number>>();
  let totalQtyAll = 0;

  completedOrders.forEach((order, idx) => {
    const ts = parseOrderTimestamp(order.date, (idx + 1) * 6);
    const seenInOrder = new Set<GroceryCategory>();

    for (const item of order.items) {
      const prod = productMap.get(item.productId);
      if (!prod) continue;
      const cat = prod.category;
      seenInOrder.add(cat);

      const q = Math.max(1, item.quantity);
      qtyByCat.set(cat, (qtyByCat.get(cat) || 0) + q);
      totalQtyAll += q;
      spendByCat.set(cat, (spendByCat.get(cat) || 0) + item.price * q);

      const prevTs = lastTsByCat.get(cat) || 0;
      if (ts > prevTs) lastTsByCat.set(cat, ts);

      if (!uniqueProdsByCat.has(cat)) uniqueProdsByCat.set(cat, new Set());
      uniqueProdsByCat.get(cat)!.add(prod.id);

      if (!repeatProdsByCat.has(cat)) repeatProdsByCat.set(cat, new Map());
      const pm = repeatProdsByCat.get(cat)!;
      pm.set(prod.id, (pm.get(prod.id) || 0) + 1);
    }

    for (const cat of seenInOrder) {
      ordersWithCat.set(cat, (ordersWithCat.get(cat) || 0) + 1);
    }
  });

  // Incorporate lightweight session interaction affinity (views, clicks, cart adds)
  const interactionBoostByCat = new Map<GroceryCategory, number>();
  for (const ev of interactions) {
    const cat = ev.category || (ev.productId ? productMap.get(ev.productId)?.category : undefined);
    if (!cat) continue;
    const ageDays = Math.max(0, (nowMs - ev.timestamp) / 86_400_000);
    const decay = Math.exp((-Math.LN2 * ageDays) / Math.max(1, w.recencyHalfLifeDays));
    const delta =
      ev.eventType === 'cart_added'
        ? 0.16 * decay
        : ev.eventType === 'product_clicked' || ev.eventType === 'recommendation_clicked'
        ? 0.08 * decay
        : ev.eventType === 'product_viewed'
        ? 0.04 * decay
        : ev.eventType === 'cart_removed' || ev.eventType === 'recommendation_dismissed'
        ? -0.05 * decay
        : 0;
    interactionBoostByCat.set(cat, (interactionBoostByCat.get(cat) || 0) + delta);
  }

  const maxQty = Math.max(1, ...Array.from(qtyByCat.values()));
  const selectedSet = new Set<GroceryCategory>([...coldStartAisles, ...favouriteCategories]);

  const scores: CategoryPreferenceScore[] = [];

  for (const category of ALL_CATEGORIES) {
    const orderHits = ordersWithCat.get(category) || 0;
    const totalQty = qtyByCat.get(category) || 0;
    const spend = Number((spendByCat.get(category) || 0).toFixed(2));
    const varietyCount = uniqueProdsByCat.get(category)?.size || 0;
    const prodCounts = repeatProdsByCat.get(category);
    const repeatCount = prodCounts
      ? Array.from(prodCounts.values()).filter((c) => c >= 2).length
      : 0;
    const repeatRate = varietyCount > 0 ? Number((repeatCount / varietyCount).toFixed(3)) : 0;

    // Non-exclusive order frequency: OrdersContainingCategory / TotalCompletedOrders
    const orderFrequency = totalOrders > 0 ? orderHits / totalOrders : 0;
    const quantityShare = totalQtyAll > 0 ? totalQty / maxQty : 0;
    const lastTs = lastTsByCat.get(category);
    const daysSinceLast = lastTs ? Math.max(0, (nowMs - lastTs) / 86_400_000) : 999;
    const recencyScore = lastTs
      ? Math.exp((-Math.LN2 * daysSinceLast) / Math.max(1, w.recencyHalfLifeDays))
      : 0;

    let score =
      w.frequency * orderFrequency +
      w.quantity * quantityShare +
      w.recency * recencyScore;

    // Add bounded interaction & explicit cold-start onboarding boost
    const intBoost = Math.max(-0.1, Math.min(0.25, interactionBoostByCat.get(category) || 0));
    score += intBoost;
    if (selectedSet.has(category)) {
      score += totalOrders === 0 ? 0.55 : 0.12;
    }

    score = Number(Math.max(0, Math.min(1, score)).toFixed(4));

    scores.push({
      category,
      score,
      orderFrequency: Number(orderFrequency.toFixed(4)),
      quantityShare: Number((totalQtyAll > 0 ? totalQty / totalQtyAll : 0).toFixed(4)),
      recencyScore: Number(recencyScore.toFixed(4)),
      ordersContainingCategory: orderHits,
      totalQuantity: totalQty,
      totalSpend: spend,
      repeatRate,
      varietyCount,
    });
  }

  return scores.sort((a, b) => b.score - a.score || b.ordersContainingCategory - a.ordersContainingCategory);
}

/**
 * Builds the unified Customer Behaviour Profile from real completed orders,
 * interaction events, and feedback signals.
 */
export function buildCustomerBehaviourProfile(params: {
  userId: string;
  orders: Order[];
  interactions: InteractionRecord[];
  feedback?: RecommendationFeedbackRecord[];
  coldStartAisles?: ColdStartAisle[];
  favouriteCategories?: GroceryCategory[];
  nowMs?: number;
}): CustomerBehaviourProfile {
  const {
    userId,
    orders,
    interactions,
    feedback = [],
    coldStartAisles = [],
    favouriteCategories = [],
    nowMs = Date.now(),
  } = params;

  const completedOrders = orders.filter((o) => o.status !== 'Cancelled');
  const orderTimestamps = completedOrders
    .map((o, idx) => parseOrderTimestamp(o.date, (idx + 1) * 7))
    .sort((a, b) => b - a);

  const totalOrders = completedOrders.length;
  const totalSpend = completedOrders.reduce((s, o) => s + o.total, 0);
  const avgOrderValue = totalOrders > 0 ? Number((totalSpend / totalOrders).toFixed(2)) : 0;

  let avgDaysBetweenPurchases = 0;
  if (orderTimestamps.length >= 2) {
    let diffSum = 0;
    for (let i = 0; i < orderTimestamps.length - 1; i++) {
      diffSum += Math.max(1, (orderTimestamps[i] - orderTimestamps[i + 1]) / 86_400_000);
    }
    avgDaysBetweenPurchases = Number((diffSum / (orderTimestamps.length - 1)).toFixed(1));
  }

  const daysSinceLastOrder =
    orderTimestamps.length > 0
      ? Number(Math.max(0, (nowMs - orderTimestamps[0]) / 86_400_000).toFixed(1))
      : null;

  const prodQty = new Map<string, number>();
  const prodOrders = new Map<string, number>();
  const brandCounts = new Map<string, number>();
  const packCounts = new Map<string, number>();
  const prices: number[] = [];
  let totalProductsPurchased = 0;

  for (const order of completedOrders) {
    const seenPids = new Set<string>();
    for (const item of order.items) {
      const q = Math.max(1, item.quantity);
      totalProductsPurchased += q;
      prodQty.set(item.productId, (prodQty.get(item.productId) || 0) + q);
      if (!seenPids.has(item.productId)) {
        seenPids.add(item.productId);
        prodOrders.set(item.productId, (prodOrders.get(item.productId) || 0) + 1);
      }
      prices.push(item.price);
      const prod = productMap.get(item.productId);
      if (prod) {
        brandCounts.set(prod.brand, (brandCounts.get(prod.brand) || 0) + q);
        packCounts.set(prod.packSize, (packCounts.get(prod.packSize) || 0) + q);
      }
    }
  }

  const frequentProducts = Array.from(prodQty.entries())
    .sort((a, b) => (prodOrders.get(b[0]) || 0) - (prodOrders.get(a[0]) || 0) || b[1] - a[1])
    .slice(0, 12)
    .map(([productId, totalQty]) => ({
      productId,
      name: productMap.get(productId)?.shortName || productId,
      orderCount: prodOrders.get(productId) || 0,
      totalQuantity: totalQty,
    }));

  const preferredBrands = Array.from(brandCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([brand, count]) => ({ brand, count }));

  const typicalPackSizes = Array.from(packCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([packSize, count]) => ({ packSize, count }));

  const priceStats =
    prices.length > 0
      ? {
          min: Number(Math.min(...prices).toFixed(2)),
          avg: Number((prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2)),
          median: Number(median(prices).toFixed(2)),
          max: Number(Math.max(...prices).toFixed(2)),
        }
      : { min: 0, avg: 0, median: 0, max: 0 };

  const categoryPreferences = computeCategoryPreferences({
    orders: completedOrders,
    interactions,
    coldStartAisles,
    favouriteCategories,
    nowMs,
  });

  const interactionSummary = {
    views: interactions.filter((e) => e.eventType === 'product_viewed').length,
    clicks: interactions.filter(
      (e) => e.eventType === 'product_clicked' || e.eventType === 'recommendation_clicked'
    ).length,
    cartAdds: interactions.filter((e) => e.eventType === 'cart_added').length,
    cartRemovals: interactions.filter((e) => e.eventType === 'cart_removed').length,
    searches: interactions.filter(
      (e) => e.eventType === 'voice_command_executed' || e.eventType === 'visual_search_executed'
    ).length,
    feedbackCount: feedback.length,
  };

  const coldStart = determineColdStartStage(totalOrders, interactions.length);

  return {
    userId,
    totalOrders,
    totalProductsPurchased,
    avgOrderValue,
    avgDaysBetweenPurchases,
    daysSinceLastOrder,
    frequentProducts,
    categoryPreferences,
    preferredBrands,
    typicalPackSizes,
    priceStats,
    interactionSummary,
    coldStartStage: coldStart.stage,
    coldStartStageLabel: coldStart.stageLabel,
    personalizationConfidence: coldStart.confidenceWeight,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

/**
 * Reorder & Replenishment Intelligence ("Buy Again"):
 * Calculates purchase intervals, typical quantities, and gentle replenishment prompts.
 * Never claims "you ran out" and avoids suggesting items purchased within the last 48 hours.
 */
export function computeBuyAgainSuggestions(params: {
  orders: Order[];
  cartProductIds?: string[];
  excludedProductIds?: string[];
  limit?: number;
  nowMs?: number;
}): BuyAgainSuggestion[] {
  const {
    orders,
    cartProductIds = [],
    excludedProductIds = [],
    limit = 8,
    nowMs = Date.now(),
  } = params;

  const cartSet = new Set(cartProductIds);
  const excludeSet = new Set(excludedProductIds);
  const completedOrders = orders.filter((o) => o.status !== 'Cancelled');
  if (completedOrders.length === 0) return [];

  const historyByProd = new Map<
    string,
    { timestamps: number[]; quantities: number[] }
  >();

  completedOrders.forEach((order, idx) => {
    const ts = parseOrderTimestamp(order.date, (idx + 1) * 7);
    for (const item of order.items) {
      if (!historyByProd.has(item.productId)) {
        historyByProd.set(item.productId, { timestamps: [], quantities: [] });
      }
      const entry = historyByProd.get(item.productId)!;
      entry.timestamps.push(ts);
      entry.quantities.push(Math.max(1, item.quantity));
    }
  });

  const suggestions: BuyAgainSuggestion[] = [];

  for (const [pid, hist] of historyByProd.entries()) {
    if (cartSet.has(pid) || excludeSet.has(pid)) continue;
    const product = productMap.get(pid);
    if (!product || product.status !== 'active' || product.stock <= 0) continue;

    const sortedTs = [...hist.timestamps].sort((a, b) => b - a);
    const purchaseCount = sortedTs.length;
    const daysSinceLastPurchase = Number(
      Math.max(0, (nowMs - sortedTs[0]) / 86_400_000).toFixed(1)
    );

    // Avoid suggesting items purchased very recently (< 2 days ago) unless it is a repeat staple and only fallback exists
    const recentlyPurchasedGuard = daysSinceLastPurchase < 2;

    let avgDaysBetweenOrders = 10;
    let regularityScore = 0.5;
    if (sortedTs.length >= 2) {
      const gaps: number[] = [];
      for (let i = 0; i < sortedTs.length - 1; i++) {
        gaps.push(Math.max(1, (sortedTs[i] - sortedTs[i + 1]) / 86_400_000));
      }
      avgDaysBetweenOrders = Number(
        (gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1)
      );
      const mean = avgDaysBetweenOrders;
      const variance =
        gaps.reduce((s, g) => s + Math.pow(g - mean, 2), 0) / gaps.length;
      const cv = mean > 0 ? Math.sqrt(variance) / mean : 1;
      regularityScore = Number(Math.max(0.2, Math.min(1.0, 1 - cv * 0.5)).toFixed(3));
    }

    const typicalQuantity = Math.max(
      1,
      Math.round(hist.quantities.reduce((a, b) => a + b, 0) / hist.quantities.length)
    );

    const cycleRatio = daysSinceLastPurchase / Math.max(1, avgDaysBetweenOrders);
    const isDueSoon = !recentlyPurchasedGuard && cycleRatio >= 0.75;

    const score =
      (recentlyPurchasedGuard ? 0.15 : 1.0) *
      (0.45 * Math.min(1, purchaseCount / 4) +
        0.35 * Math.min(1.2, cycleRatio) +
        0.20 * regularityScore);

    // Gentle, truthful replenishment phrasing (never claims "you ran out")
    const gentleMessage =
      purchaseCount >= 2 && isDueSoon
        ? `You usually reorder this every ~${Math.round(avgDaysBetweenOrders)} days — ready to restock?`
        : purchaseCount >= 2
        ? `Ordered ${purchaseCount} times previously (typical qty: ${typicalQuantity}).`
        : `Purchased in a recent order — easy 1-tap reorder.`;

    const reasons: RecommendationReason[] = [
      {
        type: 'replenishment',
        message: gentleMessage,
        evidence: {
          purchaseCount,
          avgDaysBetweenOrders,
          daysSinceLastPurchase,
          typicalQuantity,
        },
      },
    ];

    suggestions.push({
      product,
      purchaseCount,
      avgDaysBetweenOrders,
      daysSinceLastPurchase,
      typicalQuantity,
      regularityScore,
      isDueSoon,
      score: Number(score.toFixed(4)),
      gentleMessage,
      reasons,
    });
  }

  return suggestions
    .filter((s) => !(s.daysSinceLastPurchase < 2 && suggestions.length > limit))
    .sort((a, b) => b.score - a.score || b.purchaseCount - a.purchaseCount)
    .slice(0, limit);
}
