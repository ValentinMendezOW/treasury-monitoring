import React from "react";
import type { EscalationStatus } from "../types";

type Props = {
  escalation: EscalationStatus;
  lastRefresh: string;
  running: boolean;
  onRunLiveCycle: () => void;
};

const toneByLevel: Record<string, string> = {
  level_0_BAU: "hero-bau",
  level_1_ELEVATED: "hero-elevated",
  level_2_HEIGHTENED: "hero-heightened",
  level_3_CRISIS: "hero-crisis",
};

function pretty(level: string): string {
  return level.replace("level_", "").replaceAll("_", " ");
}

export function EscalationBanner({ escalation, lastRefresh, running, onRunLiveCycle }: Props) {
  const mergedRedCount = escalation.counts.red + escalation.counts.black;
  return (
    <section className={`hero panel ${toneByLevel[escalation.escalation_level] ?? "hero-bau"}`}>
      <div className="hero-left">
        <p className="eyebrow">Treasury Liquidity Intelligence</p>
        <h1>CFP - Market Monitoring and Escalation Orchestrator</h1>
        <p>
          Automated signal ingestion, threshold breach detection, escalation routing, and agent-assisted scenario analysis and response support.
        </p>
        <div className="hero-status-block">
          <span className="hero-status-label">Current Crisis Level</span>
          <div className="hero-chip">{pretty(escalation.escalation_level)}</div>
          <small>Derived from the live mix of yellow, orange, and red threshold breaks.</small>
        </div>
      </div>

      <div className="hero-right">
        <div className="hero-live-controls">
          <button onClick={onRunLiveCycle} className="btn-strong" disabled={running}>
            {running ? "Scanning..." : "Run Live Scan"}
          </button>
          <small>Last refresh: {lastRefresh || "-"}</small>
        </div>
      </div>

      <p className="hero-helper-copy">
        Executive view uses four visible signal-state buckets. Any backend black-tier break is folded into the red summary count for demo simplicity.
        {mergedRedCount ? ` Current red summary count: ${mergedRedCount}.` : ""}
      </p>

      <div className="hero-actions">
        <h3>Current Suggested Playbook Actions</h3>
        <ul>
          {escalation.actions.length ? (
            escalation.actions.map((action) => <li key={action}>{action.replaceAll("_", " ")}</li>)
          ) : (
            <li>No active actions.</li>
          )}
        </ul>
      </div>
    </section>
  );
}
