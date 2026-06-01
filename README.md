# CFP Market Monitoring and Escalation Orchestrator

## Executive Summary
CFP Market Monitoring and Escalation Orchestrator is a generalized treasury risk command center that combines:
- automated market/sentiment signal ingestion,
- deterministic threshold and escalation logic,
- historical replay and scenario simulation,
- interpretation support, and
- an external finance LLM chat tool for market context.

Current production topology:
- Frontend: Vercel (React + TypeScript)
- Backend: Render (FastAPI)

## Stakeholder Debrief (Executive)
### Objective
Deliver a demo-ready treasury monitoring platform that can show real-time risk posture, explain why alerts are firing, allow operators to adjust threshold policy live, and test both instant stress presets and historical pathways.

### What Has Been Delivered
- End-to-end signal pipeline with fallback data sources and derived metrics.
- Deterministic threshold engine with explicit severity states (`green` -> `black`).
- Enterprise escalation routing with cooldown suppression and audit logging.
- Full-width executive UI with clickable matrix, hotspots, group health, threshold-basis history charts, replay timeline, stress preset lab, interpretation workbench, external LLM tool, and methodology.
- Live threshold control path for editing, saving, and resetting the green / amber / red / black policy per signal.
- External finance LLM integration with conversational context and graceful fallback behavior.
- Historical replay capabilities using both free historical market data and preloaded synthetic demo presets.

### Stability and Reliability Improvements
- Added backend fallback behavior to avoid hard failures when live external sources are unavailable.
- Added preloaded replay presets for smooth demos without waiting for fresh data pulls.
- Added signal-threshold override persistence and reset endpoints for live demo control.
- Fixed a production blank-screen regression caused by a chart axis invariant in replay rendering.
- Hardened replay chart input handling to ignore malformed/non-finite points.
- Changed boot flow so the dashboard hydrates current stored state first, then refreshes in the background.

### Current Outcome
The application is now suitable for stakeholder demos: it loads reliably, supports interactive exploration, and provides multiple paths (live + synthetic) to demonstrate alert behavior over time.

## Progress So Far
- Automated signal registry and ingestion with configurable connectors and source fallback logic.
- Threshold and delta logic hardening (finite-value guards, normalized movement metrics, deterministic rule matching).
- Escalation orchestration with tier actions and suppression controls.
- Persistent signal/audit history for traceability.
- Interpretation workflow (local retrieval + deterministic advisory generation; no OpenAI key required).
- External LLM market context module with suggested prompts, sentiment metadata, citations, and collapsible rationale.
- Historical replay timeline with play/step controls, threshold overlays, and demo presets.
- Live threshold editor with save/reset controls against the running backend.

## Live Deployment Model
### Frontend (Vercel)
- Uses root `vercel.json`
- Build: `cd src/dashboard && npm install && npm run build`
- Output: `src/dashboard/dist`
- Required env var:
  - `VITE_API_BASE_URL=https://<your-render-api-domain>`

### Backend (Render)
- Blueprint: `render.yaml`
- Start command: `uvicorn src.api.main:app --host 0.0.0.0 --port $PORT`
- Health check: `/health`
- Required env var:
  - `CORS_ALLOW_ORIGINS=https://<your-vercel-domain>`
- Optional but recommended:
  - `PPLX_API_KEY=<your-llm-provider-key>`
  - `PPLX_FINANCE_MODEL=sonar-pro`
  - `PPLX_FINANCE_RECENCY=day`
  - `PPLX_FINANCE_TTL_SECONDS=300`
  - `NOTIFICATION_COOLDOWN_SECONDS=300`
  - `PRESENTATION_PROFILE=cibc` or `PRESENTATION_PROFILE=generic`

## Operator Runbook (Redeploy)
### Branding Profile
- Default mode is `PRESENTATION_PROFILE=cibc`, which preserves the current institution-specific demo.
- Use `PRESENTATION_PROFILE=generic` on Render to mask institution-specific display labels, suggested LLM questions, and LLM prompt framing while keeping the internal signal IDs and scenario logic unchanged.
- The active profile is shown as read-only status in the collapsed methodology/settings panel.

### Render (backend)
1. Open Render service `treasury-monitoring-api`.
2. Click `Manual Deploy` -> `Deploy latest commit`.
3. Wait for `/health` to return `{"status":"ok"}`.

### Vercel (frontend)
1. Open Vercel project `treasury-monitoring`.
2. Go to `Deployments`.
3. Click the latest deployment (or three dots) -> `Redeploy`.
4. Hard-refresh browser after completion.

## Demo Flow (Recommended)
1. Run `Run Live Scan` to refresh current state.
2. Open `Active Hotspots` and click stressed signals.
3. Review `Signal History` using threshold-basis charts and horizontal threshold lines.
4. Use `Preloaded Stress Presets` for instant KPI/state demos.
5. In `Historical Replay Timeline`, choose a preset and step through frames.
6. Open the methodology panel to review KPI ranges and, if needed, adjust thresholds live.
7. Use `Interpretation Agent Workbench` to generate advisory output.
8. Use the `LLM Market Context Tool` for cited external market context tied to the monitored institution.

## API Endpoints (Operational)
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
- `POST /historical-replay/load-demo`
- `GET /historical-replay/demo-presets`
- `GET /historical-replay/meta`
- `GET /historical-replay/frames`
- `GET /historical-replay/frame/{frame_index}`
- `GET /historical-replay/signal/{signal_id}`
- `POST /perplexity-finance/query`
- `POST /config/signals/{signal_id}/thresholds`
- `DELETE /config/signals/{signal_id}/thresholds`

External LLM behavior:
- If `PPLX_API_KEY` is valid, queries use the live external finance model with citations.
- If the provider is unavailable, backend returns a graceful local fallback response for demo continuity.

