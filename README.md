# Treasury Monitoring Sentinel

## Executive Summary
Treasury Monitoring Sentinel is an end-to-end PoC for treasury liquidity surveillance: automated signal ingestion, rule-based severity scoring, escalation routing, and AI-assisted interpretation.

The system is live as a two-part deployment:
- Frontend on Vercel (React/TypeScript command center)
- Backend on Render (FastAPI API service)

## Progress So Far
- Automated signal pipeline: configurable registry, source connectors, fallbacks, and derived metrics.
- Hardened threshold logic: robust delta normalization, finite-value handling, and deterministic severity mapping (`green` -> `black`).
- Escalation orchestration: enterprise stress level calculation, action routing, and notification cooldown controls.
- Governance layer: persistent signal history and audit/event logging for traceability.
- Interpretation agent: crisis-pattern retrieval, contagion mapping, and advisory response drafting.
- Perplexity integration: Sonar-based finance sentiment source is now wired into live sentiment signals with automatic fallback behavior.
- Executive UI: full-width command center with clickable signal matrix, group health, scenario lab, interpretation workbench, replay timeline, and collapsible audit/Sonar/methodology sections.
- Operator workflow enhancement: dedicated Perplexity Sonar Finance Q&A chatbot panel with suggested prompts, citations, and a collapsible rationale section ("Why this is good").

## API (Operational)
- `GET /health`
- `POST /run-cycle`
- `GET /dashboard-state`
- `GET /signals`
- `GET /escalation-status`
- `GET /history/signals`
- `GET /history/signals/{signal_id}`
- `GET /audit-feed`
- `GET /scenario-templates`
- `POST /interpret`
- `POST /historical-replay/build`
- `GET /historical-replay/meta`
- `GET /historical-replay/frames`
- `GET /historical-replay/frame/{frame_index}`
- `GET /historical-replay/signal/{signal_id}`
- `POST /perplexity-finance/query`

Perplexity query behavior:
- If `PPLX_API_KEY` is configured, responses come from live Sonar with citations.
- If the key is missing or Sonar call fails, the endpoint returns a graceful local fallback response (no hard 400 for operators).

Note: Root path `/` is not a product page for the API. Use `/health` for liveness and `/docs` for Swagger.

## Deployment Model
### Frontend (Vercel)
- Uses root `vercel.json`
- Required environment variable:
  - `VITE_API_BASE_URL=https://<your-render-api-domain>`

### Backend (Render)
- Blueprint included: `render.yaml`
- Required CORS setting (must include protocol):
  - `CORS_ALLOW_ORIGINS=https://<your-vercel-domain>`
- Optional hardening (if host working directory is not repo root):
  - `TREASURY_SENTINEL_ROOT=/opt/render/project/src`
- Optional live sentiment source (Perplexity Sonar):
  - `PPLX_API_KEY=<your-perplexity-key>`
  - `PPLX_FINANCE_MODEL=sonar-pro`
  - `PPLX_FINANCE_RECENCY=day`
  - `PPLX_FINANCE_TTL_SECONDS=300`
- Recommended operational setting:
  - `NOTIFICATION_COOLDOWN_SECONDS=300`

## Quick Start (Local)
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -e .[dev]
uvicorn src.api.main:app --reload
```

Frontend:
```bash
cd src/dashboard
npm install
npm run dev
```

## Historical Replay Demo (Free Data)
For demos, the app can fetch free historical market series and build a step-through replay timeline.

### Option A: Build replay directly via API
```bash
curl -X POST "http://127.0.0.1:8000/historical-replay/build" \
  -H "content-type: application/json" \
  -d '{"days":260,"refresh_market_data":true}'
```

Then use:
- `GET /historical-replay/meta`
- `GET /historical-replay/frames`
- `GET /historical-replay/signal/{signal_id}`
- `GET /historical-replay/frame/{frame_index}`

### Option B: Manual dump workflow
Fetch and store a reusable dump:
```bash
python scripts/fetch_historical_market_dump.py --days 260 --output data/historical_market_dump.json
```

Build replay from the saved dump:
```bash
curl -X POST "http://127.0.0.1:8000/historical-replay/build" \
  -H "content-type: application/json" \
  -d '{"days":260,"refresh_market_data":false,"dump_path":"data/historical_market_dump.json"}'
