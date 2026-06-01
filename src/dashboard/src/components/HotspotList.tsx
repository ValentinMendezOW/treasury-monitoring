import React from "react";
import type { SignalSnapshot } from "../types";

type Props = {
  hotspots: SignalSnapshot[];
  selectedSignalId: string;
  onSelectSignal: (signalId: string) => void;
};

export function HotspotList({ hotspots, selectedSignalId, onSelectSignal }: Props) {
  return (
    <section className="panel">
      <div className="section-head">
        <h2>Active Hotspots</h2>
        <span>Highest-priority breaches</span>
      </div>
      <ul className="hotspot-list">
        {hotspots.length ? (
          hotspots.map((signal) => (
            <li
              key={signal.signal_id}
              onClick={() => onSelectSignal(signal.signal_id)}
              className={selectedSignalId === signal.signal_id ? "active" : ""}
            >
              <div className="hotspot-main">
                <strong>{signal.name}</strong>
                <small>{signal.signal_id === "CIBC_CDS_5Y" ? "anchor CDS signal" : "cycle delta shown at right"}</small>
              </div>
              <div className="hotspot-side">
                <span className={`pill pill-${signal.level}`}>{signal.level.toUpperCase()}</span>
                <small className="hotspot-change">{signal.change >= 0 ? "+" : ""}{signal.change.toFixed(2)}</small>
              </div>
            </li>
          ))
        ) : (
          <li className="empty">No non-green hotspots.</li>
        )}
      </ul>
    </section>
  );
}
