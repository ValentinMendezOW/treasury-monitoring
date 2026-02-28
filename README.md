# Treasury Monitoring Sentinel

## Executive Summary
Treasury Monitoring Sentinel is an end-to-end PoC for treasury liquidity surveillance: automated signal ingestion, rule-based severity scoring, escalation routing, and AI-assisted interpretation.

The system is live as a two-part deployment:
- Frontend on Vercel (React/TypeScript command center)
- Backend on Render (FastAPI API service)

## What We Have Delivered
- Automated signal pipeline: configurable registry, source connectors, fallbacks, and derived metrics.
- Hardened threshold logic: robust delta normalization, finite-value handling, and deterministic severity mapping (`green` -> `black`).
- Escalation orchestration: enterprise stress level calculation, action routing, and notification cooldown controls.
- Governance layer: persistent signal history and audit/event logging for traceability.
- Interpretation agent: crisis-pattern retrieval, contagion mapping, and advisory response drafting.
- Executive UI: full-width command center with clickable signal matrix, group health, scenario lab, interpretation workbench, revamped history, and collapsible audit/methodology sections.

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

## Repository Structure
- `src/api` FastAPI endpoints and app wiring
- `src/ingestion` source connectors and fallback fetchers
- `src/signals` normalization, computed metrics, persistence
- `src/thresholds` evaluator and escalation scoring
- `src/escalation` routing, notifications, audit integration
- `src/interpretation` retrieval + interpretation logic
- `src/dashboard` React command center
- `config` identity, signals, thresholds, escalation configs
