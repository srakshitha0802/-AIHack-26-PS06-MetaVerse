"""Train Content-Based product representation vectors (TF-IDF + structured attributes)."""

from __future__ import annotations

import argparse
import json
import math
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List


TOKEN_RE = re.compile(r"[a-z0-9]+")


def _tokenize(meta: Dict[str, Any]) -> List[str]:
    parts = [
        str(meta.get("name", "")),
        str(meta.get("category", "")),
        str(meta.get("subcategory", "")),
        str(meta.get("brand", "")),
        " ".join(str(t) for t in meta.get("tags", [])),
    ]
    tokens = TOKEN_RE.findall(" ".join(parts).lower())
    # Boost category and brand signals
    cat_tok = f"cat_{re.sub(r'[^a-z0-9]+', '_', str(meta.get('category', '')).lower()).strip('_')}"
    brand_tok = f"brand_{re.sub(r'[^a-z0-9]+', '_', str(meta.get('brand', '')).lower()).strip('_')}"
    tokens.extend([cat_tok, cat_tok, brand_tok])
    if meta.get("is_organic"):
        tokens.append("attr_organic")
    return tokens


def train_content_model(dataset: Dict[str, Any], version_id: str, max_vocab: int = 256) -> Dict[str, Any]:
    products: Dict[str, Dict[str, Any]] = dataset.get("products", {})
    doc_tokens: Dict[str, List[str]] = {pid: _tokenize(meta) for pid, meta in products.items()}
    num_docs = max(len(doc_tokens), 1)

    df: Counter[str] = Counter()
    for toks in doc_tokens.values():
        for tok in set(toks):
            df[tok] += 1

    vocab = [tok for tok, _ in df.most_common(max_vocab)]
    v_idx = {tok: i for i, tok in enumerate(vocab)}
    idf = {tok: math.log((1.0 + num_docs) / (1.0 + df[tok])) + 1.0 for tok in vocab}

    prices = [float(m.get("price", 0.0) or 0.0) for m in products.values()]
    max_price = max(prices, default=1.0) or 1.0

    item_vectors: Dict[str, List[float]] = {}
    item_metadata: Dict[str, Dict[str, Any]] = {}

    for pid, meta in products.items():
        tf = Counter(doc_tokens[pid])
        vec = [0.0] * (len(vocab) + 2)
        for tok, cnt in tf.items():
            idx = v_idx.get(tok)
            if idx is not None:
                vec[idx] = (1.0 + math.log(cnt)) * idf[tok]
        # Append normalized price band & organic flag
        vec[-2] = float(meta.get("price", 0.0) or 0.0) / max_price
        vec[-1] = 1.0 if meta.get("is_organic") else 0.0

        norm = math.sqrt(sum(x * x for x in vec))
        if norm > 0:
            vec = [round(x / norm, 5) for x in vec]
        item_vectors[pid] = vec
        item_metadata[pid] = {
            "name": meta.get("name", pid),
            "category": meta.get("category", "General"),
            "brand": meta.get("brand", ""),
            "price": float(meta.get("price", 0.0) or 0.0),
            "in_stock": bool(meta.get("in_stock", True)),
            "is_organic": bool(meta.get("is_organic", False)),
        }

    return {
        "model_type": "content_tfidf_attributes",
        "version_id": version_id,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset_source": dataset.get("dataset_source", "unknown"),
        "is_synthetic_dev": bool(dataset.get("is_synthetic_dev", False)),
        "vocab_size": len(vocab),
        "item_vectors": item_vectors,
        "item_metadata": item_metadata,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train content-based product vector artifacts.")
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/content"))
    parser.add_argument("--version", type=str, default="v1")
    args = parser.parse_args()

    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    artifact = train_content_model(dataset, version_id=args.version)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for fname in (f"content_{args.version}.json", "content_latest.json"):
        (args.output_dir / fname).write_text(json.dumps(artifact, indent=2), encoding="utf-8")
    print(f"[train_content] Saved content_{args.version}.json ({len(artifact['item_vectors'])} items)")


if __name__ == "__main__":
    main()
