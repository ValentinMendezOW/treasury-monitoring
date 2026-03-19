import React, { useMemo } from "react";
import {
  displaySignalLabel,
  metricLabel,
  metricUnitSuffix,
  thresholdDistances,
} from "../lib/thresholds";
import type { SignalConfig, SignalSnapshot } from "../types";

type Props = {
  signals: SignalSnapshot[];
  signalConfigs: SignalConfig[];
  selectedSignalId: string;
  onSelectSignal: (signalId: string) => void;
};

const severityRank: Record<string, number> = {
  black: 5,
  red: 4,
  orange: 3,
  yellow: 2,
  green: 1,
};

function formatNumber(value: number | null, decimals = 2): string {
  if (value === null || !Number.isFinite(value)) {
    return "-";
  }
  return value.toFixed(decimals);
}

function formatUnit(unit?: string): string {
  if (!unit) {
    return "";
  }
  const map: Record<string, string> = {
    bps: "bps",
    percent: "%",
    rate: "rate",
    index_level: "index",
    sentiment_score: "score",
  };
  return map[unit] ?? unit.replaceAll("_", " ");
}

export function SignalGrid({ signals, signalConfigs, selectedSignalId, onSelectSignal }: Props) {
  const ranked = useMemo(
    () =>
      [...signals].sort((a, b) => {
        const bySeverity = severityRank[b.level] - severityRank[a.level];
        if (bySeverity !== 0) {
          return bySeverity;
        }
        return Math.abs(b.change) - Math.abs(a.change);
      }),
    [signals],
  );
  const configMap = useMemo(
    () => new Map(signalConfigs.map((config) => [config.id, config])),
    [signalConfigs],
  );

  return (
    <section className="panel matrix">
      <div className="section-head">
        <h2>Signal Matrix</h2>
        <span>Per-signal summary with units, current level, and room to next / recovery thresholds</span>
      </div>

      <div className="matrix-table-wrap">
        <table className="matrix-table">
          <thead>
            <tr>
              <th>Signal</th>
              <th>Level</th>
              <th>Value</th>
              <th>Delta vs Prior</th>
              <th>To Higher Threshold</th>
              <th>To Lower Threshold</th>
              <th>Suggested Response</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((signal) => {
              const config = configMap.get(signal.signal_id) ?? null;
              const distances = thresholdDistances(signal, config);
              const valueUnit = formatUnit(config?.unit);
              const thresholdUnit = metricUnitSuffix(distances.metric, config?.unit);
              return (
                <tr
                  key={signal.signal_id}
                  className={selectedSignalId === signal.signal_id ? "selected" : ""}
                  onClick={() => onSelectSignal(signal.signal_id)}
                >
                  <td>
                    <strong>{displaySignalLabel(config, signal.signal_id)}</strong>
                    <small>
                      {signal.source}
                      {valueUnit ? ` • ${valueUnit}` : ""}
                    </small>
                  </td>
                  <td>
                    <span className={`pill pill-${signal.level}`}>{signal.level.toUpperCase()}</span>
                  </td>
                  <td>
                    <strong>{signal.value.toFixed(4)}</strong>
                    <small>{valueUnit || "value"}</small>
                  </td>
                  <td className={signal.change >= 0 ? "up" : "down"}>
                    <strong>{`${signal.change >= 0 ? "+" : ""}${signal.change.toFixed(4)}`}</strong>
                    <small>{metricLabel(distances.metric, config?.unit)}</small>
                  </td>
                  <td>
                    <strong>{formatNumber(distances.higherDistance)}</strong>
                    <small>
                      {distances.higherLevel
                        ? `${distances.higherLevel.toUpperCase()} trigger${thresholdUnit ? ` • ${thresholdUnit}` : ""}`
                        : "Top configured band"}
                    </small>
                  </td>
                  <td>
                    <strong>{formatNumber(distances.lowerDistance)}</strong>
                    <small>
                      {distances.lowerLevel
                        ? `${distances.lowerLevel === signal.level ? "Recovery" : distances.lowerLevel.toUpperCase()} threshold${
                            thresholdUnit ? ` • ${thresholdUnit}` : ""
                          }`
                        : "Already green"}
                    </small>
                  </td>
                  <td>{signal.action.replaceAll("_", " ")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
