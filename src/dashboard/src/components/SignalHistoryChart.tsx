import React, { useMemo } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  axisWidth,
  chartDomain,
  derivePrimaryMetric,
  displaySignalLabel,
  formatAxisTick,
  metricLabel,
  metricValue,
  thresholdLines,
} from "../lib/thresholds";
import type { SignalConfig, SignalSnapshot } from "../types";

const levelScore: Record<string, number> = {
  green: 0,
  yellow: 1,
  orange: 2,
  red: 3,
  black: 4,
};

const thresholdColor: Record<string, string> = {
  yellow: "#c88500",
  orange: "#dc6d1f",
  red: "#c92844",
  black: "#111927",
};

type Props = {
  signalId: string;
  signalConfig: SignalConfig | null;
  signalConfigs: SignalConfig[];
  points: SignalSnapshot[];
  signals: SignalSnapshot[];
  onSelectSignal: (signalId: string) => void;
};

function formatNumber(value: number | null, decimals = 4): string {
  if (value === null || !Number.isFinite(value)) {
    return "-";
  }
  return value.toFixed(decimals);
}

export function SignalHistoryChart({
  signalId,
  signalConfig,
  signalConfigs,
  points,
  signals,
  onSelectSignal,
}: Props) {
  const primaryMetric = derivePrimaryMetric(signalConfig);
  const selectedSignal = signals.find((signal) => signal.signal_id === signalId) ?? null;

  const data = useMemo(
    () =>
      points
        .map((point) => {
          const plotMetric = metricValue(point, primaryMetric);
          return {
            t: new Date(point.timestamp_utc).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
            ts: point.timestamp_utc,
            value: point.value,
            change: point.change,
            plotMetric,
            level: point.level,
          };
        })
        .filter((point) => point.plotMetric !== null),
    [points, primaryMetric],
  );

  const rankedSignals = useMemo(
    () =>
      [...signals]
        .sort((a, b) => {
          const bySeverity = (levelScore[b.level] ?? 0) - (levelScore[a.level] ?? 0);
          if (bySeverity !== 0) {
            return bySeverity;
          }
          return Math.abs(b.change) - Math.abs(a.change);
        })
        .slice(0, 16),
    [signals],
  );

  const chartLines = thresholdLines(signalConfig).filter((line) => line.level !== "black");
  const latest = points.length ? points[points.length - 1] : null;
  const previous = points.length > 1 ? points[points.length - 2] : null;
  const latestMetric = latest ? metricValue(latest, primaryMetric) : null;
  const metricSeries = data.map((point) => point.plotMetric as number);
  const windowHigh = metricSeries.length ? Math.max(...metricSeries) : null;
  const windowLow = metricSeries.length ? Math.min(...metricSeries) : null;
  const signalLabel = displaySignalLabel(signalConfig, signalId);
  const yDomain = useMemo(
    () => chartDomain(data.map((point) => point.plotMetric), chartLines, latestMetric),
    [data, chartLines, latestMetric],
  );
  const yAxisWidth = useMemo(() => axisWidth(yDomain, signalConfig?.unit), [signalConfig?.unit, yDomain]);

  const configMap = useMemo(
    () => new Map(signalConfigs.map((config) => [config.id, config])),
    [signalConfigs],
  );

  return (
    <section className="panel chart-panel history-revamp">
      <div className="section-head">
        <div>
          <h2>Signal History</h2>
          <span>Threshold-basis trend with live band overlays</span>
        </div>
        <div className="history-view-pills" aria-label="Demo view controls">
          <button type="button" className="history-view-pill active" disabled>
            Current
          </button>
          <button type="button" className="history-view-pill" disabled>
            Day
          </button>
          <button type="button" className="history-view-pill" disabled>
            Month
          </button>
          <button type="button" className="history-view-pill" disabled>
            Year
          </button>
        </div>
      </div>
      <p className="history-demo-note">Demo only: Day / Month / Year views are illustrative labels; separate historical datasets are not yet wired for those buttons.</p>
      <p className="history-selected">
        {selectedSignal
          ? `${signalLabel} • plotted on ${metricLabel(primaryMetric, signalConfig?.unit)}`
          : "Select a signal from the matrix or signal themes"}
      </p>

      <div className="history-stats">
        <article>
          <small>Current Threshold Metric</small>
          <strong>{formatNumber(latestMetric)}</strong>
        </article>
        <article>
          <small>Previous Value</small>
          <strong>{previous ? previous.value.toFixed(4) : "-"}</strong>
        </article>
        <article>
          <small>Range High</small>
          <strong>{formatNumber(windowHigh)}</strong>
        </article>
        <article>
          <small>Range Low</small>
          <strong>{formatNumber(windowLow)}</strong>
        </article>
      </div>

      <div className="signal-rail">
        {rankedSignals.map((signal) => {
          const config = configMap.get(signal.signal_id) ?? null;
          return (
            <button
              key={signal.signal_id}
              className={`signal-chip ${signal.signal_id === signalId ? "active" : ""}`}
              onClick={() => onSelectSignal(signal.signal_id)}
              title={displaySignalLabel(config, signal.signal_id)}
            >
              <span className="chip-title">{displaySignalLabel(config, signal.signal_id)}</span>
              <small className="chip-id">{metricLabel(derivePrimaryMetric(config), config?.unit)}</small>
              <small className={`lvl-text lvl-${signal.level}`}>{signal.level.toUpperCase()}</small>
            </button>
          );
        })}
      </div>

      <div className="chart-legend-inline">
        {chartLines.map((line) => (
          <span key={line.level} className={`threshold-tag threshold-tag-${line.level}`}>
            {line.level.toUpperCase()} @ {line.value.toFixed(2)}
          </span>
        ))}
      </div>

      <ResponsiveContainer width="100%" height={360}>
        <ComposedChart data={data} margin={{ top: 8, right: 10, left: 6, bottom: 0 }}>
          <defs>
            <linearGradient id="historyArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.24} />
              <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="4 6" stroke="#d7dce7" />
          <XAxis dataKey="t" tick={{ fontSize: 12 }} minTickGap={28} />
          <YAxis
            tick={{ fontSize: 12 }}
            width={yAxisWidth}
            tickMargin={8}
            domain={yDomain ?? ["auto", "auto"]}
            tickFormatter={(value) => formatAxisTick(Number(value), yDomain, signalConfig?.unit)}
          />
          <Tooltip
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as { ts?: string; plotMetric?: number; value?: number; change?: number } | undefined;
              if (!active || !point) {
                return null;
              }
              return (
                <div className="chart-tooltip">
                  <strong>{point.ts ? new Date(point.ts).toLocaleString() : "-"}</strong>
                  <span>{metricLabel(primaryMetric, signalConfig?.unit)}: {formatNumber(point.plotMetric ?? null)}</span>
                  <span>Current Value: {formatNumber(point.value ?? null)}</span>
                  <span>Delta vs Prior: {point.change !== undefined ? `${point.change >= 0 ? "+" : ""}${point.change.toFixed(4)}` : "-"}</span>
                </div>
              );
            }}
          />
          {chartLines.map((line) => (
            <ReferenceLine
              key={line.level}
              y={line.value}
              stroke={thresholdColor[line.level] ?? "#10253a"}
              strokeDasharray="6 4"
              label={{
                value: line.level.toUpperCase(),
                position: "insideTopRight",
                fill: thresholdColor[line.level] ?? "#10253a",
                fontSize: 11,
              }}
            />
          ))}
          <Area
            type="monotone"
            dataKey="plotMetric"
            name={metricLabel(primaryMetric, signalConfig?.unit)}
            stroke="#1d4ed8"
            fill="url(#historyArea)"
            strokeWidth={2.5}
          />
          <Line
            type="monotone"
            dataKey="plotMetric"
            stroke="#1d4ed8"
            dot={false}
            strokeWidth={2.4}
            name={metricLabel(primaryMetric, signalConfig?.unit)}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </section>
  );
}
