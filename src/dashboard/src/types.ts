export type Level = "green" | "yellow" | "orange" | "red" | "black";

export type ThresholdRule = Record<string, number | string>;

export type SignalConfig = {
  id: string;
  display_id?: string;
  name: string;
  description?: string;
  source: string;
  fallback_source?: string;
  frequency?: string;
  unit?: string;
  direction?: string;
  thresholds: Partial<Record<Level, ThresholdRule>>;
};

export type PresentationConfig = {
  profile: string;
  show_institution_branding: boolean;
  institution_name: string;
  generic_institution_name: string;
  generic_institution_reference: string;
  controlled_by: string;
  signal_aliases: Record<string, string>;
  text_replacements: Record<string, string>;
};

export type SignalSnapshot = {
  signal_id: string;
  name: string;
  timestamp_utc: string;
  value: number;
  previous_value: number | null;
  change: number;
  pct_change: number;
  level: Level;
  action: string;
  source: string;
  metrics: Record<string, number>;
};

export type EscalationCounts = {
  green: number;
  yellow: number;
  orange: number;
  red: number;
  black: number;
};

export type EscalationStatus = {
  escalation_level: string;
  actions: string[];
  counts: EscalationCounts;
};

export type GroupHealth = {
  group: string;
  signals: number;
  non_green: number;
  worst_level: Level;
  avg_abs_change: number;
  members: string[];
};

export type DashboardState = {
  timestamp_utc: string;
  signals: SignalSnapshot[];
  escalation: EscalationStatus;
  group_health: GroupHealth[];
  active_hotspots: SignalSnapshot[];
  last_cycle: {
    timestamp_utc: string;
    escalation_level: string;
  } | null;
};

export type InterpretationResult = {
  situation_assessment: string;
  historical_parallels: Array<{ event: string; analogy: string }>;
  contagion_risk_map: Array<{ exposure: string; rationale: string }>;
  suggested_defensive_actions: string[];
  recommended_monitoring_additions: string[];
  draft_escalation_email: string;
  uncertainty: string;
  citations: string[];
};

export type ScenarioTemplate = {
  id: string;
  name: string;
  description: string;
  expected_level: string;
  stress_tier?: string;
  focus_signals?: string[];
  expected_kpis?: Record<string, string>;
  overrides: Record<string, number>;
};

export type AuditEvent = {
  event_type: string;
  timestamp_utc: string;
  payload: Record<string, unknown>;
};

export type HistoricalReplayMeta = {
  built_at_utc: string;
  market_data_source: string;
  synthetic_preset?: string;
  market_dump_path: string;
  frames: number;
  start_timestamp_utc: string;
  end_timestamp_utc: string;
  signals: string[];
};

export type HistoricalReplayPreset = {
  id: string;
  name: string;
  description: string;
  expected_level?: string;
};

export type HistoricalReplayHotspot = {
  signal_id: string;
  level: Level;
  value: number;
  change: number;
  action: string;
};

export type HistoricalReplayFrame = {
  index: number;
  timestamp_utc: string;
  escalation_level: string;
  actions: string[];
  counts: EscalationCounts;
  triggered_signals: string[];
  hotspots: HistoricalReplayHotspot[];
};

export type HistoricalReplayFrameDetail = HistoricalReplayFrame & {
  snapshots: SignalSnapshot[];
};

export type HistoricalReplaySignalPoint = {
  index: number;
  timestamp_utc: string;
  name?: string;
  value: number;
  previous_value?: number | null;
  change: number;
  pct_change?: number;
  level: Level;
  action: string;
  source?: string;
  metrics?: Record<string, number>;
};

export type PerplexityFinanceAnswer = {
  answer: string;
  sentiment_label: "bullish" | "neutral" | "bearish";
  sentiment_score: number;
  confidence: number | null;
  key_drivers: string[];
  citations: string[];
  model: string;
  recency: string;
  fallback_mode?: boolean;
  configuration_hint?: string;
  error_reason?: string;
};

export type PerplexityChatHistoryTurn = {
  role: "user" | "assistant";
  content: string;
};
