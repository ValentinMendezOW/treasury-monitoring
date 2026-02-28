# CIBC Treasury Liquidity Signal Monitoring & Escalation — AI Agent Build Prompt

---

## 🎯 Mission Statement

Build a **production-ready proof-of-concept** for CIBC's Treasury Liquidity Management Team: an AI-powered signal monitoring, alerting, and interpretation system that replaces the current manual/spreadsheet workflow with automated data ingestion, threshold evaluation, escalation routing, and an LLM-based interpretation agent that contextualizes alerts with historical and cross-market intelligence.

---

## 📐 Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                        DATA INGESTION LAYER                        │
│  Bloomberg API · CapitalIQ API · Factiva Sentiment · Web Scrapers  │
└──────────────────────────────┬───────────────────────────────────���──┘
                               ▼
┌─────────────────────────────────────────────────────���───────────────┐
│                     SIGNAL PROCESSING ENGINE                       │
│  Normalization · Time-Series Storage · Delta Calculation · Caching │
└──────────────────────────────┬──────────────────────────────────────┘
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                   THRESHOLD EVALUATION ENGINE                      │
│  Per-Signal Thresholds · Multi-Signal Correlation · Severity Tiers │
└──────────────────────────────┬──────────────────────────────────────┘
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                     ESCALATION ORCHESTRATOR                        │
│  Notification Routing · Email Generation · Crisis Team Activation  │
└──────────────────────────────┬──────────────────────────────────────┘
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                     INTERPRETATION AGENT (LLM)                     │
│  Historical Pattern Matching · Contagion Analysis · Brainstorming  │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 1. DATA INGESTION LAYER

### 1.1 Data Sources & Credentials Required

| Source | Data Points | Authentication Required | Notes |
|---|---|---|---|
| **Bloomberg B-PIPE / BLPAPI** | Equity Vol Index, CDS spreads, repo rates, secondary market spreads, stock price, FX rates | `Bloomberg API Key` + `Bloomberg Terminal License` or `B-PIPE subscription` | Bloomberg's `blpapi` Python SDK. CIBC must confirm entitlement level (Desktop API vs. B-PIPE server). |
| **S&P Capital IQ (CapIQ)** | Stock price, competitor CDS, credit metrics | `CapIQ API Key` + `CapIQ Pro license` | REST API via S&P Global Market Intelligence. Confirm CIBC's subscription tier covers programmatic access. |
| **Factiva (Dow Jones)** | Sentiment signals, news sentiment scores | `Factiva Sentiment Signals API Key` + `Dow Jones Developer Portal credentials` | Dow Jones DNA (Data, News, Analytics) platform. Requires enterprise agreement. |
| **Federal Reserve (FRED)** | Secured Overnight Financing Rate (SOFR), Fed Funds Rate | **Free** — `FRED API Key` (self-service) | `fredapi` Python package. No commercial license needed. |
| **Bank of England** | SONIA rate, UK repo rates | **Free** — public Statistical Interactive Database API | REST/CSV endpoints. No key required for most data. |
| **Web Scraping (fallback)** | Stock price, FX rates, public market data | None | Use `yfinance`, `Alpha Vantage` (free tier API key), or CIBC-approved alternatives as Bloomberg fallback for PoC. |

### 1.2 CIBC-Specific Adaptation Requirements

```yaml
cibc_identity:
  bloomberg_ticker: "CM CN Equity"        # CIBC on TSX
  bloomberg_ticker_nyse: "CM US Equity"   # CIBC on NYSE
  primary_currency: "CAD"
  secondary_currencies: ["USD", "EUR", "GBP", "JPY"]
  cds_entity: "Canadian Imperial Bank of Commerce"

  closest_competitors:                     # 5 closest peers for CDS/spread comparison
    - ticker: "RY CN Equity"               # Royal Bank of Canada
      name: "Royal Bank of Canada"
    - ticker: "TD CN Equity"               # TD Bank
      name: "Toronto-Dominion Bank"
    - ticker: "BNS CN Equity"              # Bank of Nova Scotia
      name: "Bank of Nova Scotia"
    - ticker: "BMO CN Equity"              # Bank of Montreal
      name: "Bank of Montreal"
    - ticker: "NA CN Equity"               # National Bank of Canada
      name: "National Bank of Canada"

  key_fx_pairs:
    - "USDCAD"
    - "EURCAD"
    - "GBPCAD"
    - "JPYCAD"

  debt_instruments:                        # Secondary market spread monitoring
    - "CIBC 3Y Senior Unsecured"
    - "CIBC 5Y Senior Unsecured"

  regulators:
    primary: "OSFI"                        # Office of the Superintendent of Financial Institutions
    secondary: ["Bank of Canada", "CDIC"]
```

