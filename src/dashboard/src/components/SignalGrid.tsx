import React, { useMemo } from "react";
import type { SignalSnapshot } from "../types";

type Props = {
  signals: SignalSnapshot[];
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

export function SignalGrid({ signals, selectedSignalId, onSelectSignal }: Props) {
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

  return (
    <section className="panel matrix">
      <div className="section-head">
        <h2>Signal Matrix</h2>
        <span>Ranked by severity and movement</span>
      </div>

      <div className="matrix-table-wrap">
        <table className="matrix-table">
          <thead>
            <tr>
              <th>Signal</th>
              <th>Level</th>
              <th>Value</th>
              <th>Cycle Delta</th>
              <th>Action</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((signal) => (
              <tr
                key={signal.signal_id}
                className={selectedSignalId === signal.signal_id ? "selected" : ""}
                onClick={() => onSelectSignal(signal.signal_id)}
              >
                <td>
                  <strong>{signal.name}</strong>
                  <small>{signal.signal_id === "CIBC_CDS_5Y" ? signal.signal_id : signal.source}</small>
                </td>
                <td>
                  <span className={`pill pill-${signal.level}`}>{signal.level.toUpperCase()}</span>
                </td>
                <td>{signal.value.toFixed(4)}</td>
                <td className={signal.change >= 0 ? "up" : "down"}>{signal.change.toFixed(4)}</td>
                <td>{signal.action.replaceAll("_", " ")}</td>
                <td>{signal.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