Note: API root `/` is not a product page. Use `/health` for liveness and `/docs` for Swagger.

## Quick Start (Local)
Backend:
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

## Historical Replay Data Options
### Option A: Build via API (free sources)
```bash
curl -X POST "http://127.0.0.1:8000/historical-replay/build" \
  -H "content-type: application/json" \
  -d '{"days":260,"refresh_market_data":true}'
```

### Option B: Manual dump workflow
```bash
python scripts/fetch_historical_market_dump.py --days 260 --output data/historical_market_dump.json
```

```bash
curl -X POST "http://127.0.0.1:8000/historical-replay/build" \
  -H "content-type: application/json" \
  -d '{"days":260,"refresh_market_data":false,"dump_path":"data/historical_market_dump.json"}'
```

## Methodology and What the App Shows
### Monitoring methodology
1. Ingest data from configured sources (with fallback paths).
2. Normalize values and compute deltas/derived signals.
3. Evaluate per-signal thresholds using predicate logic.
4. Assign severity/action (`green`, `yellow`, `orange`, `red`, `black`).
5. Compute enterprise escalation tier and action bundle.
6. Persist signal + audit history for traceability.
7. Provide interpretation and external LLM context for decision support.

### Threshold basis and color methodology
- Each signal is evaluated on its own monitored metric, not always the raw observed value.
- Example: CDS spreads are evaluated on spread level, FX pairs on percent move, rates on daily change, and sentiment on score.
- The history and replay charts now plot that monitored metric and draw horizontal threshold lines for the non-green bands.
- Thresholds are user-adjustable from the methodology panel and persist on the running backend until reset.

### KPI ranges shown in the app
- `Total Signals`: coverage expectation against configured registry count.
- `Non-Green Signals`: `green 0-1`, `yellow 2-4`, `orange 5-6`, `red 7-8`, `black 9+`.
- `Critical Signals`: `green 0`, `yellow 1`, `orange 2`, `red 3`, `black 4+`.
- `CFP Stress Score`: aggregate weighted severity score with `green 0-3`, `yellow 4-8`, `orange 9-13`, `red 14-18`, `black 19+`.

### Delta definition
- `Cycle Delta` means change versus the previous observation for the signal.
- For vendor fields that are already change-series, such as daily or weekly stock moves, the feed value itself is the cycle delta.

### Signal domains
- Credit/funding stress
- Rates and liquidity conditions
- FX movement
- Sentiment and macro context

### Threshold and delta integrity controls
- Finite-value checks and non-numeric protection.
- Direction-aware risk scoring (positive/negative/volatility sensitive).
- Boundary/tolerance protections for stable state transitions.
- Deterministic severity ordering to avoid ambiguous outcomes.

### Escalation and governance controls
- Tiered escalation with explicit action mapping.
- Cooldown suppression to reduce alert fatigue.
- Full audit feed for cycle-by-cycle explainability.

### UI mapping
- Hero/KPIs: enterprise status and severity concentration.
- Signal Matrix + Group Health + Hotspots: triage surface.
- Signal History + Replay Timeline: temporal and trigger analysis using threshold-basis metrics.
- Preloaded Stress Presets: instant current-state stress testing with expected KPI ranges.
- Interpretation Workbench: advisory narrative.
- Audit Feed: governance and traceability.
- LLM Market Context Tool: cited external context aligned to the monitored institution.
- Methodology Panel: in-app control explanation, KPI ranges, and live threshold editing.

## Repository Structure
- `src/api` FastAPI routes and app wiring
- `src/ingestion` data connectors and external integrations
- `src/signals` normalization, state, and time-series persistence
- `src/thresholds` threshold evaluator and escalation inputs
- `src/escalation` routing, notifications, audit plumbing
- `src/interpretation` retrieval/advisory logic
- `src/historical` replay builder and presets
- `src/dashboard` React frontend
- `config` signal and threshold configuration

## Data Source Transparency (Current State)
This section is intentionally maintained as a living inventory and will be updated as additional production-grade feeds are integrated.

### Real/Live pulls
- `SOFR_RATE`: FRED API (`fred`)
- `BOE_SONIA`: Bank of England API (`boe_api`)
- `BOC_OVERNIGHT`: Bank of Canada API (`boc_api`)
- `CIBC_STOCK_DAILY`, `CIBC_STOCK_WEEKLY`, `EQUITY_VOL_VIX`, `USDCAD_FX`, `EURCAD_FX`: Yahoo Finance endpoints through Bloomberg/CapIQ fallback wrappers (not direct Bloomberg/CapIQ terminals)
- External LLM chat (`/perplexity-finance/query`): live provider response when `PPLX_API_KEY` is configured

### Synthetic / derived / fallback
- `CIBC_CDS_5Y`, `RY_CDS_5Y`, `TD_CDS_5Y`, `BNS_CDS_5Y`, `BMO_CDS_5Y`, `NA_CDS_5Y`: synthetic CDS proxy series (no direct live CDS feed yet)
- `CIBC_SECONDARY_SPREAD_3Y`, `CIBC_SECONDARY_SPREAD_5Y`: synthetic spread proxy series
- `PEER_CDS_DIVERGENCE`: computed signal derived from peer CDS set
- `FACTIVA_SENTIMENT_CIBC`, `FACTIVA_SENTIMENT_COUNTRY`: configured for `perplexity_finance` with `factiva` fallback; cycle ingestion defaults to fallback unless `ENABLE_PERPLEXITY_SIGNAL_INGESTION=true`

### Update policy
- As new data providers are added, this section should be updated in the same PR/commit that introduces the connector and signal mapping change.
