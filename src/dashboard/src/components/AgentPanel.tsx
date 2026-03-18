import React from "react";
import type { InterpretationResult } from "../types";

type Props = {
  result: InterpretationResult | null;
  running: boolean;
  onRun: () => void;
};

export function AgentPanel({ result, running, onRun }: Props) {
  return (
    <section className="panel">
      <div className="section-head">
        <h2>Interpretation Agent Workbench</h2>
        <button className="btn-strong" onClick={onRun} disabled={running}>
          {running ? "Analyzing..." : "Generate Interpretation"}
        </button>
      </div>

      <p className="collapsed-hint">
        Current mode uses local retrieval plus deterministic templates. It is separate from the external LLM tool and does not require an external API key.
      </p>

      {!result ? (
        <p className="empty-text">Run the agent to generate historical parallels, contagion analysis, and a draft escalation email.</p>
      ) : (
        <div className="agent-grid">
          <article>
            <h3>Situation Assessment</h3>
            <p>{result.situation_assessment}</p>
            <small>Uncertainty: {result.uncertainty}</small>
          </article>

          <article>
            <h3>Historical Parallels</h3>
            <ul>
              {result.historical_parallels.map((item) => (
                <li key={`${item.event}-${item.analogy.slice(0, 20)}`}>
                  <strong>{item.event}: </strong>
                  {item.analogy}
                </li>
              ))}
            </ul>
          </article>

          <article>
            <h3>Contagion Risk Map</h3>
            <ul>
              {result.contagion_risk_map.map((item) => (
                <li key={`${item.exposure}-${item.rationale.slice(0, 20)}`}>
                  <strong>{item.exposure}: </strong>
                  {item.rationale}
                </li>
              ))}
            </ul>
          </article>

          <article>
            <h3>Defensive Actions</h3>
            <ol>
              {result.suggested_defensive_actions.map((action) => (
                <li key={action}>{action}</li>
              ))}
            </ol>
          </article>

          <article>
            <h3>Monitoring Additions</h3>
            <ul>
              {result.recommended_monitoring_additions.map((addition) => (
                <li key={addition}>{addition}</li>
              ))}
            </ul>
          </article>

          <article>
            <h3>Draft Escalation Email</h3>
            <pre>{result.draft_escalation_email}</pre>
            <small>{result.citations.join(" | ")}</small>
          </article>
        </div>
      )}
    </section>
  );
}