```

## Repository Structure
- `src/api` FastAPI endpoints and app wiring
- `src/ingestion` source connectors and fallback fetchers
- `src/signals` normalization, computed metrics, persistence
- `src/thresholds` evaluator and escalation scoring
- `src/escalation` routing, notifications, audit integration
- `src/interpretation` retrieval + interpretation logic
- `src/dashboard` React command center
- `config` identity, signals, thresholds, escalation configs

## Methodology and App Walkthrough
This section summarizes the operating methodology implemented from the original design prompt and maps it to what users see in the app.

### 1) End-to-End Monitoring Methodology
1. Ingest market and sentiment inputs from configured connectors.
2. Normalize each signal to a comparable numeric representation.
3. Compute deltas and derived signals (for example peer divergence).
4. Evaluate each signal against YAML-defined threshold predicates.
5. Assign color state and per-signal action (`green`, `yellow`, `orange`, `red`, `black`).
6. Compute enterprise escalation level from multi-signal state.
7. Route notifications/actions subject to cooldown suppression rules.
8. Persist time-series and audit records for traceability.
9. Trigger interpretation workflow for stressed conditions or manual request.

### 2) Signal Taxonomy Implemented
The platform follows the four-group structure defined in the source prompt:
- Own credit position indicators (stock stress, CDS, spread widening, peer divergence).
- Market-wide funding and volatility indicators (for example VIX, SOFR, policy rates).
- FX stress indicators (major CAD crosses and volatility-style movement checks).
- Sentiment indicators (negative-score style stress inputs).

The sentiment indicators can be sourced from Perplexity Sonar (with web search + recency filters) when `PPLX_API_KEY` is set, and automatically fall back to the legacy Factiva-style synthetic connector if unavailable.

All signals are config-driven in `config/signals.yaml`, which keeps onboarding and threshold tuning outside core code paths.

### 3) Delta and Threshold Method
For each signal, the evaluator uses robust normalization before applying thresholds:
- Finite-value guards: NaN/inf and malformed inputs are filtered before scoring.
- Direction-aware handling: logic preserves whether rising, falling, or absolute movement is risk-relevant.
- Tolerance around boundaries: avoids unstable flip-flopping near threshold edges.
- Predicate-based evaluation: rules such as `*_gt`, `*_lte`, `score_lt`, `abs_change_lte` are interpreted consistently.

This produces deterministic, auditable state transitions and reduces false positives due to noisy or partial input data.

### 4) Multi-Signal Escalation Logic
The app applies matrix-style enterprise escalation based on aggregate stressed counts:
- `BAU`: all or effectively all signals green.
- `ELEVATED`: early clustering of non-green indicators.
- `HEIGHTENED`: concentrated orange/red states requiring active treasury oversight.
- `CRISIS`: severe cluster (including black conditions) requiring crisis playbook actions.

The cycle output includes both the current enterprise tier and the playbook-style action bundle for that tier.

### 5) Notification and Audit Methodology
Escalation messaging is routed through the orchestrator with practical controls:
- Cooldown/suppression prevents repeated spam on unchanged states.
- Routing remains deterministic by tier, with optional email/Teams plumbing.
- Every cycle and escalation decision is recorded in the audit log for after-action review.

### 6) Interpretation Agent Methodology
Interpretation is advisory and human-in-the-loop by design:
- Trigger model: activated by stressed conditions or explicit operator call.
- Retrieval basis: local crisis/regulatory markdown corpus under `knowledge_base/`.
- Output pattern: situation assessment, historical parallel candidates, contagion paths, and defensive options.
- Governance guardrails: no autonomous execution; outputs are recommendations for treasury decision-makers.

### 7) What the App Shows (Panel-by-Panel)
- Top command header: current enterprise stress context, critical counts, and run controls.
- KPI strip: signal totals and severity concentration snapshot.
- Signal matrix: per-signal current value, delta, state, and action.
- Cross-market group health: grouped stress lens for contagion-aware monitoring.
- Hotspots: most stressed or fastest-moving indicators surfaced for triage.
- Signal history: time-series view for trend confirmation and threshold-crossing context.
- Scenario Lab: prebuilt and custom stress profiles for controlled simulations.
- Interpretation Workbench: on-demand analysis output and advisory narrative.
- Audit/Event feed (collapsible): chronological decision trail for operational governance.
- Perplexity Sonar Finance Q&A (collapsible rationale): clickable related questions plus free-form chatbot queries with citation links and sentiment metadata.
- Methodology panel (collapsible): in-app plain-language explanation of scoring/escalation behavior.

### 8) Design Intent vs. PoC Scope
The current build is intentionally production-oriented but still PoC-scoped:
- Uses connector fallbacks where commercial feeds are unavailable.
- Uses file-backed persistence in this stage (`data/*.jsonl`) for portability and quick deployment.
- Exposes clean API seams so storage/backing services can be upgraded without UI contract changes.