---

## 2. SIGNAL DEFINITIONS & THRESHOLD MATRIX

### 2.1 Complete Signal Registry

Build each signal as a **modular, pluggable class** so new signals can be added via configuration without code changes.

```yaml
signals:

  # ─────────────────────────────────────────────
  # GROUP 1: OWN CREDIT POSITION (Leading Indicators)
  # ─────────────────────────────────────────────

  - id: "CIBC_STOCK_DAILY"
    name: "CIBC Stock Price — Daily Change"
    description: "Day-over-day percentage change in CIBC common equity price"
    source: "bloomberg"                    # primary
    fallback_source: "capitaliq"           # fallback
    bloomberg_field: "CHG_PCT_1D"
    ticker: "CM CN Equity"
    frequency: "realtime_15min"            # poll every 15 minutes during market hours
    unit: "percent"
    direction: "negative_is_bad"           # negative change = concern
    thresholds:
      green:  { abs_change_lte: 2.0, action: "none" }
      yellow: { abs_change_gt: 2.0, abs_change_lte: 5.0, action: "log_and_monitor" }
      orange: { abs_change_gt: 5.0, abs_change_lte: 7.0, action: "alert_senior_treasury" }
      red:    { abs_change_gt: 7.0, abs_change_lte: 10.0, action: "alert_treasury_head_and_cfo" }
      black:  { abs_change_gt: 10.0, action: "activate_crisis_team" }

  - id: "CIBC_STOCK_WEEKLY"
    name: "CIBC Stock Price — Weekly Change"
    source: "bloomberg"
    fallback_source: "capitaliq"
    bloomberg_field: "CHG_PCT_5D"
    ticker: "CM CN Equity"
    frequency: "daily_eod"
    unit: "percent"
    direction: "negative_is_bad"
    thresholds:
      green:  { abs_change_lte: 5.0, action: "none" }
      yellow: { abs_change_gt: 5.0, abs_change_lte: 10.0, action: "log_and_monitor" }
      orange: { abs_change_gt: 10.0, abs_change_lte: 15.0, action: "alert_senior_treasury" }
      red:    { abs_change_gt: 15.0, abs_change_lte: 20.0, action: "alert_treasury_head_and_cfo" }
      black:  { abs_change_gt: 20.0, action: "activate_crisis_team" }

  - id: "CIBC_CDS_5Y"
    name: "CIBC 5Y CDS Spread"
    description: "5-year Credit Default Swap spread for CIBC"
    source: "bloomberg"
    bloomberg_field: "CDS_SPREAD_5Y"
    ticker: "CIBC CDS USD SR 5Y D14"
    frequency: "daily_eod"
    unit: "bps"
    direction: "positive_is_bad"           # widening = concern
    thresholds:
      green:  { abs_level_lte: 75, daily_change_lte: 10, action: "none" }
      yellow: { abs_level_gt: 75, abs_level_lte: 125, action: "log_and_monitor" }
      orange: { abs_level_gt: 125, abs_level_lte: 200, action: "alert_senior_treasury" }
      red:    { abs_level_gt: 200, abs_level_lte: 350, action: "alert_treasury_head_and_cfo" }
      black:  { abs_level_gt: 350, action: "activate_crisis_team" }

  - id: "PEER_CDS_DIVERGENCE"
    name: "CDS Spread vs. Peer Average"
    description: "CIBC 5Y CDS minus average of 5 closest Canadian bank peers"
    source: "bloomberg"
    computed: true
    inputs: ["CIBC_CDS_5Y", "RY_CDS_5Y", "TD_CDS_5Y", "BNS_CDS_5Y", "BMO_CDS_5Y", "NA_CDS_5Y"]
    formula: "CIBC_CDS_5Y - mean(peers)"
    frequency: "daily_eod"
    unit: "bps"
    direction: "positive_is_bad"
    thresholds:
      green:  { divergence_lte: 15, action: "none" }
      yellow: { divergence_gt: 15, divergence_lte: 40, action: "log_and_monitor" }
      orange: { divergence_gt: 40, divergence_lte: 75, action: "alert_senior_treasury" }
      red:    { divergence_gt: 75, action: "alert_treasury_head_and_cfo" }

  - id: "CIBC_SECONDARY_SPREAD_3Y"
    name: "CIBC 3Y Senior Unsecured — Secondary Market Spread"
    source: "bloomberg"
    bloomberg_field: "YAS_ASW_SPREAD"
    frequency: "daily_eod"
    unit: "bps"
    direction: "positive_is_bad"
    thresholds:
      green:  { daily_widening_lte: 10, action: "none" }
      yellow: { daily_widening_gt: 10, daily_widening_lte: 25, action: "log_and_monitor" }
      orange: { daily_widening_gt: 25, daily_widening_lte: 50, action: "alert_senior_treasury" }
      red:    { daily_widening_gt: 50, action: "alert_treasury_head_and_cfo" }

  - id: "CIBC_SECONDARY_SPREAD_5Y"
    name: "CIBC 5Y Senior Unsecured — Secondary Market Spread"
    source: "bloomberg"
    bloomberg_field: "YAS_ASW_SPREAD"
    frequency: "daily_eod"
    unit: "bps"
    direction: "positive_is_bad"
    thresholds:
      green:  { daily_widening_lte: 10, action: "none" }
      yellow: { daily_widening_gt: 10, daily_widening_lte: 25, action: "log_and_monitor" }
      orange: { daily_widening_gt: 25, daily_widening_lte: 50, action: "alert_senior_treasury" }
      red:    { daily_widening_gt: 50, action: "alert_treasury_head_and_cfo" }

  # ─────────────────────────────────────────────
  # GROUP 2: MARKET-WIDE SIGNALS
  # ─────────────────────────────────────────────

  - id: "EQUITY_VOL_VIX"
    name: "CBOE Equity Market Volatility Index (VIX)"
    source: "bloomberg"
    fallback_source: "fred"
    ticker: "VIX Index"
    frequency: "realtime_15min"
    unit: "index_level"
    direction: "positive_is_bad"
    thresholds:
      green:  { level_lte: 20, action: "none" }
      yellow: { level_gt: 20, level_lte: 30, action: "log_and_monitor" }
      orange: { level_gt: 30, level_lte: 40, action: "alert_senior_treasury" }
      red:    { level_gt: 40, level_lte: 55, action: "alert_treasury_head_and_cfo" }
      black:  { level_gt: 55, action: "activate_crisis_team" }

  - id: "SOFR_RATE"
    name: "Secured Overnight Financing Rate (SOFR)"
    source: "fred"
    fallback_source: "bloomberg"
    fred_series: "SOFR"
    frequency: "daily_eod"
    unit: "percent"
    direction: "spike_is_bad"
    thresholds:
      green:  { daily_change_lte: 10, action: "none" }           # bps
      yellow: { daily_change_gt: 10, daily_change_lte: 25, action: "log_and_monitor" }
      orange: { daily_change_gt: 25, daily_change_lte: 50, action: "alert_senior_treasury" }
      red:    { daily_change_gt: 50, action: "alert_treasury_head_and_cfo" }

  - id: "BOE_SONIA"
    name: "Bank of England SONIA Rate"
    source: "boe_api"
    fallback_source: "bloomberg"
    frequency: "daily_eod"
    unit: "percent"
    direction: "spike_is_bad"
    thresholds:
      green:  { daily_change_lte: 10, action: "none" }
      yellow: { daily_change_gt: 10, daily_change_lte: 25, action: "log_and_monitor" }
      orange: { daily_change_gt: 25, daily_change_lte: 50, action: "alert_senior_treasury" }
      red:    { daily_change_gt: 50, action: "alert_treasury_head_and_cfo" }

  - id: "BOC_OVERNIGHT"
    name: "Bank of Canada Overnight Rate / CORRA"
    source: "boc_api"
    fallback_source: "bloomberg"
    frequency: "daily_eod"
    unit: "percent"
    direction: "spike_is_bad"
    thresholds:
      green:  { daily_change_lte: 10, action: "none" }
      yellow: { daily_change_gt: 10, daily_change_lte: 25, action: "log_and_monitor" }
      orange: { daily_change_gt: 25, daily_change_lte: 50, action: "alert_senior_treasury" }
      red:    { daily_change_gt: 50, action: "alert_treasury_head_and_cfo" }

  # ─────────────────────────────────────────────
  # GROUP 3: FX SIGNALS
  # ─────────────────────────────────────────────

  - id: "USDCAD_FX"
    name: "USD/CAD Exchange Rate"
    source: "bloomberg"
    fallback_source: "capitaliq"
    ticker: "USDCAD Curncy"
    frequency: "realtime_15min"
    unit: "rate"
    direction: "volatility_is_bad"
    thresholds:
      green:  { daily_pct_change_lte: 1.0, action: "none" }
      yellow: { daily_pct_change_gt: 1.0, daily_pct_change_lte: 2.5, action: "log_and_monitor" }
      orange: { daily_pct_change_gt: 2.5, daily_pct_change_lte: 4.0, action: "alert_senior_treasury" }
      red:    { daily_pct_change_gt: 4.0, action: "alert_treasury_head_and_cfo" }

  - id: "EURCAD_FX"
    name: "EUR/CAD Exchange Rate"
    source: "bloomberg"
    ticker: "EURCAD Curncy"
    frequency: "realtime_15min"
    unit: "rate"
    direction: "volatility_is_bad"
    thresholds:
      green:  { daily_pct_change_lte: 1.0, action: "none" }
      yellow: { daily_pct_change_gt: 1.0, daily_pct_change_lte: 2.5, action: "log_and_monitor" }
      orange: { daily_pct_change_gt: 2.5, daily_pct_change_lte: 4.0, action: "alert_senior_treasury" }
      red:    { daily_pct_change_gt: 4.0, action: "alert_treasury_head_and_cfo" }

  # ─────────────────────────────────────────────
  # GROUP 4: SENTIMENT / QUALITATIVE SIGNALS
  # ─────────────────────────────────────────────

  - id: "FACTIVA_SENTIMENT_CIBC"
    name: "Factiva Sentiment Score — CIBC"
    source: "factiva"
    entity: "Canadian Imperial Bank of Commerce"
    frequency: "hourly"
    unit: "sentiment_score"                # -1.0 to +1.0
    direction: "negative_is_bad"
    thresholds:
      green:  { score_gte: -0.1, action: "none" }
      yellow: { score_lt: -0.1, score_gte: -0.35, action: "log_and_monitor" }
      orange: { score_lt: -0.35, score_gte: -0.6, action: "alert_senior_treasury" }
      red:    { score_lt: -0.6, action: "alert_treasury_head_and_cfo" }

  - id: "FACTIVA_SENTIMENT_COUNTRY"
    name: "Factiva Sentiment — Emerging Market Sovereigns"
    source: "factiva"
    entities: ["Argentina", "Brazil", "Turkey", "South Africa", "Russia", "Mexico", "India"]
    frequency: "hourly"
    unit: "sentiment_score"
    direction: "negative_is_bad"
    thresholds:
      green:  { score_gte: -0.15, action: "none" }
      yellow: { score_lt: -0.15, score_gte: -0.4, action: "log_and_monitor" }
      orange: { score_lt: -0.4, score_gte: -0.65, action: "alert_senior_treasury" }
      red:    { score_lt: -0.65, action: "interpretation_agent_contagion_analysis" }
```

