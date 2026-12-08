"""Runtime recommendation serving engine backed by saved model artifacts."""

from __future__ import annotations

import math
import time
from typing import Any, Dict, List, Optional, Tuple

from app.core.config import CONFIG
from app.models.artifacts import ArtifactStore
from app.schemas.recommendation import ExplainableRecommendation, RecommendationReason


def _dot(a: List[float], b: List[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def _cosine(a: List[float], b: List[float]) -> float:
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    return _dot(a, b) / (na * nb)


class RecommendationServingEngine:
    """Loads persisted artifacts and serves hybrid, FBT, category, and explainable recommendations."""

    def __init__(self, store: Optional[ArtifactStore] = None) -> None:
        self.store = store or ArtifactStore()
        self.cache: Dict[str, Tuple[float, Any]] = {}
        self.cache_hits = 0
        self.cache_misses = 0
        self._reload_active_artifacts()

    def _reload_active_artifacts(self) -> None:
        version = self.store.get_active_version() or "latest"
        self.model_version = version
        self.popularity = self.store.load_artifact("popularity", f"popularity_{version}.json") or self.store.load_artifact("popularity", "popularity_latest.json") or {}
        self.als = self.store.load_artifact("collaborative", f"als_{version}.json") or self.store.load_artifact("collaborative", "als_latest.json") or {}
        self.content = self.store.load_artifact("content", f"content_{version}.json") or self.store.load_artifact("content", "content_latest.json") or {}
        self.associations = self.store.load_artifact("associations", f"rules_{version}.json") or self.store.load_artifact("associations", "rules_latest.json") or {}

    def reload(self) -> str:
        self.cache.clear()
        self._reload_active_artifacts()
        return self.model_version

    def _get_cached(self, key: str) -> Optional[Any]:
        entry = self.cache.get(key)
        if not entry:
            self.cache_misses += 1
            return None
        expires_at, val = entry
        if time.time() > expires_at:
            del self.cache[key]
            self.cache_misses += 1
            return None
        self.cache_hits += 1
        return val

    def _set_cached(self, key: str, value: Any) -> None:
        self.cache[key] = (time.time() + CONFIG.cache_ttl_seconds, value)

    def get_popular(self, limit: int = 12, category: Optional[str] = None) -> List[Dict[str, Any]]:
        cache_key = f"popular:{category or 'all'}:{limit}"
        cached = self._get_cached(cache_key)
        if cached is not None:
            return cached

        ranked = self.popularity.get("global_ranking", [])
        if category:
            ranked = [item for item in ranked if item.get("category") == category]

        results = []
        for item in ranked[:limit]:
            rec = ExplainableRecommendation(
                product_id=item["product_id"],
                product_name=item.get("product_name", item["product_id"]),
                score=float(item.get("score", 0.0)),
                recommendation_type="popular",
                contributing_signals={"popularity": float(item.get("score", 0.0))},
                reasons=[
                    RecommendationReason(
                        type="popularity",
                        message=f"Popular choice in {item.get('category', 'FreshCart')} based on storewide orders.",
                        evidence={"order_count": item.get("order_count", 0)},
                    )
                ],
                model_version=self.model_version,
                context="popular",
            )
            results.append(rec.to_dict())

        self._set_cached(cache_key, results)
        return results

    def get_fbt(self, product_ids: List[str], limit: int = 8) -> List[Dict[str, Any]]:
        seed_set = set(product_ids)
        rules = self.associations.get("rules", [])
        candidates: Dict[str, Dict[str, Any]] = {}

        for rule in rules:
            antecedents = set(rule.get("antecedents", []))
            if not antecedents or not antecedents.issubset(seed_set):
                continue
            for consequent in rule.get("consequents", []):
                if consequent in seed_set:
                    continue
                score = float(rule.get("confidence", 0.0)) * min(float(rule.get("lift", 1.0)), 4.0) / 4.0
                existing = candidates.get(consequent)
                if not existing or score > existing["score"]:
                    candidates[consequent] = {
                        "product_id": consequent,
                        "product_name": rule.get("consequent_names", {}).get(consequent, consequent),
                        "score": score,
                        "support": float(rule.get("support", 0.0)),
                        "confidence": float(rule.get("confidence", 0.0)),
                        "lift": float(rule.get("lift", 1.0)),
                        "matched_antecedents": list(antecedents),
                    }

        sorted_items = sorted(candidates.values(), key=lambda x: x["score"], reverse=True)[:limit]
        return [
            ExplainableRecommendation(
                product_id=item["product_id"],
                product_name=item["product_name"],
                score=item["score"],
                recommendation_type="frequently_bought_together",
                contributing_signals={
                    "confidence": item["confidence"],
                    "lift": min(item["lift"] / 4.0, 1.0),
                    "support": item["support"],
                },
                reasons=[
                    RecommendationReason(
                        type="frequently_bought_together",
                        message=f"Frequently bought together with items in your basket (confidence {round(item['confidence'] * 100)}%, lift {item['lift']:.2f}x).",
                        evidence={
                            "support": round(item["support"], 4),
                            "confidence": round(item["confidence"], 4),
                            "lift": round(item["lift"], 2),
                        },
                    )
                ],
                model_version=self.model_version,
                context="basket_fbt",
            ).to_dict()
            for item in sorted_items
        ]

    def get_hybrid_for_user(
        self,
        user_id: str,
        category_scores: Optional[Dict[str, float]] = None,
        exclude_ids: Optional[List[str]] = None,
        limit: int = 12,
    ) -> List[Dict[str, Any]]:
        excluded = set(exclude_ids or [])
        cat_prefs = category_scores or {}

        user_factors: Dict[str, List[float]] = self.als.get("user_factors", {})
        item_factors: Dict[str, List[float]] = self.als.get("item_factors", {})
        item_vectors: Dict[str, List[float]] = self.content.get("item_vectors", {})
        catalog_meta: Dict[str, Dict[str, Any]] = self.content.get("item_metadata", {})

        u_vec = user_factors.get(user_id)
        is_cold_start = u_vec is None

        # Build simple user content centroid from top ALS items if user vector exists
        candidates: List[Dict[str, Any]] = []
        pop_map = {p["product_id"]: float(p.get("score", 0.0)) for p in self.popularity.get("global_ranking", [])}

        for pid, meta in catalog_meta.items():
            if pid in excluded or not meta.get("in_stock", True):
                continue

            cf_score = 0.0
            if u_vec is not None and pid in item_factors:
                raw_dot = _dot(u_vec, item_factors[pid])
                cf_score = 1.0 / (1.0 + math.exp(-max(min(raw_dot, 8.0), -8.0)))

            cat_score = float(cat_prefs.get(meta.get("category", ""), 0.0))
            pop_score = pop_map.get(pid, 0.2)

            cb_score = 0.0
            if pid in item_vectors:
                # Attribute-affinity score using category preference & normalized popularity prior
                cb_score = min(1.0, 0.65 * cat_score + 0.35 * pop_score)

            if is_cold_start:
                final_score = 0.60 * pop_score + 0.40 * cat_score
                rec_type = "cold_start"
            else:
                final_score = (
                    CONFIG.weight_cf * cf_score
                    + CONFIG.weight_cb * cb_score
                    + CONFIG.weight_cat * cat_score
                )
                rec_type = "hybrid"

            reasons: List[RecommendationReason] = []
            if cf_score > 0.55:
                reasons.append(
                    RecommendationReason(
                        type="collaborative_filtering",
                        message="Shoppers with similar basket patterns frequently buy this product.",
                    )
                )
            if cat_score > 0.35:
                reasons.append(
                    RecommendationReason(
                        type="category_preference",
                        message=f"Matches your preference for {meta.get('category', 'this category')}.",
                    )
                )
            if not reasons:
                reasons.append(
                    RecommendationReason(
                        type="popularity",
                        message=f"Top-rated choice in {meta.get('category', 'FreshCart')}.",
                    )
                )

            candidates.append(
                {
                    "pid": pid,
                    "name": meta.get("name", pid),
                    "category": meta.get("category", "General"),
                    "score": final_score,
                    "rec_type": rec_type,
                    "signals": {
                        "collaborative_filtering": cf_score,
                        "content_based": cb_score,
                        "category_preference": cat_score,
                        "popularity": pop_score,
                    },
                    "reasons": reasons,
                }
            )

        # Maximal Marginal Relevance (MMR) diversity reranking
        candidates.sort(key=lambda x: x["score"], reverse=True)
        selected: List[Dict[str, Any]] = []
        pool = candidates[: max(limit * 4, 40)]

        while pool and len(selected) < limit:
            if not selected:
                selected.append(pool.pop(0))
                continue
            best_idx = 0
            best_mmr = -1e9
            for idx, cand in enumerate(pool):
                c_vec = item_vectors.get(cand["pid"], [])
                max_sim = 0.0
                for sel in selected:
                    s_vec = item_vectors.get(sel["pid"], [])
                    sim = _cosine(c_vec, s_vec) if c_vec and s_vec else (1.0 if cand["category"] == sel["category"] else 0.0)
                    if sim > max_sim:
                        max_sim = sim
                mmr_val = CONFIG.mmr_lambda * cand["score"] - (1.0 - CONFIG.mmr_lambda) * max_sim
                if mmr_val > best_mmr:
                    best_mmr = mmr_val
                    best_idx = idx
            selected.append(pool.pop(best_idx))

        return [
            ExplainableRecommendation(
                product_id=item["pid"],
                product_name=item["name"],
                score=item["score"],
                recommendation_type=item["rec_type"],
                contributing_signals=item["signals"],
                reasons=item["reasons"],
                model_version=self.model_version,
                context="home_personalised",
            ).to_dict()
            for item in selected
        ]
