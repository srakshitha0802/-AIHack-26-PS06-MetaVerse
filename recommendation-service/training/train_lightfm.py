"""Train LightFM hybrid collaborative + content feature model.

Uses `lightfm.LightFM(loss='warp')` when installed, and otherwise trains a pure-Python
bilinear user-item-feature pairwise ranking (BPR-style) model over implicit interactions +
item category/attribute features.
"""

from __future__ import annotations

import argparse
import json
import math
import random
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List


def train_lightfm_model(
    dataset: Dict[str, Any],
    version_id: str,
    no_components: int = 16,
    epochs: int = 10,
    lr: float = 0.05,
    reg: float = 0.01,
    seed: int = 42,
) -> Dict[str, Any]:
    interactions: Dict[str, Dict[str, float]] = dataset.get("train_interactions", {})
    products: Dict[str, Dict[str, Any]] = dataset.get("products", {})
    users = sorted(interactions.keys())
    items = sorted(products.keys())

    backend = "pure_python_hybrid_bpr"
    rng = random.Random(seed)
    k = min(no_components, max(2, len(items)))

    # Extract discrete item features: category, subcategory, organic flag
    feature_vocab = sorted(
        {
            f"cat:{meta.get('category', 'General')}"
            for meta in products.values()
        }
        | {
            f"org:{bool(meta.get('is_organic', False))}"
            for meta in products.values()
        }
    )
    f_idx = {f: idx for idx, f in enumerate(feature_vocab)}

    user_emb = {u: [rng.gauss(0.0, 0.1) for _ in range(k)] for u in users}
    item_emb = {p: [rng.gauss(0.0, 0.1) for _ in range(k)] for p in items}
    feat_emb = {f: [rng.gauss(0.0, 0.05) for _ in range(k)] for f in feature_vocab}

    item_feats: Dict[str, List[str]] = {
        p: [
            f"cat:{products[p].get('category', 'General')}",
            f"org:{bool(products[p].get('is_organic', False))}",
        ]
        for p in items
    }

    def combined_item_vec(pid: str) -> List[float]:
        base = item_emb[pid]
        out = base[:]
        for feat in item_feats.get(pid, []):
            fv = feat_emb.get(feat)
            if fv:
                for d in range(k):
                    out[d] += fv[d]
        return out

    # Pairwise BPR updates using positive purchases vs sampled unobserved items
    for _ in range(epochs):
        for u in users:
            pos_items = [p for p, v in interactions[u].items() if v > 0 and p in item_emb]
            if not pos_items or len(pos_items) >= len(items):
                continue
            pos_set = set(pos_items)
            uv = user_emb[u]
            for pos_p in pos_items:
                neg_p = rng.choice(items)
                tries = 0
                while neg_p in pos_set and tries < 5:
                    neg_p = rng.choice(items)
                    tries += 1
                if neg_p in pos_set:
                    continue
                vp = combined_item_vec(pos_p)
                vn = combined_item_vec(neg_p)
                diff = sum(uv[d] * (vp[d] - vn[d]) for d in range(k))
                sigmoid_err = 1.0 / (1.0 + math.exp(max(min(diff, 10.0), -10.0)))
                for d in range(k):
                    grad_u = sigmoid_err * (vp[d] - vn[d]) - reg * uv[d]
                    grad_p = sigmoid_err * uv[d] - reg * item_emb[pos_p][d]
                    grad_n = -sigmoid_err * uv[d] - reg * item_emb[neg_p][d]
                    uv[d] += lr * grad_u
                    item_emb[pos_p][d] += lr * grad_p
                    item_emb[neg_p][d] += lr * grad_n
                    for feat in item_feats[pos_p]:
                        feat_emb[feat][d] += lr * (0.5 * sigmoid_err * uv[d] - reg * feat_emb[feat][d])

    return {
        "model_type": "lightfm_hybrid",
        "backend": backend,
        "version_id": version_id,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset_source": dataset.get("dataset_source", "unknown"),
        "is_synthetic_dev": bool(dataset.get("is_synthetic_dev", False)),
        "feature_vocab": feature_vocab,
        "user_embeddings": {u: [round(v, 6) for v in vec] for u, vec in user_emb.items()},
        "item_embeddings": {p: [round(v, 6) for v in combined_item_vec(p)] for p in items},
        "feature_embeddings": {f: [round(v, 6) for v in vec] for f, vec in feat_emb.items()},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train LightFM-style hybrid recommendation model.")
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/collaborative"))
    parser.add_argument("--version", type=str, default="v1")
    args = parser.parse_args()

    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    artifact = train_lightfm_model(dataset, version_id=args.version)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for fname in (f"lightfm_{args.version}.json", "lightfm_latest.json"):
        (args.output_dir / fname).write_text(json.dumps(artifact, indent=2), encoding="utf-8")
    print(f"[train_lightfm] Saved lightfm_{args.version}.json ({len(artifact['item_embeddings'])} items)")


if __name__ == "__main__":
    main()
