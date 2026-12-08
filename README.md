# FreshCart AI — Personalised Grocery Recommendation Platform

FreshCart AI is a full-stack grocery e-commerce and personalised recommendation platform combining real-time behavioural intelligence, explainable hybrid machine learning, privacy-preserving Friends Collaboration, a multilingual Voice Shopping Agent, Visual Search, and an independent Python ML training service.

## Key Capabilities

- **Personalised 10-Section Dashboard**: Greeting & 3-stage Cold-Start progression, Shopping Mode Switcher (`Personal`, `Friends`, `Shared Cart`), skippable onboarding, Controlled Refresh (`Refresh Picks`), preference-ordered Favourite Category shelves, Buy Again replenishment intelligence, Complete Your Basket, Frequently Bought Together, Popular Among Your Friends, New & Trending discovery, and Recently Viewed.
- **Hybrid ML & Explainable AI**: Combines Implicit ALS matrix factorisation, TF-IDF content similarity, Dynamic Category Preference scores (`0.45*Freq + 0.25*Qty + 0.30*Recency` with non-exclusive frequencies), Neural CF, UCB1 bandit exploration, and MMR diversity reranking. Every recommendation exposes a traceable **"Why recommended?"** modal with real signal contributions and model version.
- **7-Type Feedback & Reversible Exclusions**: Supports `Like`, `Not interested`, `Don't recommend again`, `Wrong pack size`, `Too expensive`, `Already purchased`, and `Not relevant`, with one-click undo/restore in Profile.
- **Friends Collaboration & Isolated Shared Cart**: Normalizes member preferences so heavy shoppers never dominate lighter shoppers, enforces per-member sharing consent (`consentSharedPreferences`), supports equal and custom weights, never leaks private order histories, and keeps Shared Carts strictly isolated from Personal Carts.
- **Admin Operations & Model Lifecycle**: Versioned model registry, segmented offline evaluation matrix, live cache & cold-start telemetry, and admin-guarded Retrain & Rollback controls (`srakshitha912@gmail.com`).
- **Python ML Training Service (`recommendation-service/`)**: End-to-end zero-leakage temporal splitting, Popularity / Implicit ALS / BPR-LightFM / TF-IDF / FP-Growth training, quality-gated atomic promotion, and rollback.

## Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Offline ML Evaluation Report](docs/EVALUATION_REPORT.md)
- [Performance & Load Benchmark Report](docs/PERFORMANCE_REPORT.md)
- [Setup, Training & Deployment Guide](docs/DEPLOYMENT.md)

## Quick Start

```bash
npm install
npm run dev
```

Run all automated tests (TypeScript + Firestore rules + API load benchmark + Python ML pipeline):

```bash
npm test
PYTHONPATH=recommendation-service python3 -m unittest discover -s recommendation-service/tests -v
```
