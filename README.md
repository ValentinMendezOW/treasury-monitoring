# CIBC Treasury Monitoring Sentinel

Production-oriented proof-of-concept for treasury liquidity signal monitoring, threshold evaluation, escalation routing, scenario simulation, and AI-assisted interpretation.

## Objectives

This project automates the workflow described in the CIBC prompt by delivering:

- Multi-source signal ingestion with fallback handling
- Config-driven threshold and severity classification
- Enterprise escalation logic (BAU, Elevated, Heightened, Crisis)
- Escalation routing and audit logging
- Interpretation agent with historical pattern retrieval and contagion mapping
- Command-center frontend for operations, stress testing, and governance visibility

## Architecture

- `config/`
  - Signal registry, threshold definitions, escalation matrix, identity config, env template
- `src/ingestion/`
  - Source connectors and fallback data acquisition
- `src/signals/`
  - Signal processing, normalization, derived signals, time-series store
- `src/thresholds/`
  - Rule evaluation and enterprise escalation engine
- `src/escalation/`
  - Email/Teams routing and audit trails
- `src/interpretation/`
  - Prompting, local retrieval, historical parallels, contagion logic
- `src/api/`
  - FastAPI routes and websocket
- `src/dashboard/`
  - React + TypeScript command-center UI

## Core Features

### Backend

- Configurable signal evaluation via YAML
- Derived signal support (for example, peer CDS divergence)
- Robust metric handling for deltas and finite-number validation
- Alert suppression controls to reduce notification spam under noisy cycles
- Scenario templates and custom stress override execution
- Structured audit feed and signal history endpoints

### Frontend

- Full-width command-center experience
- Signal Matrix with click-to-focus behavior
- Revamped Signal History analytics panel
- Group health and hotspot views
- Scenario Lab and Interpretation Workbench as separate full-width workflows
- Collapsible Audit & Event Feed
- Collapsible Methodology & Control Design panel

## API Endpoints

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
- `GET /config/signals`
- `GET /config/identity`
- `WS /ws/signals`

## Local Run

### 1. Backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -e .[dev]
uvicorn src.api.main:app --reload
```

Backend docs: `http://127.0.0.1:8000/docs`

### 2. Frontend

```bash
cd src/dashboard
npm install
npm run dev
```

Frontend: `http://127.0.0.1:5173`

## Testing

```bash
source .venv/bin/activate
pytest -q
```

## Simulation Scripts

```bash
python scripts/seed_historical_crises.py
python scripts/simulate_crisis.py
python scripts/vibe_code_stock.py
```

## Docker

```bash
docker compose up --build
```

## Backend Deploy (Render Blueprint)

`render.yaml` is included in the repo for FastAPI backend deployment.

One-click blueprint link:

- `https://render.com/deploy?repo=https://github.com/ValentinMendezOW/treasury-monitoring`

After Render deploys, copy your backend URL (for example `https://treasury-monitoring-api.onrender.com`) and set this in Vercel:

- `VITE_API_BASE_URL=https://<your-render-backend>`

Then update Render `CORS_ALLOW_ORIGINS` with your Vercel domain and redeploy/restart the service.

## Vercel Frontend Deployment

A root `vercel.json` is included so Vercel can build from this repository.

Set environment variables in Vercel:

- `VITE_API_BASE_URL=https://<your-backend-domain>`

Set backend CORS to allow the Vercel domain:

- `CORS_ALLOW_ORIGINS=https://<your-vercel-domain>`

Optional alerting control:

- `NOTIFICATION_COOLDOWN_SECONDS=300`

## Notes

- Commercial connectors (Bloomberg/CapIQ/Factiva) are represented with PoC-friendly fallback behavior where credentials are unavailable.
- All outputs are advisory; no autonomous trading or balance-sheet execution occurs.