### 2.2 Multi-Signal Escalation Logic

```yaml
escalation_matrix:

  level_0_BAU:
    description: "Business As Usual"
    condition: "All signals GREEN"
    actions: ["standard_daily_report"]

  level_1_ELEVATED:
    description: "Elevated Monitoring"
    condition: ">=2 signals YELLOW or >=1 signal ORANGE"
    actions:
      - increase_polling_frequency_to_5min
      - generate_daily_situation_summary
      - email_liquidity_desk

  level_2_HEIGHTENED:
    description: "Heightened Alert"
    condition: ">=2 signals ORANGE or >=1 signal RED"
    actions:
      - increase_polling_frequency_to_1min
      - email_senior_treasury_management
      - email_cfo_office
      - trigger_interpretation_agent
      - prepare_contingency_funding_plan_draft

  level_3_CRISIS:
    description: "Liquidity Crisis Mode"
    condition: ">=2 signals RED or >=1 signal BLACK"
    actions:
      - activate_crisis_team_distribution_list
      - call_management_committee
      - trigger_interpretation_agent_full_analysis
      - signal_fpa_new_balance_sheet_required
      - signal_business_units_slow_growth
      - prepare_regulatory_notification_draft
      - log_all_actions_for_audit_trail
```

---

## 3. INTERPRETATION AGENT (LLM Layer)

