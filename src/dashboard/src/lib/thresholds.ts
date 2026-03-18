import type {
  HistoricalReplaySignalPoint,
  Level,
  SignalConfig,
  SignalSnapshot,
  ThresholdRule,
} from "../types";

export type ThresholdPoint = SignalSnapshot | HistoricalReplaySignalPoint;
export type ThresholdOperator = "gt" | "gte" | "lt" | "lte";
export type ThresholdCondition = {
  metric: string;
  op: ThresholdOperator;
  value: number;
};

export type ThresholdEditorCondition = {
  metric: string;
  op: ThresholdOperator;
  value: string;
};

export type ThresholdEditorRow = {
  level: Level;
  conditions: [ThresholdEditorCondition, ThresholdEditorCondition];
  action: string;
};

export const LEVEL_ORDER: Level[] = ["green", "yellow", "orange", "red", "black"];
export const ALERT_LEVELS: Level[] = ["yellow", "orange", "red", "black"];

export const METRIC_OPTIONS = [
  "level",
  "abs_level",
  "abs_change",
  "daily_change",
  "daily_widening",
  "daily_pct_change",
  "negative_move",
  "positive_move",
  "directional_risk",
  "score",
  "divergence",
] as const;

export const OPERATOR_OPTIONS: ThresholdOperator[] = ["gt", "gte", "lt", "lte"];

const METRIC_LABELS: Record<string, string> = {
  level: "Current Value",
  abs_level: "Absolute Value",
  abs_change: "Absolute Cycle Delta",
  daily_change: "Daily Change",
  daily_widening: "Daily Widening",
  daily_pct_change: "Daily Percent Move",
  negative_move: "Negative Move",
  positive_move: "Positive Move",
  directional_risk: "Directional Risk",
  score: "Sentiment Score",
  divergence: "Peer Divergence",
};

const OPERATOR_LABELS: Record<ThresholdOperator, string> = {
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function finiteOrNull(value: unknown): number | null {
  return isFiniteNumber(value) ? value : null;
}

export function conditionsFromRule(rule?: ThresholdRule): ThresholdCondition[] {
  if (!rule) {
    return [];
  }
  const conditions: ThresholdCondition[] = [];
  for (const [key, raw] of Object.entries(rule)) {
    if (key === "action" || !key.includes("_")) {
      continue;
    }
    const [metric, opRaw] = key.split(/_(?=[^_]+$)/);
    if (!metric || !OPERATOR_OPTIONS.includes(opRaw as ThresholdOperator)) {
      continue;
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      continue;
    }
    conditions.push({
      metric,
      op: opRaw as ThresholdOperator,
      value,
    });
  }
  return conditions;
}

export function derivePrimaryMetric(config: SignalConfig | null): string {
  if (!config) {
    return "level";
  }
  const counts = new Map<string, number>();
  for (const level of ALERT_LEVELS) {
    const rule = config.thresholds[level];
    for (const condition of conditionsFromRule(rule)) {
      counts.set(condition.metric, (counts.get(condition.metric) ?? 0) + 1);
    }
  }
  let bestMetric = "level";
  let bestCount = -1;
  for (const metric of METRIC_OPTIONS) {
    const count = counts.get(metric) ?? 0;
    if (count > bestCount) {
      bestMetric = metric;
      bestCount = count;
    }
  }
  return bestMetric;
}

export function metricLabel(metric: string, unit?: string): string {
  const base = METRIC_LABELS[metric] ?? metric.replaceAll("_", " ");
  const suffix = metricUnitSuffix(metric, unit);
  return suffix ? `${base} (${suffix})` : base;
}

export function operatorLabel(op: ThresholdOperator): string {
  const labels: Record<ThresholdOperator, string> = {
    gt: "Greater than",
    gte: "Greater than or equal",
    lt: "Less than",
    lte: "Less than or equal",
  };
  return labels[op];
}

export function metricUnitSuffix(metric: string, unit?: string): string {
  if (metric === "daily_change" && (unit === "percent" || unit === "rate")) {
    return "bps";
  }
  if (metric === "daily_pct_change" || metric === "abs_change") {
    return unit === "bps" ? "bps" : "%";
  }
  if (metric === "score") {
    return "score";
  }
  if (metric === "divergence" || metric === "daily_widening") {
    return "bps";
  }
  return unit ?? "";
}

export function metricValue(point: ThresholdPoint, metric: string): number | null {
  const metrics = point.metrics ?? {};
  const directMetric = finiteOrNull(metrics[metric]);
  if (directMetric !== null) {
    return directMetric;
  }

  if (metric === "level") {
    return finiteOrNull(point.value);
  }
  if (metric === "abs_level") {
    return finiteOrNull(point.value) !== null ? Math.abs(point.value) : null;
  }
  if (metric === "abs_change") {
    return finiteOrNull(point.change) !== null ? Math.abs(point.change) : null;
  }
  if (metric === "daily_change") {
    return finiteOrNull(point.change) !== null ? Math.abs(point.change) : null;
  }
  if (metric === "daily_widening") {
    return finiteOrNull(point.change) !== null ? Math.max(point.change, 0) : null;
  }
  if (metric === "daily_pct_change") {
    return finiteOrNull(point.pct_change) !== null ? Math.abs(point.pct_change ?? 0) : null;
  }
  if (metric === "negative_move") {
    return finiteOrNull(point.change) !== null ? Math.max(-(point.change ?? 0), 0) : null;
  }
  if (metric === "positive_move") {
    return finiteOrNull(point.change) !== null ? Math.max(point.change ?? 0, 0) : null;
  }
  if (metric === "directional_risk") {
    return finiteOrNull(point.change) !== null ? Math.abs(point.change ?? 0) : null;
  }
  if (metric === "score" || metric === "divergence") {
    return finiteOrNull(point.value);
  }
  return finiteOrNull(point.value);
}

function thresholdOrientation(config: SignalConfig | null): "higher" | "lower" {
  if (!config) {
    return "higher";
  }
  const direction = (config.direction ?? "").toLowerCase();
  if (direction === "negative_is_bad") {
    return "lower";
  }
  return "higher";
}

export function thresholdLines(config: SignalConfig | null): Array<{ level: Level; value: number }> {
  if (!config) {
    return [];
  }
  const metric = derivePrimaryMetric(config);
  const orientation = thresholdOrientation(config);

  return ALERT_LEVELS.map((level) => {
    const conditions = conditionsFromRule(config.thresholds[level]).filter((item) => item.metric === metric);
    if (!conditions.length) {
      return null;
    }
    const gtLike = conditions.filter((item) => item.op === "gt" || item.op === "gte").map((item) => item.value);
    const ltLike = conditions.filter((item) => item.op === "lt" || item.op === "lte").map((item) => item.value);

    let value: number | null = null;
    if (orientation === "higher") {
      if (gtLike.length) {
        value = Math.min(...gtLike);
      } else if (ltLike.length) {
        value = Math.max(...ltLike);
      }
    } else {
      if (ltLike.length) {
        value = Math.max(...ltLike);
      } else if (gtLike.length) {
        value = Math.min(...gtLike);
      }
    }

    return value === null ? null : { level, value };
  }).filter((item): item is { level: Level; value: number } => item !== null);
}

export function chartDomain(
  values: Array<number | null | undefined>,
  thresholds: Array<{ level: Level; value: number }>,
  currentValue?: number | null,
): [number, number] | undefined {
  const finiteValues = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (!finiteValues.length) {
    return undefined;
  }

  const current = typeof currentValue === "number" && Number.isFinite(currentValue) ? currentValue : finiteValues[finiteValues.length - 1];
  const sortedThresholds = [...thresholds]
    .map((item) => item.value)
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);

  const dataMin = Math.min(...finiteValues);
  const dataMax = Math.max(...finiteValues);

  const lower = [...sortedThresholds].reverse().find((value) => value <= current);
  const upper = sortedThresholds.find((value) => value >= current);

  let minBound = Math.min(dataMin, lower ?? dataMin);
  let maxBound = Math.max(dataMax, upper ?? dataMax);

  const dataSpan = Math.max(dataMax - dataMin, Math.abs(current || 1) * 0.01, 0.02);
  const thresholdGap = upper !== undefined && lower !== undefined ? upper - lower : 0;
  const thresholdFarAway =
    (upper !== undefined && upper - dataMax > dataSpan * 6) ||
    (lower !== undefined && dataMin - lower > dataSpan * 6) ||
    thresholdGap > dataSpan * 12;

  if (thresholdFarAway) {
    minBound = dataMin;
    maxBound = dataMax;
  }

  const span = Math.max(maxBound - minBound, dataSpan);
  const padding = Math.max(span * 0.18, Math.abs(current || 1) * 0.005, 0.01);
  return [minBound - padding, maxBound + padding];
}

