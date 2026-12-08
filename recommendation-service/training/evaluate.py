"""Offline zero-leakage temporal evaluation comparing Popularity, ALS CF, Content-Based, and Hybrid models."""

from __future__ import annotations

import argparse
import json
import math
import time
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Dict, List, Set

from app.core.config import CONFIG


def _dot(a: List[float], b: List[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def _cosine(a: List[float], b: List[float]) -> float:
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return _dot(a, b) / (na * nb) if na > 0 and nb > 0 else 0.0


def _precision_at_k(recs: List[str], truth: Set[str], k: int) -> float:
    top = recs[:k]
    return sum(1 for r in top if r in truth) / max(k, 1)


def _recall_at_k(recs: List[str], truth: Set[str], k: int) -> float:
    if not truth:
        return 0.0
    top = recs[:k]
    return sum(1 for r in top if r in truth) / len(truth)


def _ndcg_at_k(recs: List[str], truth: Set[str], k: int) -> float:
    dcg = 0.0
    for idx, r in enumerate(recs[:k]):
        if r in truth:
            dcg += 1.0 / math.log2(idx + 2)
    idcg = sum(1.0 / math.log2(i + 2) for i in range(min(len(truth), k)))
    return dcg / idcg if idcg > 0 else 0.0


def _map_at_k(recs: List[str], truth: Set[str], k: int) -> float:
    if not truth:
        return 0.0
    hits = 0
    score = 0.0
    for idx, r in enumerate(recs[:k]):
        if r in truth:
            hits += 1
            score += hits / (idx + 1)
    return score / min(len(truth), k)


def evaluate_models(
    dataset: Dict[str, Any],
    popularity: Dict[str, Any],
    als: Dict[str, Any],
    content: Dict[str, Any],
    k: int = 10,
) -> Dict[str, Any]:
    test_orders: List[Dict[str, Any]] = dataset.get("test_orders", [])
    train_orders: List[Dict[str, Any]] = dataset.get("train_orders", [])
    products: Dict[str, Dict[str, Any]] = dataset.get("products", {})

    # Build per-user train history & category preference scores ONLY from train_orders
    user_train_cats: Dict[str, Dict[str, float]] = defaultdict(dict)
    user_train_items: Dict[str, Counter[str]] = defaultdict(Counter)
    user_orders_by_uid: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for o in train_orders:
        uid = str(o["user_id"])
        user_orders_by_uid[uid].append(o)
        for it in o.get("items", []):
            user_train_items[uid][str(it["product_id"])] += int(it.get("quantity", 1))

    for uid, orders in user_orders_by_uid.items():
        total_orders = max(len(orders), 1)
        cat_order_hits: Counter[str] = Counter()
        cat_qty: Counter[str] = Counter()
        total_qty = 0
        for o in orders:
            seen_cats = set()
            for it in o.get("items", []):
                pid = str(it["product_id"])
                cat = products.get(pid, {}).get("category", "General")
                seen_cats.add(cat)
                q = int(it.get("quantity", 1))
                cat_qty[cat] += q
                total_qty += q
            for cat in seen_cats:
                cat_order_hits[cat] += 1
        for cat in cat_order_hits:
            freq = cat_order_hits[cat] / total_orders
            qty_share = cat_qty[cat] / max(total_qty, 1)
            user_train_cats[uid][cat] = 0.45 * freq + 0.25 * qty_share + 0.30 * freq

    pop_order = [p["product_id"] for p in popularity.get("global_ranking", [])]
    pop_scores = {p["product_id"]: float(p.get("score", 0.0)) for p in popularity.get("global_ranking", [])}
    user_factors = als.get("user_factors", {})
    item_factors = als.get("item_factors", {})
    item_vectors = content.get("item_vectors", {})
    all_pids = list(products.keys())

    # Group ground-truth test items per user
    truth_by_user: Dict[str, Set[str]] = defaultdict(set)
    for o in test_orders:
        uid = str(o["user_id"])
        for it in o.get("items", []):
            truth_by_user[uid].add(str(it["product_id"]))

    model_names = ["popularity", "implicit_als", "content_based", "hybrid", "hybrid_mmr"]
    acc: Dict[str, Dict[str, List[float]]] = {
        m: {"p": [], "r": [], "ndcg": [], "map": [], "lat_ms": [], "div": []}
        for m in model_names
    }
    recommended_catalog: Dict[str, Set[str]] = {m: set() for m in model_names}

    for uid, truth in truth_by_user.items():
        if not truth:
            continue
        cat_prefs = user_train_cats.get(uid, {})
        u_vec = user_factors.get(uid)
        u_hist = user_train_items.get(uid, Counter())

        # User content centroid from training purchases
        centroid: List[float] = []
        if u_hist:
            dim = len(next(iter(item_vectors.values()), []))
            if dim > 0:
                centroid = [0.0] * dim
                total_w = 0.0
                for pid, cnt in u_hist.items():
                    v = item_vectors.get(pid)
                    if v:
                        w = math.log1p(cnt)
                        total_w += w
                        for d in range(dim):
                            centroid[d] += w * v[d]
                if total_w > 0:
                    centroid = [x / total_w for x in centroid]

        def record(name: str, recs: List[str], elapsed_ms: float) -> None:
            top_k = recs[:k]
            acc[name]["p"].append(_precision_at_k(top_k, truth, k))
            acc[name]["r"].append(_recall_at_k(top_k, truth, k))
            acc[name]["ndcg"].append(_ndcg_at_k(top_k, truth, k))
            acc[name]["map"].append(_map_at_k(top_k, truth, k))
            acc[name]["lat_ms"].append(elapsed_ms)
            unique_cats = len({products.get(pid, {}).get("category", "General") for pid in top_k})
            acc[name]["div"].append(unique_cats / max(len(top_k), 1))
            recommended_catalog[name].update(top_k)

        # 1. Popularity
        t0 = time.perf_counter()
        record("popularity", pop_order[:k], (time.perf_counter() - t0) * 1000.0)

        # 2. Implicit ALS
        t0 = time.perf_counter()
        if u_vec:
            als_ranked = sorted(
                all_pids,
                key=lambda pid: _dot(u_vec, item_factors[pid]) if pid in item_factors else -1e9,
                reverse=True,
            )
        else:
            als_ranked = pop_order
        record("implicit_als", als_ranked[:k], (time.perf_counter() - t0) * 1000.0)

        # 3. Content-Based
        t0 = time.perf_counter()
        if centroid:
            cb_ranked = sorted(
                all_pids,
                key=lambda pid: _cosine(centroid, item_vectors.get(pid, [])),
                reverse=True,
            )
        else:
            cb_ranked = pop_order
        record("content_based", cb_ranked[:k], (time.perf_counter() - t0) * 1000.0)

        # 4. Hybrid
        t0 = time.perf_counter()
        scored_hybrid = []
        for pid in all_pids:
            cf = (
                1.0 / (1.0 + math.exp(-max(min(_dot(u_vec, item_factors[pid]), 8.0), -8.0)))
                if (u_vec and pid in item_factors)
                else pop_scores.get(pid, 0.0)
            )
            cb = _cosine(centroid, item_vectors.get(pid, [])) if centroid else pop_scores.get(pid, 0.0)
            cat_s = cat_prefs.get(products.get(pid, {}).get("category", "General"), 0.0)
            score = CONFIG.weight_cf * cf + CONFIG.weight_cb * cb + CONFIG.weight_cat * cat_s
            scored_hybrid.append((pid, score))
        scored_hybrid.sort(key=lambda x: x[1], reverse=True)
        record("hybrid", [p for p, _ in scored_hybrid[:k]], (time.perf_counter() - t0) * 1000.0)

        # 5. Hybrid + MMR Diversity
        t0 = time.perf_counter()
        pool = scored_hybrid[: max(k * 3, 30)]
        chosen: List[str] = []
        while pool and len(chosen) < k:
            if not chosen:
                chosen.append(pool.pop(0)[0])
                continue
            best_i = 0
            best_v = -1e9
            for idx, (pid, sc) in enumerate(pool):
                max_sim = max(
                    (_cosine(item_vectors.get(pid, []), item_vectors.get(c, [])) for c in chosen),
                    default=0.0,
                )
                mmr = CONFIG.mmr_lambda * sc - (1.0 - CONFIG.mmr_lambda) * max_sim
                if mmr > best_v:
                    best_v = mmr
                    best_i = idx
            chosen.append(pool.pop(best_i)[0])
        record("hybrid_mmr", chosen, (time.perf_counter() - t0) * 1000.0)

    def _avg(xs: List[float]) -> float:
        return round(sum(xs) / len(xs), 4) if xs else 0.0

    summary = {}
    total_catalog = max(len(all_pids), 1)
    for m in model_names:
        summary[m] = {
            f"precision_at_{k}": _avg(acc[m]["p"]),
            f"recall_at_{k}": _avg(acc[m]["r"]),
            f"ndcg_at_{k}": _avg(acc[m]["ndcg"]),
            f"map_at_{k}": _avg(acc[m]["map"]),
            "catalog_coverage": round(len(recommended_catalog[m]) / total_catalog, 4),
            "category_diversity": _avg(acc[m]["div"]),
            "avg_latency_ms": _avg(acc[m]["lat_ms"]),
        }

    return {
        "dataset_source": dataset.get("dataset_source", "unknown"),
        "is_synthetic_dev": bool(dataset.get("is_synthetic_dev", False)),
        "evaluated_users": len(truth_by_user),
        "k": k,
        "models": summary,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate trained recommendation models.")
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--artifacts-dir", type=Path, default=Path("artifacts"))
    parser.add_argument("--version", type=str, default="latest")
    parser.add_argument("--k", type=int, default=10)
    parser.add_argument("--output", type=Path, default=Path("artifacts/evaluation_report.json"))
    args = parser.parse_args()

    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    pop = json.loads((args.artifacts_dir / "popularity" / f"popularity_{args.version}.json").read_text(encoding="utf-8"))
    als = json.loads((args.artifacts_dir / "collaborative" / f"als_{args.version}.json").read_text(encoding="utf-8"))
    content = json.loads((args.artifacts_dir / "content" / f"content_{args.version}.json").read_text(encoding="utf-8"))

    report = evaluate_models(dataset, pop, als, content, k=args.k)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
