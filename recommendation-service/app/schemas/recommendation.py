"""Typed request and response schemas for recommendation serving."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class RecommendationReason:
    type: str
    message: str
    evidence: Optional[Dict[str, Any]] = None


@dataclass
class ExplainableRecommendation:
    product_id: str
    product_name: str
    score: float
    recommendation_type: str
    contributing_signals: Dict[str, float]
    reasons: List[RecommendationReason]
    model_version: str
    context: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "product_id": self.product_id,
            "product_name": self.product_name,
            "score": round(self.score, 6),
            "recommendation_type": self.recommendation_type,
            "contributing_signals": {k: round(v, 4) for k, v in self.contributing_signals.items()},
            "reasons": [
                {
                    "type": r.type,
                    "message": r.message,
                    **({"evidence": r.evidence} if r.evidence else {}),
                }
                for r in self.reasons
            ],
            "model_version": self.model_version,
            "context": self.context,
        }


@dataclass
class ModelVersionMetadata:
    version_id: str
    created_at: str
    dataset_source: str
    is_synthetic_dev: bool
    status: str
    metrics: Dict[str, float] = field(default_factory=dict)
    artifact_paths: Dict[str, str] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "version_id": self.version_id,
            "created_at": self.created_at,
            "dataset_source": self.dataset_source,
            "is_synthetic_dev": self.is_synthetic_dev,
            "status": self.status,
            "metrics": self.metrics,
            "artifact_paths": self.artifact_paths,
        }
