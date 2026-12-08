# FreshCart AI — Personalised Product Recommendation Architecture

## 1. High-Level System Overview

FreshCart AI is a full-stack grocery e-commerce and personalised recommendation platform structured in four layers:

1. **React + Vite Storefront (`src/`)**:
   - **Personalised Dashboard (`HomePage.tsx`)**: 10-section experience covering Greeting & Cold-Start Stage, Mode Switcher (`Personal` / `Friends` / `Shared Cart`), Skippable Onboarding, Smart Voice Assistant, Controlled-Refresh Recommended for You, Preference-Ordered Favourite Categories, Buy Again, Complete Your Basket, Frequently Bought Together, Popular Among Your Friends, New & Trending, and Recently Viewed.
   - **Friends Collaboration (`FriendsPage.tsx`)**: Privacy-preserving group creation, member management, per-member sharing consent toggles, equal vs custom weighting, normalized group category consensus, and an isolated Shared Cart.
   - **Explainability Modal (`ExplanationModal.tsx`)**: Traceable "Why recommended?" breakdown showing grounded reasons, contributing model signals, model version, and context.
   - **Profile & Behaviour Intelligence (`ProfilePage.tsx`)**: Live Customer Behaviour Profile, Dynamic Category Preference table, 7-type feedback history with reversible exclusions, and DPDP privacy controls.
   - **Admin Operations Console (`AdminDashboardPage.tsx`)**: Model comparison, segmented evaluation matrix, cache & cold-start telemetry, 7-type feedback breakdown, and admin-guarded Retrain & Rollback controls.

2. **Express API Gateway & Voice Agent (`server.ts`, `server/`)**:
   - Exposes versioned REST APIs under both `/api/*` and `/api/v1/*`:
     - Recommendations: `/home/:userId`, `/popular`, `/category/:userId`, `/fbt`, `/basket/:userId`, `/explain/:productId`, `/group/:groupId`, `/buy-again/:userId`, `/refresh`, `/feedback`
     - Behaviour & Events: `/behaviour/:userId`, `/events/interaction`, `/events/order`
     - Friends & Shared Cart: `/groups`, `/groups/:groupId`, `/groups/:groupId/members`, `/groups/:groupId/cart`
     - Model Lifecycle (Admin-Guarded): `POST /recommendations/retrain`, `GET /models/versions`, `POST /models/rollback`
   - Preserves and extends the existing Gemini Voice Shopping Agent (`server/voiceAgent.ts`) with 4 new recommendation tools (`get_advanced_basket_completion`, `get_buy_again_suggestions`, `get_group_recommendations`, `explain_recommendation`).

3. **Real-Time TypeScript Recommendation Engines (`src/engine/`)**:
   - `behaviourEngine.ts`: Customer Behaviour Profile, Dynamic Category Preferences (`0.45*Freq + 0.25*Qty + 0.30*Recency` with non-exclusive order frequency), 3-stage Cold-Start detection, and Buy Again replenishment intelligence.
   - `alsModel.ts`: Weighted Implicit ALS matrix factorisation with snapshot export/restore for atomic rollback.
   - `recommender.ts`: Configurable Hybrid engine (`0.50*CF + 0.30*CB + 0.20*CatPref` + Neural CF + UCB1 Bandit + MMR Diversity Reranking), 7-type feedback adjustments, New-Product Cold-Start discovery, Advanced Basket Completion, and traceable `ExplainableRecommendationPayload`.
   - `refreshEngine.ts`: Controlled session rotation preserving preference-ordered category hierarchy with configurable 70/20/10 strong/related/discovery split.
   - `groupEngine.ts`: Normalized member preference aggregation preventing heavy shoppers from dominating lighter shoppers, strict `consentSharedPreferences` filtering, and zero leakage of private order histories.
   - `modelRegistry.ts`: Versioned model registry, safe retraining, atomic promotion, automatic rollback on error, and manual rollback.

4. **Python Offline ML Training & FastAPI Serving Service (`recommendation-service/`)**:
   - Independent Python service supporting Kaggle Instacart CSVs, Online Retail II, FreshCart catalogue exports, and isolated synthetic dev fixtures.
   - Trains and saves versioned artifacts for Popularity, Weighted Implicit ALS, Hybrid BPR/LightFM, TF-IDF Content Similarity, and FP-Growth Association Rules with atomic promotion and rollback.

5. **Firebase Auth & Firestore Persistence (`firebase-blueprint.json`, `firestore.rules`)**:
   - Strict owner-scoped rules for profiles, carts, orders, interactions, voice sessions, and `recommendationFeedback`.
   - Membership-scoped rules for `friendGroups`, `members` (per-member consent self-update), and isolated `sharedCart`.
