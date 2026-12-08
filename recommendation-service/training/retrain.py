"""Safe end-to-end model retraining with quality gate, atomic promotion, and rollback."""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from app.models.artifacts import ArtifactStore
from training.evaluate import evaluate_models
from training.prepare_data import build_synthetic_dev_dataset, prepare_from_catalogue_export, prepare_instacart
from training.train_als import train_als_model
from training.train_associations import train_association_rules
from training.train_content import train_content_model
from training.train_lightfm import train_lightfm_model
from training.train_popularity import train_popularity_model


def run_retrain_pipeline(
    dataset: Dict[str, Any],
    artifacts_dir: Path,
    version_id: Optional[str] = None,
    min_ndcg_gate: float = 0.0,
) -> Dict[str, Any]:
    store = ArtifactStore(artifacts_dir)
    ver = version_id or datetime.now(timezone.utc).strftime("v%Y%m%d_%H%M%S")

    pop = train_popularity_model(dataset, version_id=ver)
    als = train_als_model(dataset, version_id=ver)
    lightfm = train_lightfm_model(dataset, version_id=ver)
    content = train_content_model(dataset, version_id=ver)
    assoc = train_association_rules(dataset, version_id=ver)

    eval_report = evaluate_models(dataset, pop, als, content, k=10)
    hybrid_ndcg = eval_report["models"]["hybrid_mmr"]["ndcg_at_10"]

    if hybrid_ndcg < min_ndcg_gate:
        raise RuntimeError(
            f"Candidate model {ver} failed quality gate: hybrid_mmr ndcg_at_10={hybrid_ndcg:.4f} < {min_ndcg_gate:.4f}. "
            "Active production version was NOT replaced."
        )

    # Persist candidate versioned files first, then atomically promote registry pointer
    p_pop = store.save_artifact("popularity", f"popularity_{ver}.json", pop)
    store.save_artifact("popularity", "popularity_latest.json", pop)
    p_als = store.save_artifact("collaborative", f"als_{ver}.json", als)
    store.save_artifact("collaborative", "als_latest.json", als)
    p_lfm = store.save_artifact("collaborative", f"lightfm_{ver}.json", lightfm)
    store.save_artifact("collaborative", "lightfm_latest.json", lightfm)
    p_cnt = store.save_artifact("content", f"content_{ver}.json", content)
    store.save_artifact("content", "content_latest.json", content)
    p_asc = store.save_artifact("associations", f"rules_{ver}.json", assoc)
    store.save_artifact("associations", "rules_latest.json", assoc)

    metadata = {
        "version_id": ver,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "dataset_source": dataset.get("dataset_source", "unknown"),
        "is_synthetic_dev": bool(dataset.get("is_synthetic_dev", False)),
        "status": "active",
        "metrics": eval_report["models"]["hybrid_mmr"],
        "evaluation_summary": eval_report["models"],
        "artifact_paths": {
            "popularity": str(p_pop),
            "als": str(p_als),
            "lightfm": str(p_lfm),
            "content": str(p_cnt),
            "associations": str(p_asc),
        },
    }
    registry = store.register_and_promote(metadata)
    return {"promoted_version": ver, "metadata": metadata, "registry": registry}


def main() -> None:
    parser = argparse.ArgumentParser(description="Run full FreshCart AI model retraining and atomic promotion.")
    parser.add_argument("--source", choices=["instacart", "catalogue_json", "synthetic_dev"], default="synthetic_dev")
    parser.add_argument("--raw-dir", type=Path, default=Path("data/raw/instacart"))
    parser.add_argument("--catalogue-json", type=Path, default=None)
    parser.add_argument("--artifacts-dir", type=Path, default=Path("artifacts"))
    parser.add_argument("--version", type=str, default=None)
    parser.add_argument("--min-ndcg-gate", type=float, default=0.0)
    args = parser.parse_args()

    if args.source == "instacart":
        dataset = prepare_instacart(args.raw_dir)
    elif args.source == "catalogue_json":
        if not args.catalogue_json:
            raise ValueError("--catalogue-json is required when --source=catalogue_json")
        dataset = prepare_from_catalogue_export(args.catalogue_json)
    else:
        dataset = build_synthetic_dev_dataset(seed=42)

    result = run_retrain_pipeline(
        dataset=dataset,
        artifacts_dir=args.artifacts_dir,
        version_id=args.version,
        min_ndcg_gate=args.min_ndcg_gate,
    )
    print(f"[retrain] Promoted version={result['promoted_version']} | metrics={result['metadata']['metrics']}")


if __name__ == "__main__":
    main()