This is the **differentiating feature**. When any signal crosses into ORANGE or above, the Interpretation Agent is invoked.

### 3.1 Agent Responsibilities

```yaml
interpretation_agent:
  model: "gpt-4o"                          # or Claude Sonnet — CIBC to confirm approved model
  context_window_strategy: "RAG"

  capabilities:
    - name: "historical_pattern_matching"
      description: >
        When a signal fires, search a curated knowledge base of historical financial
        crises and market events (1997 Asian Crisis, 1998 LTCM/Russia, 2007-2008 GFC,
        2020 COVID, 2023 SVB/CS, etc.) for analogous patterns.
      example: >
        "Argentina sovereign CDS widened 200bps today. Historical parallel: In 1997,
        Argentine stress preceded Brazilian contagion within 3-6 weeks, followed by
        broader EM debt sell-off. CIBC exposures to consider: Brazil trading desk,
        EM bond portfolio, correspondent banking relationships in LatAm."

    - name: "contagion_analysis"
      description: >
        Given a sovereign or sector stress signal, map potential transmission channels
        to CIBC's balance sheet using a pre-loaded exposure map.
      output: "Ranked list of CIBC business units / exposures at risk with rationale"

    - name: "brainstorm_defensive_actions"
      description: >
        Suggest preemptive risk management actions for Treasury's consideration.
        These are SUGGESTIONS only — never auto-executed.
      output: "Numbered list of potential defensive actions with pros/cons"

    - name: "draft_escalation_email"
      description: >
        Generate a professional, concise escalation email for the appropriate
        audience tier (desk → head of Treasury → CFO → management committee)
      output: "Ready-to-send email draft with signal summary, interpretation, and recommended actions"

  rag_knowledge_base:
    - "Historical financial crises database (1970-present)"
    - "CIBC internal exposure map by geography and asset class (provided by CIBC)"
    - "CIBC Contingency Funding Plan (CFP) document"
    - "OSFI Liquidity Adequacy Requirements (LAR) guideline"
    - "Basel III / BCBS liquidity framework"
    - "CIBC approved risk appetite statements"

  guardrails:
    - "Agent NEVER auto-executes trades or balance sheet actions"
    - "All outputs are ADVISORY and require human approval"
    - "Agent must cite sources for historical analogies"
    - "Agent must flag uncertainty levels in its analysis"
    - "All agent outputs logged for audit and regulatory compliance"
```

