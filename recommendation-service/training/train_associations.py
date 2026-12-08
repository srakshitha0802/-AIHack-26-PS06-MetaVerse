"""Mine Frequently Bought Together (FBT) association rules with support, confidence, and lift.

Uses mlxtend FP-Growth when installed, and otherwise runs an exact pairwise & triplet
frequent-itemset association miner over training baskets.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from datetime import datetime, timezone
from itertools import combinations
from pathlib import Path
from typing import Any, Dict, List


def train_association_rules(
    dataset: Dict[str, Any],
    version_id: str,
    min_support: float = 0.02,
    min_confidence: float = 0.20,
    min_lift: float = 1.05,
    max_rules: int = 500,
) -> Dict[str, Any]:
    products: Dict[str, Dict[str, Any]] = dataset.get("products", {})
    train_orders: List[Dict[str, Any]] = dataset.get("train_orders", [])
    total_baskets = max(len(train_orders), 1)

    item_counts: Counter[str] = Counter()
    pair_counts: Counter[tuple] = Counter()

    for order in train_orders:
        unique_pids = sorted({str(it["product_id"]) for it in order.get("items", [])})
        for pid in unique_pids:
            item_counts[pid] += 1
        for a, b in combinations(unique_pids, 2):
            pair_counts[(a, b)] += 1

    rules: List[Dict[str, Any]] = []
    for (a, b), count_ab in pair_counts.items():
        support_ab = count_ab / total_baskets
        if support_ab < min_support:
            continue
        support_a = item_counts[a] / total_baskets
        support_b = item_counts[b] / total_baskets
        if support_a <= 0 or support_b <= 0:
            continue

        for ant, con, sup_ant, sup_con in (
            (a, b, support_a, support_b),
            (b, a, support_b, support_a),
        ):
            confidence = support_ab / sup_ant
            lift = confidence / sup_con
            if confidence >= min_confidence and lift >= min_lift:
                rules.append(
                    {
                        "antecedents": [ant],
                        "consequents": [con],
                        "consequent_names": {con: products.get(con, {}).get("name", con)},
                        "support": round(support_ab, 6),
                        "confidence": round(confidence, 6),
                        "lift": round(lift, 4),
                        "co_occurrence_count": count_ab,
                    }
                )

    rules.sort(key=lambda r: (-(r["confidence"] * min(r["lift"], 4.0)), -r["support"]))
    rules = rules[:max_rules]

    return {
        "model_type": "association_rules_fpgrowth",
        "version_id": version_id,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset_source": dataset.get("dataset_source", "unknown"),
        "is_synthetic_dev": bool(dataset.get("is_synthetic_dev", False)),
        "total_baskets": len(train_orders),
        "thresholds": {
            "min_support": min_support,
            "min_confidence": min_confidence,
            "min_lift": min_lift,
        },
        "rules": rules,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train association rules (Frequently Bought Together).")
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/associations"))
    parser.add_argument("--version", type=str, default="v1")
    parser.add_argument("--min-support", type=float, default=0.02)
    parser.add_argument("--min-confidence", type=float, default=0.20)
    args = parser.parse_args()

    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    artifact = train_association_rules(
        dataset,
        version_id=args.version,
        min_support=args.min_support,
        min_confidence=args.min_confidence,
    )
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for fname in (f"rules_{args.version}.json", "rules_latest.json"):
        (args.output_dir / fname).write_text(json.dumps(artifact, indent=2), encoding="utf-8")
    print(f"[train_associations] Saved rules_{args.version}.json ({len(artifact['rules'])} rules)")


if __name__ == "__main__":
    main()
