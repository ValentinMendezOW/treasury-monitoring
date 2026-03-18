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
  return (
    <section className={`hero panel ${toneByLevel[escalation.escalation_level] ?? "hero-bau"}`}>
      <div className="hero-left">
        <p className="eyebrow">Treasury Liquidity Intelligence</p>
        <h1>CFP - Market Monitoring and Escalation Orchestrator</h1>
        <p>
          Automated multi-market signal ingestion, threshold breach detection, escalation routing, and advisory interpretation.
        </p>
      </div>

      <div className="hero-right">
        <div className="hero-chip">{pretty(escalation.escalation_level)}</div>
        <button onClick={onRunLiveCycle} className="btn-strong" disabled={running}>
          {running ? "Scanning..." : "Run Live Scan"}
        </button>
        <small>Last refresh: {lastRefresh || "-"}</small>
      </div>

      <div className="severity-strip">
        <span className="sev green">G {escalation.counts.green}</span>
        <span className="sev yellow">Y {escalation.counts.yellow}</span>
        <span className="sev orange">O {escalation.counts.orange}</span>
        <span className="sev red">R {escalation.counts.red}</span>
        <span className="sev black">B {escalation.counts.black}</span>
      </div>

      <div className="hero-actions">
        <h3>Current Playbook Actions</h3>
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
