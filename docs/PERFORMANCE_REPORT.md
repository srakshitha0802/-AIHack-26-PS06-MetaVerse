# FreshCart AI — Performance & Load Benchmark Report

## 1. Benchmark Methodology

Performance benchmarks were executed live against the Express API (`createApiApp()`) on Node.js via `npm test` (`tests/recommendation_upgrade.test.ts` and `tests/security_and_integration.test.ts`), measuring real end-to-end HTTP request latency including routing, validation, recommendation inference, and JSON serialization.

---

## 2. Measured Latency & Throughput

### A. Mixed Recommendation Load Test (120 Concurrent Requests)
Workload: 120 requests executed in concurrent batches of 15 across four production endpoints:
- `GET /api/recommendations/home/maya`
- `GET /api/recommendations/category/maya?category=Fruits%20%26%20Vegetables&limit=6`
- `GET /api/recommendations/fbt?product_id=artisan-sourdough&limit=4`
- `GET /api/recommendations/group/weekend-housemates`

| Metric | Measured Result | Target SLA | Status |
| :--- | :---: | :---: | :---: |
| **p50 Latency** | **49.55 ms** | < 100 ms | PASS |
| **p95 Latency** | **186.75 ms** | < 200 ms | PASS |
| **p99 Latency** | **206.58 ms** | < 300 ms | PASS |
| **Throughput** | **185.9 req/s** | > 50 req/s | PASS |

### B. Core Storefront & Cart Benchmarks (`tests/security_and_integration.test.ts`)

| Endpoint / Workload | Measured P95 | Target SLA | Status |
| :--- | :---: | :---: | :---: |
| **Product Search** (`/api/products/search`) | **4.04 ms** | < 500 ms | PASS |
| **Hybrid Recommendations** (`/api/recommendations/:userId`) | **5.83 ms** | < 800 ms | PASS |
| **Concurrent Cart Updates** (optimistic concurrency + idempotency) | **57.80 ms** | < 500 ms | PASS |

---

## 3. Caching, Rate Limiting & Scalability Design

- **Recommendation Inference Cache**: Hybrid scoring results are cached per `(userId, modelVersion, prefsHash, cartHash, limit)` with a 25-second TTL and invalidated automatically on model promotion, rollback, or feedback changes. Live cache hit/miss counters are exposed in `/api/admin/analytics` (`recommendationOps.cacheHitRate`).
- **Controlled Refresh Overhead**: Refresh clicks (`POST /api/recommendations/refresh`) only advance session impression counters and re-slice the pre-scored candidate pool—never retraining models or recomputing embeddings.
- **Abuse Protection**: Token-bucket API rate limiting enforces HTTP `429` with `Retry-After` headers while preserving burst headroom for interactive shopping sessions.
