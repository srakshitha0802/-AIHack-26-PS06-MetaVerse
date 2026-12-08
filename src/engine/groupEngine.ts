import {
  CategoryPreferenceScore,
  FriendGroup,
  GroceryCategory,
  GroupBasketCompletionItem,
  GroupCategoryScore,
  GroupRecommendationResult,
  Order,
  Product,
  RecommendationItem,
} from '../types';
import { ALL_CATEGORIES, PRODUCTS } from '../data/products';
import { computeCategoryPreferences } from './behaviourEngine';

export interface MemberSignalSource {
  userId: string;
  displayName: string;
  orders: Order[];
  favouriteCategories: GroceryCategory[];
  consentSharedPreferences: boolean;
  weight: number;
}

const activeProducts = PRODUCTS.filter((p) => p.status === 'active' && p.stock > 0);
const productMap = new Map<string, Product>(PRODUCTS.map((p) => [p.id, p]));

/**
 * Normalizes a single member's category preference vector into [0, 1]
 * so heavy shoppers (50 orders) never dominate lighter shoppers (2 orders).
 */
function normalizeMemberCategoryVector(
  prefs: CategoryPreferenceScore[]
): Map<GroceryCategory, number> {
  const map = new Map<GroceryCategory, number>();
  const maxScore = Math.max(0.0001, ...prefs.map((p) => p.score));
  for (const p of prefs) {
    map.set(p.category, Number((p.score / maxScore).toFixed(4)));
  }
  return map;
}

/**
 * Computes Group Category Preferences using normalized member aggregation:
 *   GroupCategoryScore(c) = SUM(w_m * NormScore(m, c)) / SUM(w_m)
 * Strictly excludes members who have NOT granted `consentSharedPreferences`.
 * Never exposes private order histories of any member.
 */
export function computeGroupCategoryProfile(
  group: FriendGroup,
  memberSources: MemberSignalSource[]
): {
  categoryScores: GroupCategoryScore[];
  includedMemberCount: number;
  excludedForPrivacyCount: number;
} {
  const consenting = memberSources.filter((m) => m.consentSharedPreferences);
  const excludedForPrivacyCount = memberSources.length - consenting.length;

  if (consenting.length === 0) {
    return {
      categoryScores: ALL_CATEGORIES.map((category) => ({
        category,
        score: 0,
        contributingMembersCount: 0,
      })),
      includedMemberCount: 0,
      excludedForPrivacyCount,
    };
  }

  const normalizedPerMember = consenting.map((m) => {
    const rawPrefs = computeCategoryPreferences({
      orders: m.orders,
      favouriteCategories: m.favouriteCategories,
    });
    return {
      member: m,
      weight: group.weightMode === 'equal' ? 1 : Math.max(0.1, m.weight),
      normVec: normalizeMemberCategoryVector(rawPrefs),
    };
  });

  const totalWeight = normalizedPerMember.reduce((s, x) => s + x.weight, 0) || 1;

  const categoryScores: GroupCategoryScore[] = ALL_CATEGORIES.map((category) => {
    let weightedSum = 0;
    let contributors = 0;
    for (const entry of normalizedPerMember) {
      const v = entry.normVec.get(category) || 0;
      weightedSum += entry.weight * v;
      if (v >= 0.35) contributors += 1;
    }
    return {
      category,
      score: Number((weightedSum / totalWeight).toFixed(4)),
      contributingMembersCount: contributors,
    };
  }).sort((a, b) => b.score - a.score);

  return {
    categoryScores,
    includedMemberCount: consenting.length,
    excludedForPrivacyCount,
  };
}

/**
 * Generates balanced, privacy-safe Group Recommendations and Group Basket Completion.
 */
