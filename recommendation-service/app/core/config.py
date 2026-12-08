"""Configuration for the FreshCart AI Recommendation Service."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parents[2]
DEFAULT_ARTIFACTS_DIR = BASE_DIR / "artifacts"
DEFAULT_DATA_DIR = BASE_DIR / "data"


@dataclass(frozen=True)
class ServiceConfig:
    artifacts_dir: Path = Path(os.getenv("RECSYS_ARTIFACTS_DIR", str(DEFAULT_ARTIFACTS_DIR)))
    data_dir: Path = Path(os.getenv("RECSYS_DATA_DIR", str(DEFAULT_DATA_DIR)))
    # Configurable hybrid scoring weights (default 0.50 CF / 0.30 CB / 0.20 Category Preference)
    weight_cf: float = float(os.getenv("RECSYS_WEIGHT_CF", "0.50"))
    weight_cb: float = float(os.getenv("RECSYS_WEIGHT_CB", "0.30"))
    weight_cat: float = float(os.getenv("RECSYS_WEIGHT_CAT", "0.20"))
    # Configurable category preference weights (default 0.45 Freq / 0.25 Qty / 0.30 Recency)
    cat_weight_freq: float = float(os.getenv("RECSYS_CAT_FREQ", "0.45"))
    cat_weight_qty: float = float(os.getenv("RECSYS_CAT_QTY", "0.25"))
    cat_weight_recency: float = float(os.getenv("RECSYS_CAT_RECENCY", "0.30"))
    # Controlled exploration split on refresh (default 70 / 20 / 10)
    explore_strong_ratio: float = float(os.getenv("RECSYS_EXPLORE_STRONG", "0.70"))
    explore_related_ratio: float = float(os.getenv("RECSYS_EXPLORE_RELATED", "0.20"))
    explore_discovery_ratio: float = float(os.getenv("RECSYS_EXPLORE_DISCOVERY", "0.10"))
    # Diversity & caching
    mmr_lambda: float = float(os.getenv("RECSYS_MMR_LAMBDA", "0.72"))
    cache_ttl_seconds: int = int(os.getenv("RECSYS_CACHE_TTL", "120"))
    recency_half_life_days: float = float(os.getenv("RECSYS_RECENCY_HALF_LIFE", "21.0"))
    random_seed: int = int(os.getenv("RECSYS_RANDOM_SEED", "42"))


CONFIG = ServiceConfig()
