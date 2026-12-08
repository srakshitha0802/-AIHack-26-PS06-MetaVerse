import {
  CategoryPreferenceScore,
  GroceryCategory,
  RecommendationItem,
  RefreshSessionState,
} from '../types';

export interface ExplorationSplitConfig {
  strong: number;
  related: number;
  discovery: number;
}

export const DEFAULT_EXPLORATION_SPLIT: ExplorationSplitConfig = {
  strong: 0.70,
  related: 0.20,
  discovery: 0.10,
};

/**
 * Controlled Refresh & Session Rotation Engine:
 * - Preserves customer's preference-ordered category hierarchy across refreshes
 * - Rotates displayed products deterministically inside each category & main shelf
 * - Enforces configurable 70% strong match / 20% related / 10% discovery split
 * - Tracks session impressions & exposure counts to prevent stale duplicates
 * - NEVER triggers model retraining or mutates underlying customer preferences
 */
export function createRefreshSession(
  userId: string,
  categoryPreferences: CategoryPreferenceScore[],
  splitConfig: ExplorationSplitConfig = DEFAULT_EXPLORATION_SPLIT
): RefreshSessionState {
  const orderedCategories = categoryPreferences.map((c) => c.category);
  return {
    sessionId: `sess_${userId}_${Date.now()}`,
    userId,
    refreshCount: 0,
    categoryOrder: orderedCategories,
    shownProductIds: [],
    exposureCounts: {},
    splitConfig,
    lastRefreshedAt: new Date().toISOString(),
  };
}

export function advanceRefreshSession(
  prev: RefreshSessionState,
  newlyDisplayedProductIds: string[],
  stableCategoryPreferences: CategoryPreferenceScore[]
): RefreshSessionState {
  const nextExposure: Record<string, number> = { ...prev.exposureCounts };
  const shownSet = new Set(prev.shownProductIds);

  for (const pid of newlyDisplayedProductIds) {
    nextExposure[pid] = (nextExposure[pid] || 0) + 1;
    shownSet.add(pid);
  }

  // Keep category hierarchy strictly stable (ordered by underlying preference scores, not scrambled on refresh)
  const stableOrder =
    prev.categoryOrder.length > 0
      ? prev.categoryOrder
      : stableCategoryPreferences.map((c) => c.category);

  return {
    ...prev,
    refreshCount: prev.refreshCount + 1,
    categoryOrder: stableOrder,
    shownProductIds: Array.from(shownSet).slice(-120),
    exposureCounts: nextExposure,
    lastRefreshedAt: new Date().toISOString(),
  };
}

/**
 * Rotates a scored candidate list for the "Recommended for You" shelf using:
 * - 70% strong preference matches (top tier)
 * - 20% related category / attribute matches (mid tier)
 * - 10% fresh discovery items (new products / unexplored aisles)
 * while applying exposure decay so clicking "Refresh Picks" produces fresh, non-repetitive items.
 */
export function applyControlledRefreshRotation(params: {
  candidates: RecommendationItem[];
  session: RefreshSessionState;
  limit: number;
  excludeIds?: Set<string>;
}): RecommendationItem[] {
  const { candidates, session, limit, excludeIds = new Set() } = params;
  const available = candidates.filter((c) => !excludeIds.has(c.product.id));
  if (available.length <= limit && session.refreshCount === 0) {
    return available.slice(0, limit);
  }

  const split = session.splitConfig || DEFAULT_EXPLORATION_SPLIT;
  const strongSlots = Math.max(1, Math.round(limit * split.strong));
  const relatedSlots = Math.max(0, Math.round(limit * split.related));
  const discoverySlots = Math.max(0, limit - strongSlots - relatedSlots);

  // Apply deterministic exposure penalty + rotation offset so repeated items step back gracefully
  const withExposurePenalty = available.map((item, idx) => {
    const exposures = session.exposureCounts[item.product.id] || 0;
    const penalty = exposures * 0.22;
    const rotationJitter =
      ((idx + session.refreshCount * 7) % Math.max(3, available.length)) * 0.002;
    return {
      item,
      exposures,
      adjustedScore: item.hybridScore - penalty - rotationJitter,
    };
  });

  // Partition into strong (top 40% by original score), related (middle 40%), discovery (new products or remaining)
  const strongCutoff = Math.max(strongSlots * 2, Math.ceil(available.length * 0.4));
  const relatedCutoff = Math.max(strongCutoff + relatedSlots * 2, Math.ceil(available.length * 0.8));

  const strongPool = withExposurePenalty
    .slice(0, strongCutoff)
    .sort((a, b) => a.exposures - b.exposures || b.adjustedScore - a.adjustedScore);
  const relatedPool = withExposurePenalty
    .slice(strongCutoff, relatedCutoff)
    .sort((a, b) => a.exposures - b.exposures || b.adjustedScore - a.adjustedScore);
  const discoveryPool = withExposurePenalty
    .filter((x, i) => i >= relatedCutoff || x.item.product.isNewProduct)
    .sort((a, b) => {
      const newA = a.item.product.isNewProduct ? 1 : 0;
      const newB = b.item.product.isNewProduct ? 1 : 0;
      return a.exposures - b.exposures || newB - newA || b.adjustedScore - a.adjustedScore;
    });

  const picked: RecommendationItem[] = [];
  const usedIds = new Set<string>();

  const takeFrom = (pool: typeof withExposurePenalty, count: number) => {
    let taken = 0;
    for (const entry of pool) {
      if (taken >= count || picked.length >= limit) break;
      if (usedIds.has(entry.item.product.id)) continue;
      usedIds.add(entry.item.product.id);
      picked.push(entry.item);
      taken += 1;
    }
  };

  takeFrom(strongPool, strongSlots);
  takeFrom(relatedPool, relatedSlots);
  takeFrom(discoveryPool, discoverySlots);

  // Fill any remaining slots if a bucket was small
  if (picked.length < limit) {
    takeFrom(withExposurePenalty.sort((a, b) => a.exposures - b.exposures || b.adjustedScore - a.adjustedScore), limit - picked.length);
  }

  return picked;
}

/**
 * Deterministically rotates products INSIDE a single favourite category row across refreshes
 * while preserving the category itself in its stable preference-ranked position.
 */
export function rotateCategoryProducts(params: {
  category: GroceryCategory;
  candidates: RecommendationItem[];
  session: RefreshSessionState;
  perCategoryLimit: number;
  excludeIds?: Set<string>;
}): RecommendationItem[] {
  const { category, candidates, session, perCategoryLimit, excludeIds = new Set() } = params;
  const inCat = candidates.filter(
    (c) => c.product.category === category && !excludeIds.has(c.product.id)
  );
  if (inCat.length <= perCategoryLimit) return inCat;

  const ranked = [...inCat].sort((a, b) => {
    const expA = session.exposureCounts[a.product.id] || 0;
    const expB = session.exposureCounts[b.product.id] || 0;
    if (expA !== expB) return expA - expB;
    return b.hybridScore - a.hybridScore;
  });

  // Apply deterministic cyclic offset among equal-exposure items on refresh
  const offset = (session.refreshCount * perCategoryLimit) % ranked.length;
  const rotated = [...ranked.slice(offset), ...ranked.slice(0, offset)];
  return rotated.slice(0, perCategoryLimit);
}
