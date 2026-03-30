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
import type {
  HistoricalReplayFrame,
  HistoricalReplayMeta,
  HistoricalReplayPreset,
  HistoricalReplaySignalPoint,
  SignalConfig,
} from "../types";

const thresholdColor: Record<string, string> = {
  yellow: "#c88500",
  orange: "#dc6d1f",
  red: "#c92844",
  black: "#111927",
};

type Props = {
  frames: HistoricalReplayFrame[];
  signalPoints: HistoricalReplaySignalPoint[];
  selectedFrameIndex: number;
  selectedSignalId: string;
  selectedSignalConfig: SignalConfig | null;
  signalConfigs: SignalConfig[];
  availableSignalIds: string[];
  demoPresets: HistoricalReplayPreset[];
  selectedDemoPreset: string;
  building: boolean;
  loadingDemo: boolean;
  playing: boolean;
  meta: HistoricalReplayMeta | null;
  onBuild: () => void;
  onLoadDemo: () => void;
  onTogglePlay: () => void;
  onStep: (delta: number) => void;
  onSelectFrame: (index: number) => void;
  onSelectSignal: (signalId: string) => void;
  onSelectDemoPreset: (presetId: string) => void;
};

function formatNumber(value: number | null, decimals = 4): string {
  if (value === null || !Number.isFinite(value)) {
    return "-";
  }
  return value.toFixed(decimals);
}

function dayCountLabel(count: number): string {
  if (!count) {
    return "No days";
  }
  return `${count} ${count === 1 ? "day" : "days"}`;
}