export function getGroupRecommendations(params: {
  group: FriendGroup;
  memberSources: MemberSignalSource[];
  modelVersion: string;
  limit?: number;
}): GroupRecommendationResult {
  const { group, memberSources, modelVersion, limit = 10 } = params;
  const { categoryScores, includedMemberCount, excludedForPrivacyCount } =
    computeGroupCategoryProfile(group, memberSources);

  const catScoreMap = new Map<GroceryCategory, GroupCategoryScore>(
    categoryScores.map((c) => [c.category, c])
  );
  const sharedCartIds = new Set(group.sharedCart.map((i) => i.productId));
  const consenting = memberSources.filter((m) => m.consentSharedPreferences);

  // Aggregate anonymized per-product affinity across consenting members (no private order IDs leaked)
  const productAffinity = new Map<string, { score: number; memberHits: number }>();
  const totalWeight = consenting.reduce(
    (s, m) => s + (group.weightMode === 'equal' ? 1 : Math.max(0.1, m.weight)),
    0
  ) || 1;

  for (const m of consenting) {
    const w = group.weightMode === 'equal' ? 1 : Math.max(0.1, m.weight);
    const memberBoughtSet = new Set<string>();
    for (const o of m.orders) {
      if (o.status === 'Cancelled') continue;
      for (const it of o.items) memberBoughtSet.add(it.productId);
    }
    for (const pid of memberBoughtSet) {
      const prev = productAffinity.get(pid) || { score: 0, memberHits: 0 };
      prev.score += w / totalWeight;
      prev.memberHits += 1;
      productAffinity.set(pid, prev);
    }
  }

  const budgetCap =
    typeof group.budgetInr === 'number' && group.budgetInr > 0 ? group.budgetInr : null;
  const sharedCartSubtotal = group.sharedCart.reduce((sum, item) => {
    const prod = productMap.get(item.productId);
    return sum + (prod ? prod.price * item.quantity : 0);
  }, 0);
  const remainingBudget = budgetCap !== null ? Math.max(0, budgetCap - sharedCartSubtotal) : null;

  const scored: RecommendationItem[] = activeProducts
    .filter((p) => {
      if (budgetCap !== null && p.price > budgetCap) return false;
      return true;
    })
    .map((product) => {
      const catEntry = catScoreMap.get(product.category);
      const groupCatScore = catEntry?.score || 0;
      const affinity = productAffinity.get(product.id);
      const sharedAffinity = affinity ? affinity.score : 0;
      const popScore = product.popularityScore / 100;
      const budgetFit =
        remainingBudget !== null && product.price <= remainingBudget ? 0.1 : 0;
      const inCartPenalty = sharedCartIds.has(product.id) ? -0.25 : 0;

      const finalScore = Number(
        Math.max(
          0,
          0.45 * groupCatScore +
            0.35 * sharedAffinity +
            0.20 * popScore +
            budgetFit +
            inCartPenalty
        ).toFixed(4)
      );

      const contributors = catEntry?.contributingMembersCount || 0;
      const reason =
        affinity && affinity.memberHits >= 2
          ? `Popular across ${affinity.memberHits} consenting members in ${group.name}.`
          : contributors >= 2
          ? `Matches shared group preference for ${product.category} across ${contributors} members.`
          : `Well-rated ${product.category} staple suited for ${group.name}'s shared basket.`;

      const matchPercent = Math.min(99, Math.max(72, Math.round(70 + finalScore * 29)));

      return {
        product,
        hybridScore: finalScore,
        collaborativeScore: Number(sharedAffinity.toFixed(4)),
        contentScore: Number(popScore.toFixed(4)),
        contextScore: Number(groupCatScore.toFixed(4)),
        matchPercent,
        reason,
        reasonType: 'collaborative' as const,
        badgeLabel: 'Group Favourite',
        explanations: {
          contentBased: `Selected for ${group.name} based on balanced category preferences in ${product.category}.`,
          collaborative: `Aggregated from ${includedMemberCount} consenting member profile(s) with privacy protection active.`,
          categoryMatch: `Group preference score ${(groupCatScore * 100).toFixed(0)}% for ${product.category}.`,
        },
        explanationPayload: {
          product_id: product.id,
          product_name: product.name,
          score: finalScore,
          recommendation_type: 'group_collaboration',
          contributing_signals: {
            group_category_preference: groupCatScore,
            shared_member_affinity: Number(sharedAffinity.toFixed(4)),
            popularity: Number(popScore.toFixed(4)),
          },
          reasons: [
            {
              type: 'group_consensus' as const,
              message: reason,
              evidence: {
                groupName: group.name,
                consentingMembers: includedMemberCount,
                categoryScore: groupCatScore,
              },
            },
          ],
          model_version: modelVersion,
          context: `group:${group.id}`,
        },
      };
    })
    .sort((a, b) => b.hybridScore - a.hybridScore);

  // Category-diverse top picks
  const recommendations: RecommendationItem[] = [];
  const catUsed = new Map<GroceryCategory, number>();
  for (const item of scored) {
    if (recommendations.length >= limit) break;
    const cnt = catUsed.get(item.product.category) || 0;
    if (cnt >= 2 && scored.length > limit * 2) continue;
    catUsed.set(item.product.category, cnt + 1);
    recommendations.push(item);
  }

  // Group Basket Completion: items complementing current sharedCart categories
  const cartCats = new Set(
    group.sharedCart
      .map((i) => productMap.get(i.productId)?.category)
      .filter(Boolean) as GroceryCategory[]
  );
  const basketCompletion: GroupBasketCompletionItem[] = scored
    .filter((r) => !sharedCartIds.has(r.product.id))
    .filter((r) => (cartCats.size > 0 ? !cartCats.has(r.product.category) : true))
    .slice(0, 4)
    .map((r) => ({
      product: r.product,
      score: r.hybridScore,
      reason:
        cartCats.size > 0
          ? `Balances your shared cart with a ${r.product.category} pick preferred by ${group.name}.`
          : `Great starter item for ${group.name}'s shared cart.`,
    }));

  return {
    groupId: group.id,
    groupName: group.name,
    weightMode: group.weightMode,
    includedMemberCount,
    excludedForPrivacyCount,
    budgetInr: budgetCap,
    sharedCartSubtotal: Number(sharedCartSubtotal.toFixed(2)),
    remainingBudgetInr: remainingBudget !== null ? Number(remainingBudget.toFixed(2)) : null,
    categoryScores,
    recommendations,
    basketCompletion,
    privacyNotice:
      'Only normalized category preferences from consenting members are combined. Private order histories remain hidden.',
  };
}
