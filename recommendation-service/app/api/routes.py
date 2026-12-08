"""FastAPI routes for the FreshCart AI Python Recommendation Service."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

try:
    from fastapi import APIRouter, HTTPException, Query
    from pydantic import BaseModel
except ImportError:  # Allow importing module metadata without FastAPI installed
    APIRouter = None  # type: ignore
    HTTPException = Exception  # type: ignore
    Query = lambda default=None, **kwargs: default  # type: ignore
    BaseModel = object  # type: ignore

from app.services.engine import RecommendationServingEngine

engine = RecommendationServingEngine()


if APIRouter is not None:
    router = APIRouter(prefix="/api/v1/recsys", tags=["recommendations"])

    class FbtRequest(BaseModel):
        product_ids: List[str]
        limit: int = 8

    class HybridRequest(BaseModel):
        category_scores: Optional[Dict[str, float]] = None
        exclude_ids: Optional[List[str]] = None
        limit: int = 12

    @router.get("/health")
    def health() -> Dict[str, Any]:
        return {
            "status": "ok",
            "active_model_version": engine.model_version,
            "cache_hits": engine.cache_hits,
            "cache_misses": engine.cache_misses,
        }

    @router.get("/popular")
    def popular(
        limit: int = Query(12, ge=1, le=50),
        category: Optional[str] = None,
    ) -> Dict[str, Any]:
        return {
            "model_version": engine.model_version,
            "items": engine.get_popular(limit=limit, category=category),
        }

    @router.post("/fbt")
    def fbt(req: FbtRequest) -> Dict[str, Any]:
        return {
            "model_version": engine.model_version,
            "items": engine.get_fbt(req.product_ids, limit=req.limit),
        }

    @router.post("/hybrid/{user_id}")
    def hybrid(user_id: str, req: HybridRequest) -> Dict[str, Any]:
        return {
            "model_version": engine.model_version,
            "items": engine.get_hybrid_for_user(
                user_id=user_id,
                category_scores=req.category_scores,
                exclude_ids=req.exclude_ids,
                limit=req.limit,
            ),
        }

    @router.post("/models/reload")
    def reload_models() -> Dict[str, Any]:
        version = engine.reload()
        return {"status": "reloaded", "active_model_version": version}

    @router.post("/models/rollback")
    def rollback_models() -> Dict[str, Any]:
        try:
            reg = engine.store.rollback()
            engine.reload()
            return {"status": "rolled_back", "registry": reg}
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
else:
    router = None