export function HistoricalReplayLab({
  frames,
  signalPoints,
  selectedFrameIndex,
  selectedSignalId,
  selectedSignalConfig,
  signalConfigs,
  availableSignalIds,
  demoPresets,
  selectedDemoPreset,
  building,
  loadingDemo,
  playing,
  meta,
  onBuild,
  onLoadDemo,
  onTogglePlay,
  onStep,
  onSelectFrame,
  onSelectSignal,
  onSelectDemoPreset,
}: Props) {
  const selectedFrame = frames.find((frame) => frame.index === selectedFrameIndex) ?? null;
  const primaryMetric = derivePrimaryMetric(selectedSignalConfig);
  const lines = thresholdLines(selectedSignalConfig).filter((line) => line.level !== "black");
  const configMap = useMemo(
    () => new Map(signalConfigs.map((config) => [config.id, config])),
    [signalConfigs],
  );
  const selectedPreset = demoPresets.find((preset) => preset.id === selectedDemoPreset) ?? null;

  const chartRows = useMemo(
    () =>
      signalPoints
        .map((point) => {
          const plotMetric = metricValue(point, primaryMetric);
          return {
            index: point.index,
            timestamp_utc: point.timestamp_utc,
            plotMetric,
            value: point.value,
            change: point.change,
          };
        })
        .filter((point) => point.plotMetric !== null),
    [signalPoints, primaryMetric],
  );

  const latestReplayPoint = signalPoints.length ? signalPoints[signalPoints.length - 1] : null;
  const latestMetric = latestReplayPoint ? metricValue(latestReplayPoint, primaryMetric) : null;
  const yDomain = useMemo(
    () => chartDomain(chartRows.map((row) => row.plotMetric), lines, latestMetric),
    [chartRows, lines, latestMetric],
  );
  const yAxisWidth = useMemo(() => axisWidth(yDomain, selectedSignalConfig?.unit), [selectedSignalConfig?.unit, yDomain]);
  const minFrameIndex = frames.length ? frames[0].index : 0;
  const maxFrameIndex = frames.length ? frames[frames.length - 1].index : 0;
  const nonGreenCount =
    selectedFrame && selectedFrame.counts
      ? selectedFrame.counts.yellow + selectedFrame.counts.orange + selectedFrame.counts.red + selectedFrame.counts.black
      : 0;

  return (
    <section className="panel replay-lab">
      <div className="section-head">
        <h2>Historical Replay Timeline</h2>
        <span>Time-stepped playback of a historical or synthetic path. Unlike presets above, this shows how alerts and escalation evolve across time.</span>
      </div>

      <div className="replay-top-grid">
        <article className="replay-control-card">
          <div className="replay-card-head">
            <div>
              <h3>Demo Preset</h3>
              <small>Preloaded timeline path for smooth demos</small>
            </div>
            {selectedPreset?.expected_level ? <span className="replay-level-tag">{selectedPreset.expected_level.replaceAll("_", " ")}</span> : null}
          </div>
          <label>
            Choose preset
            <select
              value={selectedDemoPreset}
              onChange={(event) => onSelectDemoPreset(event.target.value)}
              disabled={!demoPresets.length || building || loadingDemo}
            >
              {demoPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
          </label>
          <p className="replay-preset-copy">{selectedPreset?.description ?? "Select a preset to preload a replay timeline."}</p>
          <div className="replay-action-row">
            <button className="btn-strong" disabled={building || loadingDemo || !demoPresets.length} onClick={onLoadDemo}>
              {loadingDemo ? "Loading Demo..." : "Load Timeline"}
            </button>
            <button className="btn-muted" disabled={building || loadingDemo} onClick={onBuild}>
              {building ? "Building..." : "Rebuild From Historical Feeds"}
            </button>
          </div>
        </article>

        <article className="replay-control-card">
          <div className="replay-card-head">
            <div>
              <h3>Playback Controls</h3>
              <small>Step through threshold reactions for the selected signal</small>
            </div>
            <span className="replay-level-tag">{dayCountLabel(frames.length)}</span>
          </div>
          <label>
            Signal
            <select
              value={selectedSignalId || availableSignalIds[0] || ""}
              onChange={(event) => onSelectSignal(event.target.value)}
              disabled={!availableSignalIds.length || building || loadingDemo}
            >
              {availableSignalIds.map((signalId) => {
                const config = configMap.get(signalId) ?? null;
                return (
                  <option key={signalId} value={signalId}>
                    {displaySignalLabel(config, signalId)}
                  </option>
                );
              })}
            </select>
          </label>
          <div className="replay-action-row">
            <button className="btn-muted" disabled={!frames.length || building || loadingDemo} onClick={onTogglePlay}>
              {playing ? "Pause" : "Play"}
            </button>
            <button className="btn-muted" disabled={!frames.length || building || loadingDemo} onClick={() => onStep(-1)}>
              Step Back
            </button>
            <button className="btn-muted" disabled={!frames.length || building || loadingDemo} onClick={() => onStep(1)}>
              Step Forward
            </button>
          </div>
          <p className="replay-preset-copy">
            {selectedSignalConfig
              ? `${displaySignalLabel(selectedSignalConfig, selectedSignalId)} is plotted on ${metricLabel(primaryMetric, selectedSignalConfig.unit)}. This section is for time-based trigger behavior, not one-shot scenario shocks.`
              : "Select a signal to review its replay path."}
          </p>
        </article>
      </div>

      {building || loadingDemo ? (
        <p className="collapsed-hint">
          {loadingDemo
            ? "Loading the precomputed replay path in the backend."
            : "Refreshing replay from market feeds in the backend. Synthetic fallback is used if live fetches are unavailable."}
        </p>
      ) : null}

      {frames.length ? (
        <>
          <div className="replay-slider">
            <input
              type="range"
              min={minFrameIndex}
              max={maxFrameIndex}
              value={Math.min(Math.max(selectedFrameIndex, minFrameIndex), maxFrameIndex)}
              onChange={(event) => onSelectFrame(Number(event.target.value))}
            />
            <small>
              {selectedFrame
                ? `${new Date(selectedFrame.timestamp_utc).toLocaleString()} • ${selectedFrame.escalation_level.replaceAll("_", " ")}`
                : "Select a replay frame"}
            </small>
          </div>

          <div className="replay-stats">
            <article>
              <small>Replay Window</small>
              <strong>{dayCountLabel(frames.length)}</strong>
              <span>
                {meta?.start_timestamp_utc ? new Date(meta.start_timestamp_utc).toLocaleDateString() : "-"} to{" "}
                {meta?.end_timestamp_utc ? new Date(meta.end_timestamp_utc).toLocaleDateString() : "-"}
              </span>
            </article>
            <article>
              <small>Current CFP Stress</small>
              <strong>{selectedFrame ? selectedFrame.escalation_level.replaceAll("_", " ") : "-"}</strong>
              <span>{selectedPreset?.name ?? "Custom"} timeline</span>
            </article>
            <article>
              <small>Active Non-Green</small>
              <strong>{nonGreenCount}</strong>
              <span>{selectedFrame?.triggered_signals.length ?? 0} new triggers at this step</span>
            </article>
            <article>
              <small>{metricLabel(primaryMetric, selectedSignalConfig?.unit)}</small>
              <strong>{formatNumber(latestMetric)}</strong>
              <span>{displaySignalLabel(selectedSignalConfig, selectedSignalId)}</span>
            </article>
          </div>

          <div className="chart-legend-inline">
            {lines.map((line) => (
              <span key={line.level} className={`threshold-tag threshold-tag-${line.level}`}>
                {line.level.toUpperCase()} @ {line.value.toFixed(2)}
              </span>
            ))}
          </div>

          <div className="replay-chart-wrap">
            <ResponsiveContainer width="100%" height={340}>
              <ComposedChart data={chartRows} margin={{ top: 8, right: 12, left: 6, bottom: 0 }}>
                <defs>
                  <linearGradient id="replayValueArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 6" stroke="#d7dce7" />
                <XAxis
                  dataKey="index"
                  tick={{ fontSize: 12 }}
                  minTickGap={28}
                  tickFormatter={(idx) => {
                    const row = chartRows.find((item) => item.index === idx);
                    if (!row) {
                      return String(idx);
                    }
                    return new Date(row.timestamp_utc).toLocaleDateString(undefined, { month: "short", day: "numeric" });
                  }}
                />
                <YAxis
                  tick={{ fontSize: 12 }}
                  width={yAxisWidth}
                  tickMargin={8}
                  domain={yDomain ?? ["auto", "auto"]}
                  tickFormatter={(value) => formatAxisTick(Number(value), yDomain, selectedSignalConfig?.unit)}
                />
                <Tooltip
                  formatter={(value, name) => [Number(value).toFixed(4), name]}
                  labelFormatter={(idx) => {
                    const row = chartRows.find((item) => item.index === idx);
                    return row ? new Date(row.timestamp_utc).toLocaleString() : String(idx);
                  }}
                />
                {lines.map((line) => (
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
                <ReferenceLine x={selectedFrameIndex} stroke="#0f172a" strokeDasharray="3 3" />
                <Area
                  type="monotone"
                  dataKey="plotMetric"
                  name={metricLabel(primaryMetric, selectedSignalConfig?.unit)}
                  stroke="#2563eb"
                  fill="url(#replayValueArea)"
                  strokeWidth={2.4}
                />
                <Line
                  type="monotone"
                  dataKey="plotMetric"
                  stroke="#2563eb"
                  dot={false}
                  strokeWidth={2.3}
                  name={metricLabel(primaryMetric, selectedSignalConfig?.unit)}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="replay-grid">
            <article>
              <h3>Triggered This Step</h3>
              {selectedFrame?.triggered_signals.length ? (
                <ul>
                  {selectedFrame.triggered_signals.map((signalId) => {
                    const config = configMap.get(signalId) ?? null;
                    return <li key={signalId}>{displaySignalLabel(config, signalId)}</li>;
                  })}
                </ul>
              ) : (
                <p className="empty-text">No new level-transition triggers in this frame.</p>
              )}
            </article>

            <article>
              <h3>Escalation Actions</h3>
              {selectedFrame?.actions.length ? (
                <ul>
                  {selectedFrame.actions.map((action) => (
                    <li key={action}>{action.replaceAll("_", " ")}</li>
                  ))}
                </ul>
              ) : (
                <p className="empty-text">No actions for this frame.</p>
              )}
            </article>
          </div>
        </>
      ) : (
        <p className="collapsed-hint">
          Load a demo timeline for an instant step-through path, or rebuild from historical feeds to regenerate the replay from current free-source market history.
        </p>
      )}
    </section>
  );
}
