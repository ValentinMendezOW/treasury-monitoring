import React from "react";
import {
  Area,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  HistoricalReplayFrame,
  HistoricalReplayMeta,
  HistoricalReplayPreset,
  HistoricalReplaySignalPoint,
} from "../types";

type Props = {
  frames: HistoricalReplayFrame[];
  signalPoints: HistoricalReplaySignalPoint[];
  selectedFrameIndex: number;
  selectedSignalId: string;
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

const levelScore: Record<string, number> = {
  green: 0,
  yellow: 1,
  orange: 2,
  red: 3,
  black: 4,
};

export function HistoricalReplayLab({
  frames,
  signalPoints,
  selectedFrameIndex,
  selectedSignalId,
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
  const activeSignalId = selectedSignalId || availableSignalIds[0] || "";
  const minFrameIndex = frames.length ? frames[0].index : 0;
  const maxFrameIndex = frames.length ? frames[frames.length - 1].index : 0;
  const chartRows = signalPoints
    .filter(
      (point) =>
        Number.isFinite(point.index) &&
        Number.isFinite(point.value) &&
        Number.isFinite(point.change) &&
        Boolean(point.timestamp_utc),
    )
    .map((point) => ({
      index: point.index,
      timestamp_utc: point.timestamp_utc,
      value: point.value,
      change: point.change,
      severity: levelScore[point.level] ?? 0,
    }));

  const nonGreenCount =
    selectedFrame && selectedFrame.counts
      ? selectedFrame.counts.yellow + selectedFrame.counts.orange + selectedFrame.counts.red + selectedFrame.counts.black
      : 0;

  return (
    <section className="panel replay-lab">
      <div className="section-head">
        <h2>Historical Replay Time Machine</h2>
        <span>Step through historical signals and inspect alert/escalation reactions over time</span>
      </div>

      <div className="replay-controls">
        <button className="btn-strong" disabled={building || loadingDemo} onClick={onBuild}>
          {building ? "Building Replay..." : frames.length ? "Refresh Historical Replay" : "Build Historical Replay"}
        </button>
        <button className="btn-muted" disabled={building || loadingDemo || !demoPresets.length} onClick={onLoadDemo}>
          {loadingDemo ? "Loading Demo..." : "Load Demo Preset"}
        </button>
        <button className="btn-muted" disabled={!frames.length || building || loadingDemo} onClick={onTogglePlay}>
          {playing ? "Pause" : "Play"}
        </button>
        <button className="btn-muted" disabled={!frames.length || building || loadingDemo} onClick={() => onStep(-1)}>
          Step Back
        </button>
        <button className="btn-muted" disabled={!frames.length || building || loadingDemo} onClick={() => onStep(1)}>
          Step Forward
        </button>
        <label>
          Signal
          <select
            value={activeSignalId}
            onChange={(event) => onSelectSignal(event.target.value)}
            disabled={!availableSignalIds.length || building || loadingDemo}
          >
            {availableSignalIds.map((signalId) => (
              <option key={signalId} value={signalId}>
                {signalId}
              </option>
            ))}
          </select>
        </label>
        <label>
          Demo Preset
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
      </div>

      {building || loadingDemo ? (
        <p className="collapsed-hint">
          {loadingDemo
            ? "Loading synthetic demo replay preset in the backend."
            : "Building replay dataset in the backend. On cold start this can take up to a few minutes."}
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
                : "Select a frame"}
            </small>
          </div>

          <div className="replay-stats">
            <article>
              <small>Replay Window</small>
              <strong>{frames.length} frames</strong>
              <span>
                {meta?.start_timestamp_utc ? new Date(meta.start_timestamp_utc).toLocaleDateString() : "-"} to{" "}
                {meta?.end_timestamp_utc ? new Date(meta.end_timestamp_utc).toLocaleDateString() : "-"}
              </span>
            </article>
            <article>
              <small>Current Escalation</small>
              <strong>{selectedFrame ? selectedFrame.escalation_level.replaceAll("_", " ") : "-"}</strong>
              <span>{selectedFrame ? `${nonGreenCount} non-green signals` : "No frame selected"}</span>
            </article>
            <article>
              <small>Triggered Signals</small>
              <strong>{selectedFrame?.triggered_signals.length ?? 0}</strong>
              <span>{selectedFrame?.triggered_signals.slice(0, 3).join(", ") || "No new trigger transitions"}</span>
            </article>
            <article>
              <small>Data Source</small>
              <strong>{meta?.market_data_source ?? "-"}</strong>
              <span>
                {meta?.synthetic_preset ? `Preset ${meta.synthetic_preset} • ` : ""}
                {meta?.built_at_utc ? `Built ${new Date(meta.built_at_utc).toLocaleString()}` : ""}
              </span>
            </article>
          </div>

          <div className="replay-chart-wrap">
            <ResponsiveContainer width="100%" height={320}>
              <LineChart data={chartRows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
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
                    const row = chartRows.find((r) => r.index === idx);
                    if (!row) {
                      return String(idx);
                    }
                    return new Date(row.timestamp_utc).toLocaleDateString(undefined, { month: "short", day: "numeric" });
                  }}
                />
                <YAxis yAxisId="value" tick={{ fontSize: 12 }} />
                <YAxis yAxisId="severity" orientation="right" tick={{ fontSize: 12 }} domain={[0, 4]} />
                <Tooltip
                  labelFormatter={(idx) => {
                    const row = chartRows.find((r) => r.index === idx);
                    return row ? new Date(row.timestamp_utc).toLocaleString() : String(idx);
                  }}
                />
                <Legend />
                <Area yAxisId="value" type="monotone" dataKey="value" stroke="#2563eb" fill="url(#replayValueArea)" />
                <Line yAxisId="value" type="monotone" dataKey="change" stroke="#0f766e" dot={false} strokeWidth={2} />
                <Line yAxisId="severity" type="stepAfter" dataKey="severity" stroke="#be123c" dot={false} strokeWidth={2} />
                <ReferenceLine x={selectedFrameIndex} yAxisId="value" stroke="#0f172a" strokeDasharray="3 3" />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="replay-grid">
            <article>
              <h3>Triggered This Step</h3>
              {selectedFrame?.triggered_signals.length ? (
                <ul>
                  {selectedFrame.triggered_signals.map((signalId) => (
                    <li key={signalId}>{signalId}</li>
                  ))}
                </ul>
              ) : (
                <p className="empty-text">No new level-escalation triggers in this frame.</p>
              )}
            </article>

            <article>
              <h3>Escalation Actions</h3>
              {selectedFrame?.actions.length ? (
                <ul>
                  {selectedFrame.actions.map((action) => (
                    <li key={action}>{action}</li>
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
          Load Demo Preset for instant prebuilt historical paths, or build replay from market feeds to generate signal
          history and step through threshold/escalation behavior.
        </p>
      )}
    </section>
  );
}
