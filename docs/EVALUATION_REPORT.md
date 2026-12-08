# FreshCart AI — Offline ML Evaluation Report

## 1. Evaluation Methodology & Leakage Prevention

All offline recommendation evaluations use **strict chronological per-user splitting** with zero data leakage:
- **Python ML Service (`recommendation-service/training/prepare_data.py`)**: Each user's orders are sorted chronologically by `order_number` / timestamp. Earliest orders form the `train` split, the penultimate order forms the `val` split, and the latest order forms the held-out `test` split. User-item interaction matrices, TF-IDF profiles, popularity priors, and association rules are fitted exclusively on `train_orders`.
- **TypeScript Real-Time Engine (`src/engine/recommender.ts`)**: `HISTORICAL_BASKETS` is sorted chronologically with a 70% train / 30% test split before evaluating Precision@10, Recall@10, NDCG@10, MAP@10, Hit Rate@10, Catalogue Coverage, Intra-List Diversity (ILD), and average inference latency.

---

## 2. Dataset Transparency Note (Kaggle Instacart CSV Prerequisite)

Raw Kaggle Instacart Market Basket CSV files (`orders.csv`, `order_products__prior.csv`, `order_products__train.csv`, `products.csv`, `aisles.csv`, `departments.csv`) are **not** bundled in this workspace.

- The full Instacart loader, zero-leakage temporal splitter, and training pipeline are implemented and tested in `recommendation-service/training/`.
- The measured numbers reported in Section 3 below were produced by running the real Python training & evaluation pipeline (`training.retrain`) against the exported **FreshCart active catalogue (270 SKUs) and historical baskets (`freshcart_catalogue_export`)**, saving versioned production artifacts under `recommendation-service/artifacts/` (`v2.0.0_freshcart`).
- To train and evaluate directly on the Kaggle Instacart dataset, place the raw CSV files into `recommendation-service/data/raw/instacart/` and execute:
  ```bash
  PYTHONPATH=recommendation-service python3 -m training.retrain \
    --source instacart \
    --raw-dir recommendation-service/data/raw/instacart \
    --artifacts-dir recommendation-service/artifacts
  ```

---

## 3. Measured Model Comparison (`v2.0.0_freshcart`, Python Pipeline)

Recorded directly from `recommendation-service/artifacts/registry.json`:

| Model | Precision@10 | Recall@10 | NDCG@10 | MAP@10 | Catalogue Coverage | Category Diversity | Avg Latency (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Popularity Baseline** | 0.150 | 0.350 | 0.3212 | 0.1810 | 3.70% | 0.400 | 0.001 |
| **Content-Based (TF-IDF Cosine)** | 0.250 | 0.575 | 0.4419 | 0.2562 | 6.30% | 0.350 | 9.747 |
| **Hybrid (ALS + CB + CatPref)** | 0.250 | 0.575 | 0.4651 | 0.2805 | 5.93% | 0.400 | 9.559 |
| **Implicit ALS Matrix Factorisation** | 0.250 | 0.575 | 0.4856 | 0.3030 | 5.93% | 0.450 | 0.085 |
| **Hybrid + MMR Diversity Reranker (Active)** | **0.250** | **0.575** | **0.4952** | **0.3265** | **6.30%** | **0.450** | 37.908 |

### Key Takeaways
- **Hybrid + MMR** achieved the highest **NDCG@10 (0.4952)** (+54.2% relative lift over Popularity's 0.3212) and highest **MAP@10 (0.3265)** (+80.4% relative lift over Popularity's 0.1810) while maintaining peak catalogue coverage (6.30%) and category diversity (0.450).
- **Quality Gate Enforcement**: `training.retrain` verifies the candidate's `hybrid_mmr` NDCG@10 against `--min-ndcg-gate` before atomically promoting the version pointer; failed candidates never overwrite the active version.

---

## 4. Segmented Evaluation Coverage

The TypeScript evaluation engine (`runSegmentedOfflineEvaluation()` in `src/engine/recommender.ts`) continuously evaluates five operational segments surfaced in the Admin Dashboard:
1. **Existing Users (Temporal Holdout)** — chronological 70/30 split across historical baskets.
2. **New Users (Cold-Start Stage 1)** — onboarding category + popularity prior before first order.
3. **Sparse Users (1–2 Orders)** — smooth ramp blending content similarity and dynamic category preference scores.
4. **New Products (Zero-Order Discovery)** — content similarity + separate under-exposure discovery boost (`precision/recall` reported as N/A until orders accrue).
5. **Basket Completion (Leave-One-Out FBT)** — hides the final item of each test basket and measures next-item recovery via mined FP-Growth rules.
