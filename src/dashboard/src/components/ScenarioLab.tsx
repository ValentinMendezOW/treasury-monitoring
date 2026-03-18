import React, { useMemo } from "react";
import { displaySignalLabel } from "../lib/thresholds";
import type { ScenarioTemplate, SignalConfig } from "../types";

type Props = {
  templates: ScenarioTemplate[];
  selectedTemplateId: string;
  customOverrides: Record<string, number>;
  running: boolean;
  signalConfigs: SignalConfig[];
  onSelectTemplate: (id: string) => void;
  onRunTemplate: () => void;
  onChangeOverride: (signalId: string, value: number) => void;
  onRunCustom: () => void;
};

export function ScenarioLab({
  templates,
  selectedTemplateId,
  customOverrides,
  running,
  signalConfigs,
  onSelectTemplate,
  onRunTemplate,
  onChangeOverride,
  onRunCustom,
}: Props) {
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId) ?? null;
  const configMap = useMemo(
    () => new Map(signalConfigs.map((config) => [config.id, config])),
    [signalConfigs],
  );

  return (
    <section className="panel scenario-lab">
      <div className="section-head">
        <h2>Preloaded Stress Presets</h2>
        <span>Instant current-state shocks. Use these for KPI demos; use replay below for time-stepped trigger behavior.</span>
      </div>

      <div className="scenario-card-grid">
        {templates.map((template) => (
          <button
            key={template.id}
            className={`scenario-preset-card ${template.id === selectedTemplateId ? "active" : ""}`}
            onClick={() => onSelectTemplate(template.id)}
          >
            <div className="scenario-card-head">
              <h3>{template.name}</h3>
              <span className={`pill pill-${template.stress_tier === "crisis" ? "red" : "orange"}`}>
                {(template.stress_tier ?? "watch").toUpperCase()}
              </span>
            </div>
            <p>{template.description}</p>
            <div className="scenario-kpi-strip">
              <span>Expected CFP stress: {template.expected_level.replaceAll("_", " ")}</span>
              <span>Non-green: {template.expected_kpis?.non_green ?? "-"}</span>
              <span>Critical: {template.expected_kpis?.critical ?? "-"}</span>
              <span>Score: {template.expected_kpis?.stress_score ?? "-"}</span>
            </div>
          </button>
        ))}
      </div>

      {selectedTemplate ? (
        <div className="scenario-section">
          <div className="scenario-detail-head">
            <div>
              <h3>{selectedTemplate.name}</h3>
              <p>{selectedTemplate.description}</p>
            </div>
            <button className="btn-strong" disabled={running} onClick={onRunTemplate}>
              {running ? "Running..." : "Run Selected Preset"}
            </button>
          </div>

          <div className="scenario-detail-grid">
            <article>
              <small>Expected CFP Stress</small>
              <strong>{selectedTemplate.expected_level.replaceAll("_", " ")}</strong>
              <span>Preset is tuned for this escalation tier.</span>
            </article>
            <article>
              <small>Expected KPI Range</small>
              <strong>
                {selectedTemplate.expected_kpis?.stress_score ?? "-"} score | {selectedTemplate.expected_kpis?.critical ?? "-"} critical
              </strong>
              <span>Use this as the demo talking point for current-state severity.</span>
            </article>
            <article>
              <small>Primary Focus Signals</small>
              <strong>{selectedTemplate.focus_signals?.length ?? 0}</strong>
              <span>
                {(selectedTemplate.focus_signals ?? [])
                  .slice(0, 3)
                  .map((signalId) => displaySignalLabel(configMap.get(signalId) ?? null, signalId))
                  .join(" • ") || "No focus signals configured"}
              </span>
            </article>
          </div>
        </div>
      ) : null}

      <div className="scenario-section">
        <div className="scenario-detail-head">
          <div>
            <h3>Manual Override Builder</h3>
            <p>Adjust individual signals for bespoke demos without changing replay history.</p>
          </div>
          <button className="btn-muted" disabled={running} onClick={onRunCustom}>
            {running ? "Running..." : "Run Manual Stress Test"}
          </button>
        </div>
        <div className="override-grid">
          {Object.entries(customOverrides).map(([signalId, value]) => (
            <label key={signalId}>
              {displaySignalLabel(configMap.get(signalId) ?? null, signalId)}
              <input
                type="number"
                step="0.01"
                value={value}
                onChange={(event) => onChangeOverride(signalId, Number(event.target.value))}
              />
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}
