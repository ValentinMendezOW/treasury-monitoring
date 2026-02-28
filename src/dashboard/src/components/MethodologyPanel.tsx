import React, { useState } from "react";

type Props = {
  signalCount: number;
};

export function MethodologyPanel({ signalCount }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <section className="panel collapsible-panel methodology-panel">
      <div className="section-head">
        <h2>Methodology & Control Design</h2>
        <div className="section-head-actions">
          <span>How deltas, thresholds, and alerts are computed</span>
          <button className="collapse-toggle" onClick={() => setOpen((v) => !v)}>
            {open ? "Hide Detail" : "Show Detail"}
          </button>
        </div>
      </div>

      {open ? (
        <div className="methodology-grid">
          <article>
            <h3>Signal Normalization</h3>
            <ul>
              <li>{signalCount} signals are evaluated every cycle with source/fallback resolution.</li>
              <li>Rate and percent deltas are normalized to basis points when threshold logic expects bps movement.</li>
              <li>Computed metrics include absolute move, directional risk, widening, and percentage volatility.</li>
            </ul>
          </article>

          <article>
            <h3>Threshold Evaluation</h3>
            <ul>
              <li>Rules are parsed by predicate (`gt`, `gte`, `lt`, `lte`) using finite-number validation and tolerance guards.</li>
              <li>Severity is evaluated in configured order (`black` to `green`) to return the strongest valid match.</li>
              <li>Missing or invalid metrics fail closed for that rule, reducing false positive escalation.</li>
            </ul>
          </article>

          <article>
            <h3>Delta Integrity</h3>
            <ul>
              <li>Non-finite inputs are sanitized before metric derivation.</li>
              <li>FX and VIX feeds apply plausibility ranges to avoid fallback contamination from equity-like values.</li>
              <li>Historical series are persisted each cycle for replay, auditability, and trend analysis.</li>
              <li>Demo replay mode can ingest free historical feeds (Yahoo + FRED) and simulate trigger paths through time.</li>
            </ul>
          </article>

          <article>
            <h3>Alert Routing Controls</h3>
            <ul>
              <li>Notification routing now suppresses repetitive alerts if no material state change occurred.</li>
              <li>Alerts trigger on escalation-level changes, level transitions at material severities, or significant critical-signal movement.</li>
              <li>Suppressed-notification decisions are logged to the audit feed for traceability.</li>
            </ul>
          </article>
        </div>
      ) : (
        <p className="collapsed-hint">Collapsed. Open for full methodology and control rationale.</p>
      )}
    </section>
  );
}
