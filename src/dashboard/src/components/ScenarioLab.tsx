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
  onChangeOverrideSignal: (signalId: string, nextSignalId: string) => void;
  onAddOverride: () => void;
  onRemoveOverride: (signalId: string) => void;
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
  onChangeOverrideSignal,
  onAddOverride,
  onRemoveOverride,
  onRunCustom,
}: Props) {
  const selectedTemplate = templates.find((template) => template.id === selectedTemplateId) ?? null;
  const configMap = useMemo(
    () => new Map(signalConfigs.map((config) => [config.id, config])),
    [signalConfigs],
  );
  const overrideRows = Object.entries(customOverrides);

  return (
    <section className="panel scenario-lab">
      <div className="section-head">
        <h2>Preloaded Stress Presets</h2>
        <span>Static shocked-state presets. These replace the live snapshot for demo or scenario analysis; replay below is for time-stepped history.</span>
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
              {running ? "Running..." : "Apply Preset to Live Dashboard"}
            </button>
          </div>

          <div className="scenario-detail-grid">
            <article>
              <small>Expected CFP Stress</small>
              <strong>{selectedTemplate.expected_level.replaceAll("_", " ")}</strong>
              <span>Preset is tuned to land around this overall crisis level.</span>
            </article>
            <article>
              <small>Expected KPI Range</small>
              <strong>
                {selectedTemplate.expected_kpis?.stress_score ?? "-"} score | {selectedTemplate.expected_kpis?.critical ?? "-"} critical
              </strong>
              <span>Use this as the talking point for current-state severity after the preset is applied.</span>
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
            <p>Adjust individual signals for bespoke demos. Like presets, this replaces the live snapshot but does not create a time-path replay.</p>
          </div>
          <div className="scenario-manual-actions">
            <button className="btn-muted btn-icon" disabled={running || overrideRows.length >= signalConfigs.length} onClick={onAddOverride}>
              +
            </button>
            <button className="btn-muted" disabled={running} onClick={onRunCustom}>
              {running ? "Running..." : "Run Manual Stress Test"}
            </button>
          </div>
        </div>
        <div className="override-grid">
          {overrideRows.map(([signalId, value]) => (
            <div key={signalId} className="override-card">
              <label>
                Indicator
                <select value={signalId} onChange={(event) => onChangeOverrideSignal(signalId, event.target.value)}>
                  {signalConfigs.map((config) => {
                    const takenByOtherRow = config.id !== signalId && Object.prototype.hasOwnProperty.call(customOverrides, config.id);
                    return (
                      <option key={config.id} value={config.id} disabled={takenByOtherRow}>
                        {displaySignalLabel(configMap.get(config.id) ?? null, config.id)}
                      </option>
                    );
                  })}
                </select>
              </label>
              <label>
                Override Value
                <input
                  type="number"
                  step="0.01"
                  value={value}
                  onChange={(event) => onChangeOverride(signalId, Number(event.target.value))}
                />
              </label>
              <button className="btn-remove-override" type="button" onClick={() => onRemoveOverride(signalId)}>
                Remove
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