### 3.2 Example Prompt Template for the Interpretation Agent

```text
SYSTEM:
You are the CIBC Treasury Liquidity Intelligence Agent. You assist the Liquidity
Management Team by interpreting market signals, identifying historical parallels,
analyzing contagion risk, and suggesting defensive actions. You NEVER make decisions —
you provide analysis for human decision-makers. Cite all sources. Flag uncertainty.

CONTEXT (injected via RAG):
- Current signal dashboard state: {dashboard_json}
- CIBC exposure map: {exposure_map}
- Historical crises database matches: {rag_retrieved_crises}
- Current CFP activation status: {cfp_status}

USER (auto-generated by escalation engine):
The following signal(s) have breached threshold(s):

Signal: {signal_name}
Current Value: {current_value}
Threshold Breached: {threshold_level} ({threshold_color})
Change: {change_value} ({change_period})
Time: {timestamp_utc}

Additional signals currently in non-green state:
{other_active_signals_summary}

Please provide:
1. SITUATION ASSESSMENT (2-3 sentences)
2. HISTORICAL PARALLELS (if any, with dates and outcomes)
3. CONTAGION RISK MAP (which CIBC business lines / geographies could be affected)
4. SUGGESTED DEFENSIVE ACTIONS (ranked by urgency)
5. RECOMMENDED MONITORING ADDITIONS (any new signals to watch given this event)
6. DRAFT ESCALATION EMAIL for {escalation_tier}
```

---

## 4. TECHNICAL IMPLEMENTATION SPEC

