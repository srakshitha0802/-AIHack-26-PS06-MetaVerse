"""Automated unit and integration tests for the Python ML training & serving pipeline."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

from app.models.artifacts import ArtifactStore
from app.services.engine import RecommendationServingEngine
from training.evaluate import evaluate_models
from training.prepare_data import build_synthetic_dev_dataset
from training.retrain import run_retrain_pipeline
from training.train_als import train_als_model
from training.train_associations import train_association_rules
from training.train_content import train_content_model
from training.train_popularity import train_popularity_model


class TestRecommendationPipeline(unittest.TestCase):
    def setUp(self) -> None:
        self.dataset = build_synthetic_dev_dataset(seed=42, num_users=24)

    def test_temporal_split_zero_leakage(self) -> None:
        self.assertTrue(self.dataset["is_synthetic_dev"])
        train_ids = {o["order_id"] for o in self.dataset["train_orders"]}
        val_ids = {o["order_id"] for o in self.dataset["val_orders"]}
        test_ids = {o["order_id"] for o in self.dataset["test_orders"]}
        self.assertTrue(train_ids.isdisjoint(val_ids))
        self.assertTrue(train_ids.isdisjoint(test_ids))
        self.assertTrue(val_ids.isdisjoint(test_ids))
        # Verify chronological ordering per user: max train order_number < min test order_number
        max_train: dict[str, int] = {}
        for o in self.dataset["train_orders"]:
            u = o["user_id"]
            max_train[u] = max(max_train.get(u, 0), int(o["order_number"]))
        for o in self.dataset["test_orders"]:
            u = o["user_id"]
            if u in max_train:
                self.assertGreater(int(o["order_number"]), max_train[u])

    def test_train_and_evaluate_all_models(self) -> None:
        pop = train_popularity_model(self.dataset, "test_v1")
        als = train_als_model(self.dataset, "test_v1", factors=8, iterations=6)
        content = train_content_model(self.dataset, "test_v1")
        rules = train_association_rules(self.dataset, "test_v1", min_support=0.05, min_confidence=0.25)

        self.assertGreater(len(pop["global_ranking"]), 0)
        self.assertGreater(len(als["user_factors"]), 0)
        self.assertGreater(len(content["item_vectors"]), 0)
        self.assertGreater(len(rules["rules"]), 0)

        report = evaluate_models(self.dataset, pop, als, content, k=10)
        for model_name in ("popularity", "implicit_als", "content_based", "hybrid", "hybrid_mmr"):
            self.assertIn(model_name, report["models"])
            self.assertGreaterEqual(report["models"][model_name]["ndcg_at_10"], 0.0)
            self.assertLessEqual(report["models"][model_name]["catalog_coverage"], 1.0)

    def test_atomic_retrain_serving_and_rollback(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            art_dir = Path(tmpdir)
            res1 = run_retrain_pipeline(self.dataset, art_dir, version_id="v1")
            self.assertEqual(res1["promoted_version"], "v1")

            res2 = run_retrain_pipeline(self.dataset, art_dir, version_id="v2")
            self.assertEqual(res2["promoted_version"], "v2")

            store = ArtifactStore(art_dir)
            self.assertEqual(store.get_active_version(), "v2")

            engine = RecommendationServingEngine(store)
            popular = engine.get_popular(limit=5)
            self.assertEqual(len(popular), 5)
            self.assertEqual(popular[0]["model_version"], "v2")

            hybrid = engine.get_hybrid_for_user(
                user_id="dev-user-001",
                category_scores={"Fruits & Vegetables": 0.8},
                limit=6,
            )
            self.assertEqual(len(hybrid), 6)
            self.assertIn("reasons", hybrid[0])
            self.assertIn("contributing_signals", hybrid[0])

            # Quality gate rejection preserves active version
            with self.assertRaises(RuntimeError):
                run_retrain_pipeline(self.dataset, art_dir, version_id="v3_bad", min_ndcg_gate=0.9999)
            self.assertEqual(store.get_active_version(), "v2")

            # Rollback restores v1
            store.rollback()
            self.assertEqual(store.get_active_version(), "v1")
            engine.reload()
            self.assertEqual(engine.model_version, "v1")


if __name__ == "__main__":
    unittest.main()
