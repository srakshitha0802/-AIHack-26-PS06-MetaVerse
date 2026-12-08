"""FastAPI entrypoint for the FreshCart AI Recommendation Microservice."""

from __future__ import annotations

try:
    from fastapi import FastAPI
    from app.api.routes import router
except ImportError:
    FastAPI = None  # type: ignore
    router = None


def create_app():
    if FastAPI is None:
        raise RuntimeError(
            "FastAPI is not installed. Run `pip install -r requirements.txt` inside recommendation-service/."
        )
    app = FastAPI(
        title="FreshCart AI Recommendation Service",
        version="2.0.0",
        description="Hybrid Implicit ALS + Content-Based + FP-Growth Grocery Recommendation API",
    )
    if router is not None:
        app.include_router(router)
    return app


app = create_app() if FastAPI is not None else None