### 4.1 Tech Stack

```yaml
backend:
  language: "Python 3.12+"
  framework: "FastAPI"
  task_queue: "Celery + Redis"             # for scheduled polling and async processing
  database: "PostgreSQL 16"                # time-series signal data, audit logs
  time_series: "TimescaleDB extension"     # optimized for signal storage/query
  cache: "Redis"                           # real-time signal state, dedup

llm_layer:
  orchestration: "LangChain or LlamaIndex"
  model: "OpenAI GPT-4o / Azure OpenAI"   # confirm CIBC approved vendor
  vector_store: "Pinecone or pgvector"     # for RAG knowledge base
  embeddings: "text-embedding-3-large"

frontend:
  framework: "React + TypeScript"
  dashboard: "Recharts or Tremor"          # real-time signal dashboard
  notifications: "Email (SMTP/SendGrid) + MS Teams webhook"

infrastructure:
  containerization: "Docker"
  orchestration: "Kubernetes (or CIBC internal platform)"
  ci_cd: "GitHub Actions"
  monitoring: "Prometheus + Grafana"
  secrets: "HashiCorp Vault or AWS Secrets Manager"
```

### 4.2 Core Module Breakdown

```
cibc-treasury-sentinel/
├── README.md
├── docker-compose.yml
├── pyproject.toml
│
├── config/
│   ├── signals.yaml              # Full signal registry (Section 2.1 above)
│   ├── thresholds.yaml           # Threshold definitions
│   ├── escalation.yaml           # Escalation matrix (Section 2.2)
│   ├── cibc_identity.yaml        # CIBC-specific config (Section 1.2)
│   └── secrets.env.example       # Template for API keys
│
├── src/
│   ├── ingestion/                # Data Ingestion Layer
│   │   ├── base.py               # Abstract DataSource class
│   │   ├── bloomberg.py          # Bloomberg BLPAPI connector
│   │   ├── capitaliq.py          # S&P CapitalIQ REST connector
│   │   ├── factiva.py            # Dow Jones DNA / Factiva connector
│   │   ├── fred.py               # FRED API connector
│   │   ├── boe.py                # Bank of England API connector
│   │   ├── boc.py                # Bank of Canada API connector
│   │   ├── yfinance_fallback.py  # yfinance fallback for PoC
│   │   └── scheduler.py          # Celery beat schedule for polling
│   │
│   ├── signals/                  # Signal Processing Engine
│   │   ├── registry.py           # Load signals from YAML config
│   │   ├── processor.py          # Normalize, compute deltas, derived signals
│   │   ├── state.py              # Current state machine (GREEN→YELLOW→...→BLACK)
│   │   └── timeseries.py         # TimescaleDB read/write
│   │
│   ├── thresholds/               # Threshold Evaluation Engine
│   │   ├── evaluator.py          # Compare current values against thresholds
│   │   ├── multi_signal.py       # Cross-signal correlation logic
│   │   └── escalation_level.py   # Compute current enterprise escalation level
│   │
│   ├── escalation/               # Escalation Orchestrator
│   │   ├���─ router.py             # Route alerts to correct audience
│   │   ├── email.py              # Email generation and sending
│   │   ├── teams.py              # MS Teams webhook integration
│   │   └── audit.py              # Log all escalation actions
│   │
│   ├── interpretation/           # LLM Interpretation Agent
│   │   ├── agent.py              # Main agent orchestration
│   │   ├── prompts.py            # Prompt templates (Section 3.2)
│   │   ├── rag.py                # RAG pipeline — vector search over knowledge base
│   │   ├── historical_crises.py  # Crisis pattern database
│   │   └── contagion.py          # Contagion mapping logic
│   │
│   ├── api/                      # FastAPI application
│   │   ├── main.py               # App entrypoint
│   │   ├── routes/
│   │   │   ├── dashboard.py      # GET /signals, GET /escalation-status
│   │   │   ├── config.py         # CRUD for thresholds / signals (admin)
│   │   │   └── agent.py          # POST /interpret (manual agent trigger)
│   │   └── websocket.py          # Real-time dashboard updates
│   │
│   └── dashboard/                # React frontend
│       ├── src/
│       │   ├── components/
│       │   │   ├── SignalGrid.tsx       # Color-coded signal matrix
│       │   │   ├── EscalationBanner.tsx # Current enterprise level
│       │   │   ├── TimeSeriesChart.tsx  # Historical signal charts
│       │   │   └── AgentPanel.tsx       # Interpretation agent output
│       │   └── App.tsx
│       └── package.json
│
├── knowledge_base/               # RAG source documents
│   ├── historical_crises/
│   │   ├── 1997_asian_crisis.md
│   │   ├── 1998_ltcm_russia.md
│   │   ├── 2007_2008_gfc.md
│   │   ├── 2020_covid.md
│   │   ├── 2023_svb_credit_suisse.md
│   │   └── ...
│   └── regulatory/
│       ├── osfi_lar_guideline.md
│       └── bcbs_liquidity.md
│
├── tests/
│   ├── test_ingestion/
│   ├── test_signals/
│   ├── test_thresholds/
│   ├── test_escalation/
│   ├── test_interpretation/
│   └── fixtures/                 # Mock Bloomberg/CapIQ responses
│
└── scripts/
    ├── seed_historical_crises.py # Load crisis knowledge base
    ├── simulate_crisis.py        # End-to-end test: simulate 2008-like scenario
    └── vibe_code_stock.py        # Quick stock price + CapIQ demo script
```

