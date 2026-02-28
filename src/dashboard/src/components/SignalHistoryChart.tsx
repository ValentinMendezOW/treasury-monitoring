import React from "react";
import {
  Area,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SignalSnapshot } from "../types";

const levelScore: Record<string, number> = {
  green: 0,
  yellow: 1,
  orange: 2,
  red: 3,
  black: 4,
};

type Props = {
  signalId: string;
  points: SignalSnapshot[];
  signals: SignalSnapshot[];
  onSelectSignal: (signalId: string) => void;
};

export function SignalHistoryChart({ signalId, points, signals, onSelectSignal }: Props) {
  const selectedSignal = signals.find((signal) => signal.signal_id === signalId) ?? null;
  const data = points.map((point) => ({
    t: new Date(point.timestamp_utc).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    value: point.value,
    change: point.change,
    severity: levelScore[point.level] ?? 0,
  }));
  const maxAbsChange = points.length ? Math.max(...points.map((point) => Math.abs(point.change))) : 0;
  const changeAxisExtent = Math.max(maxAbsChange * 1.2, 0.02);

  const rankedSignals = [...signals]
    .sort((a, b) => {
      const bySeverity = (levelScore[b.level] ?? 0) - (levelScore[a.level] ?? 0);
      if (bySeverity !== 0) {
        return bySeverity;
      }
      return Math.abs(b.change) - Math.abs(a.change);
    })
    .slice(0, 16);

  const latest = points.length ? points[points.length - 1] : null;
  const previous = points.length > 1 ? points[points.length - 2] : null;
  const windowHigh = points.length ? Math.max(...points.map((point) => point.value)) : 0;
  const windowLow = points.length ? Math.min(...points.map((point) => point.value)) : 0;

  return (
    <section className="panel chart-panel history-revamp">
      <div className="section-head">
        <h2>Signal History</h2>
        <span>Historical trend and trigger behavior</span>
      </div>
      <p className="history-selected">
        {selectedSignal ? `${selectedSignal.name} (${selectedSignal.signal_id})` : "Select a signal from matrix/hotspots/groups"}
      </p>

      <div className="history-stats">
        <article>
          <small>Latest Value</small>
          <strong>{latest ? latest.value.toFixed(4) : "-"}</strong>
        </article>
        <article>
          <small>Latest Delta</small>
          <strong>{latest ? `${latest.change >= 0 ? "+" : ""}${latest.change.toFixed(4)}` : "-"}</strong>
        </article>
        <article>
          <small>Window High</small>
          <strong>{points.length ? windowHigh.toFixed(4) : "-"}</strong>
        </article>
        <article>
          <small>Window Low</small>
          <strong>{points.length ? windowLow.toFixed(4) : "-"}</strong>
        </article>
        <article>
          <small>Previous Value</small>
          <strong>{previous ? previous.value.toFixed(4) : "-"}</strong>
        </article>
      </div>

      <div className="signal-rail">
        {rankedSignals.map((signal) => (
          <button
            key={signal.signal_id}
            className={`signal-chip ${signal.signal_id === signalId ? "active" : ""}`}
            onClick={() => onSelectSignal(signal.signal_id)}
            title={`${signal.signal_id} — ${signal.name}`}
          >
            <span className="chip-title">{signal.name}</span>
            <small className="chip-id">{signal.signal_id}</small>
            <small className={`lvl-text lvl-${signal.level}`}>{signal.level.toUpperCase()}</small>
          </button>
        ))}
      </div>

      <ResponsiveContainer width="100%" height={340}>
        <LineChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="historyArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#1d4ed8" stopOpacity={0.24} />
              <stop offset="95%" stopColor="#1d4ed8" stopOpacity={0.03} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="4 6" stroke="#d7dce7" />
          <XAxis dataKey="t" tick={{ fontSize: 12 }} minTickGap={28} />
          <YAxis yAxisId="left" tick={{ fontSize: 12 }} />
          <YAxis yAxisId="change" hide domain={[-changeAxisExtent, changeAxisExtent]} />
          <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12 }} domain={[0, 4]} />
          <Tooltip />
          <Legend />
          <Area yAxisId="left" type="monotone" dataKey="value" stroke="#1d4ed8" fill="url(#historyArea)" />
          <Line yAxisId="change" type="monotone" dataKey="change" stroke="#0f766e" dot={false} strokeWidth={2} />
          <Line yAxisId="right" type="stepAfter" dataKey="severity" stroke="#be123c" dot={false} strokeWidth={2} />
        </LineChart>
      </ResponsiveContainer>
    </section>
  );
}
