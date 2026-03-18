import React, { useState } from "react";
import type { AuditEvent } from "../types";

type Props = {
  events: AuditEvent[];
};

function compactPayload(payload: Record<string, unknown>): string {
  const text = JSON.stringify(payload)
    .replaceAll("CIBC_STOCK_DAILY", "REFERENCE_STOCK_DAILY")
    .replaceAll("CIBC_STOCK_WEEKLY", "REFERENCE_STOCK_WEEKLY")
    .replaceAll("CIBC_SECONDARY_SPREAD_3Y", "REFERENCE_SECONDARY_SPREAD_3Y")
    .replaceAll("CIBC_SECONDARY_SPREAD_5Y", "REFERENCE_SECONDARY_SPREAD_5Y")
    .replaceAll("FACTIVA_SENTIMENT_CIBC", "LLM_SENTIMENT_ENTITY");
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

export function AuditFeed({ events }: Props) {
  const [expanded, setExpanded] = useState(false);
  const reversed = [...events].reverse();
  return (
    <section className="panel collapsible-panel">
      <div className="section-head">
        <h2>Audit & Event Feed</h2>
        <div className="section-head-actions">
          <span>Escalation actions and traceability log</span>
          <button className="collapse-toggle" onClick={() => setExpanded((v) => !v)}>
            {expanded ? "Collapse" : `Expand (${reversed.length})`}
          </button>
        </div>
      </div>
      {expanded ? (
        <ul className="audit-feed">
          {reversed.length ? (
            reversed.map((event, idx) => (
              <li key={`${event.timestamp_utc}-${idx}`}>
                <div>
                  <strong>{event.event_type.replaceAll("_", " ")}</strong>
                  <small>{new Date(event.timestamp_utc).toLocaleString()}</small>
                </div>
                <code>{compactPayload(event.payload)}</code>
              </li>
            ))
          ) : (
            <li className="empty">No audit events yet.</li>
          )}
        </ul>
      ) : (
        <p className="collapsed-hint">Feed collapsed. Expand to review chronology and payload details.</p>
      )}
    </section>
  );
}
