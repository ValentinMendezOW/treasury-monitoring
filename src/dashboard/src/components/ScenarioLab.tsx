import React from "react";
import type { ScenarioTemplate } from "../types";

type Props = {
  templates: ScenarioTemplate[];
  selectedTemplateId: string;
  customOverrides: Record<string, number>;
  running: boolean;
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
  onSelectTemplate,
  onRunTemplate,
  onChangeOverride,
  onRunCustom,
}: Props) {
  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;

  return (
    <section className="panel scenario-lab">
      <div className="section-head">
        <h2>Scenario Lab</h2>
        <span>Test crisis pathways and escalation readiness</span>
      </div>

      <div className="scenario-section">
        <label>
          Scenario Template
          <select value={selectedTemplateId} onChange={(event) => onSelectTemplate(event.target.value)}>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
        </label>

        {selectedTemplate ? (
          <div className="scenario-card">
            <p>{selectedTemplate.description}</p>
            <small>Expected escalation: {selectedTemplate.expected_level.replaceAll("_", " ")}</small>
          </div>
        ) : null}

        <button className="btn-strong" disabled={running || !selectedTemplate} onClick={onRunTemplate}>
          {running ? "Running..." : "Run Selected Scenario"}
        </button>
      </div>

      <div className="scenario-section">
        <h3>Custom Override Builder</h3>
        <div className="override-grid">
          {Object.entries(customOverrides).map(([signalId, value]) => (
            <label key={signalId}>
              {signalId}
              <input
                type="number"
                step="0.01"
                value={value}
                onChange={(event) => onChangeOverride(signalId, Number(event.target.value))}
              />
            </label>
          ))}
        </div>
        <button className="btn-muted" disabled={running} onClick={onRunCustom}>
          {running ? "Running..." : "Run Custom Stress Test"}
        </button>
      </div>
    </section>
  );
}