export function ruleSummary(rule?: ThresholdRule, unit?: string): string {
  const conditions = conditionsFromRule(rule);
  if (!conditions.length) {
    return "No metric predicates configured";
  }
  return conditions
    .map((condition) => `${metricLabel(condition.metric, unit)} ${OPERATOR_LABELS[condition.op]} ${condition.value}`)
    .join(" and ");
}

export function displaySignalLabel(config: SignalConfig | null, signalId: string): string {
  if (!config) {
    return signalId;
  }
  if (signalId === "CIBC_CDS_5Y") {
    return `${config.name} (${signalId})`;
  }
  return config.name;
}

export function buildThresholdEditorRows(config: SignalConfig | null): ThresholdEditorRow[] {
  return LEVEL_ORDER.map((level) => {
    const conditions = conditionsFromRule(config?.thresholds[level]).slice(0, 2);
    return {
      level,
      conditions: [
        {
          metric: conditions[0]?.metric ?? derivePrimaryMetric(config),
          op: conditions[0]?.op ?? "gt",
          value: conditions[0] ? String(conditions[0].value) : "",
        },
        {
          metric: conditions[1]?.metric ?? derivePrimaryMetric(config),
          op: conditions[1]?.op ?? "lte",
          value: conditions[1] ? String(conditions[1].value) : "",
        },
      ],
      action: String(config?.thresholds[level]?.action ?? "none"),
    };
  });
}

export function rowsToThresholds(rows: ThresholdEditorRow[]): Partial<Record<Level, ThresholdRule>> {
  const payload: Partial<Record<Level, ThresholdRule>> = {};
  for (const row of rows) {
    const nextRule: ThresholdRule = {
      action: row.action.trim() || "none",
    };
    for (const condition of row.conditions) {
      const metric = condition.metric.trim();
      const rawValue = condition.value.trim();
      if (!metric || !rawValue) {
        continue;
      }
      const numericValue = Number(rawValue);
      if (!Number.isFinite(numericValue)) {
        continue;
      }
      nextRule[`${metric}_${condition.op}`] = numericValue;
    }
    payload[row.level] = nextRule;
  }
  return payload;
}
