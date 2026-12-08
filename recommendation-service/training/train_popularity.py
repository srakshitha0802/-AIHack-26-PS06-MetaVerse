"""Train global and category popularity baseline artifacts."""

from __future__ import annotations

import argparse
import json
import math
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List


def train_popularity_model(dataset: Dict[str, Any], version_id: str) -> Dict[str, Any]:
    products: Dict[str, Dict[str, Any]] = dataset["products"]
    train_orders: List[Dict[str, Any]] = dataset["train_orders"]

    order_counts: Counter[str] = Counter()
    qty_counts: Counter[str] = Counter()
    user_sets: Dict[str, set] = defaultdict(set)

    for order in train_orders:
        uid = str(order["user_id"])
        for item in order.get("items", []):
            pid = str(item["product_id"])
            order_counts[pid] += 1
            qty_counts[pid] += int(item.get("quantity", 1))
            user_sets[pid].add(uid)

    max_orders = max(order_counts.values(), default=1)
    global_ranking: List[Dict[str, Any]] = []
    by_category: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

    for pid, meta in products.items():
        oc = order_counts.get(pid, 0)
        uc = len(user_sets.get(pid, set()))
        # Log-scaled popularity prevents mega-sellers from completely drowning niche staples
        score = math.log1p(oc) / math.log1p(max_orders) if max_orders > 0 else 0.0
        entry = {
            "product_id": pid,
            "product_name": meta.get("name", pid),
            "category": meta.get("category", "General"),
            "order_count": oc,
            "unique_buyers": uc,
            "total_quantity": qty_counts.get(pid, 0),
            "score": round(score, 6),
        }
        global_ranking.append(entry)
        by_category[entry["category"]].append(entry)

    global_ranking.sort(key=lambda x: (-x["score"], -x["order_count"], x["product_id"]))
    for cat in by_category:
        by_category[cat].sort(key=lambda x: (-x["score"], -x["order_count"], x["product_id"]))

    return {
        "model_type": "popularity_baseline",
        "version_id": version_id,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset_source": dataset.get("dataset_source", "unknown"),
        "is_synthetic_dev": bool(dataset.get("is_synthetic_dev", False)),
        "global_ranking": global_ranking,
        "category_rankings": {k: v[:25] for k, v in by_category.items()},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train popularity baseline model.")
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/popularity"))
    parser.add_argument("--version", type=str, default="v1")
    args = parser.parse_args()

    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    artifact = train_popularity_model(dataset, args.version)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for fname in (f"popularity_{args.version}.json", "popularity_latest.json"):
        (args.output_dir / fname).write_text(json.dumps(artifact, indent=2), encoding="utf-8")
    print(f"[train_popularity] Saved popularity_{args.version}.json ({len(artifact['global_ranking'])} products)")


if __name__ == "__main__":
    main()
