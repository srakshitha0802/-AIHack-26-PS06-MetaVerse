# FreshCart AI — Setup, Training & Deployment Guide

## 1. Prerequisites
- Node.js 20+ and npm
- Python 3.11+ (for the offline ML training & FastAPI recommendation service)
- Firebase project configured via `firebase-applet-config.json`

## 2. Environment Configuration
Copy `.env.example` to `.env` and configure your runtime variables:
- `GEMINI_API_KEY`: Gemini API key for Voice Shopping Agent and Visual Search.
- `ADMIN_EMAIL`: Verified admin email (defaults to `srakshitha912@gmail.com`) authorized to invoke model retraining and rollback endpoints.
- `ADMIN_API_TOKEN`: Optional server-to-server bearer token for CI/scheduled retraining jobs.
- `RECSYS_SERVICE_URL`: Optional URL of the deployed Python FastAPI recommendation service (defaults to `http://localhost:8000`).

## 3. Running Locally (Web App + Express API)
```bash
npm install
npm run dev
```
The Express + Vite application runs on `http://localhost:3000`.

## 4. Training & Serving the Python Recommendation Service

### Option A: Train on FreshCart Active Catalogue Export (Ready Out-of-the-Box)
```bash
PYTHONPATH=recommendation-service python3 -m training.retrain \
  --source catalogue_json \
  --catalogue-json recommendation-service/data/freshcart_export.json \
  --artifacts-dir recommendation-service/artifacts
```

### Option B: Train on Kaggle Instacart Market Basket Dataset
1. Download the Instacart CSVs (`orders.csv`, `order_products__prior.csv`, `order_products__train.csv`, `products.csv`, `aisles.csv`, `departments.csv`) into `recommendation-service/data/raw/instacart/`.
2. Install Python dependencies and run retraining with a quality gate:
```bash
pip install -r recommendation-service/requirements.txt
PYTHONPATH=recommendation-service python3 -m training.retrain \
  --source instacart \
  --raw-dir recommendation-service/data/raw/instacart \
  --artifacts-dir recommendation-service/artifacts \
  --min-ndcg-gate 0.10
```

### Start the Python FastAPI Microservice
```bash
cd recommendation-service
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## 5. Verification & Production Build
```bash
# Run all TypeScript unit, security, Firestore rules, API & load tests
npm test

# Run Python ML pipeline & rollback unit tests
PYTHONPATH=recommendation-service python3 -m unittest discover -s recommendation-service/tests -v

# Type-check & production bundle
npm run lint
npm run build
npm start
```
