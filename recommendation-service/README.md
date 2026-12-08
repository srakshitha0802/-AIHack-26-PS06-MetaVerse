# FreshCart AI — Python Recommendation & ML Training Service

Standalone, reproducible Python training pipeline and FastAPI microservice for FreshCart AI.

## Supported Datasets

1. **Instacart Market Basket Analysis (Primary Grocery Benchmark)**
   Download from Kaggle and place the CSV files in `recommendation-service/data/raw/instacart/`:
   - `orders.csv`
   - `order_products__prior.csv`
   - `order_products__train.csv`
   - `products.csv`
   - `aisles.csv`
   - `departments.csv`
2. **UCI Online Retail II (Secondary Retail Benchmark)**
   Place `online_retail_II.csv` in `recommendation-service/data/raw/online_retail_ii/`.
3. **FreshCart Live Catalogue Export (`--source catalogue_json`)**
   Runs directly against FreshCart's live catalogue and order history snapshot.
4. **Isolated Synthetic Dev Fixture (`--source synthetic_dev`)**
   Strictly labeled `is_synthetic_dev: true` for CI/unit testing only. Never merged into real benchmark reports.

## Commands

```bash
cd recommendation-service
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# 1. Prepare Instacart dataset with zero-leakage temporal split
python3 -m training.prepare_data --source instacart --raw-dir data/raw/instacart --output data/processed/instacart.json

# 2. Train individual models or run full safe retrain + evaluation + atomic promotion
python3 -m training.retrain --source instacart --raw-dir data/raw/instacart --artifacts-dir artifacts

# 3. Serve recommendations over FastAPI
uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload

# 4. Run automated pipeline tests (runs with pure Python 3.11 stdlib even without pip wheels)
python3 -m unittest discover -s tests
```