---

## 5. CREDENTIALS & ENVIRONMENT VARIABLES REQUIRED

```bash
# ─── Bloomberg ───
BLOOMBERG_API_HOST=localhost                    # or B-PIPE server
BLOOMBERG_API_PORT=8194

# ─── S&P Capital IQ ───
CAPITALIQ_API_KEY=<cibc-provided>
CAPITALIQ_BASE_URL=https://api-ciq.marketintelligence.spglobal.com

# ─── Factiva / Dow Jones DNA ───
FACTIVA_CLIENT_ID=<cibc-provided>
FACTIVA_CLIENT_SECRET=<cibc-provided>
FACTIVA_ACCOUNT_ID=<cibc-provided>

# ─── FRED (Free) ───
FRED_API_KEY=<self-service-from-fred.stlouisfed.org>

# ─── LLM / Azure OpenAI ───
AZURE_OPENAI_API_KEY=<cibc-azure-subscription>
AZURE_OPENAI_ENDPOINT=https://<cibc-instance>.openai.azure.com/
AZURE_OPENAI_DEPLOYMENT=gpt-4o
AZURE_OPENAI_API_VERSION=2024-12-01-preview

# ─── Vector Store ───
PINECONE_API_KEY=<if-using-pinecone>
# OR use pgvector (no additional key, same PostgreSQL instance)

# ─── Database ───
DATABASE_URL=postgresql://user:pass@localhost:5432/treasury_sentinel
REDIS_URL=redis://localhost:6379/0

# ─── Notifications ───
SMTP_HOST=<cibc-smtp-server>
SMTP_PORT=587
SMTP_USER=treasury-sentinel@cibc.com
SMTP_PASSWORD=<provided>
TEAMS_WEBHOOK_URL=https://outlook.office.com/webhook/<cibc-teams-channel>

# ─── Application ───
ENVIRONMENT=development                        # development | staging | production
LOG_LEVEL=INFO
POLLING_INTERVAL_SECONDS=900                   # default 15 min, overridden per signal
```

---

## 6. PRE-REQUISITES CHECKLIST — WHAT WE NEED 

```markdown
- [ ] Bloomberg API access confirmation (Desktop API or B-PIPE) + entitlement scope
- [ ] S&P Capital IQ API credentials and subscription tier confirmation
- [ ] Factiva / Dow Jones DNA API credentials
- [ ] Azure OpenAI instance provisioned (or approved LLM vendor confirmed)
- [ ] CIBC exposure map by geography and asset class (for contagion analysis)
- [ ] Current Contingency Funding Plan (CFP) document (for RAG knowledge base)
- [ ] Current signal list and thresholds approved by the firm (to validate/refine the proposed thresholds above)
- [ ] Approved escalation distribution lists (email addresses / Teams channels per tier)
- [ ] CIBC IT/Security review of proposed tech stack and cloud deployment model
- [ ] SMTP relay or approved email sending mechanism
- [ ] Confirmation of 5 closest peer banks (proposed: RBC, TD, BNS, BMO, National Bank)
- [ ] Data residency and regulatory requirements (OSFI expectations on AI/cloud usage)
```

---