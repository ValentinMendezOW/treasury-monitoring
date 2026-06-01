import React, { useEffect, useState } from "react";
import {
  buildThresholdEditorRows,
  displaySignalLabel,
  LEVEL_ORDER,
  metricLabel,
  METRIC_OPTIONS,
  operatorLabel,
  OPERATOR_OPTIONS,
  rowsToThresholds,
  ruleSummary,
} from "../lib/thresholds";
import { institutionName } from "../lib/presentation";
import type { Level, PresentationConfig, SignalConfig, ThresholdRule } from "../types";

type KpiPolicy = {
  name: string;
  description: string;
  ranges: Partial<Record<Level, string>>;
};

type Props = {
  signalCount: number;
  signalConfigs: SignalConfig[];
  selectedSignalId: string;
  selectedSignalConfig: SignalConfig | null;
  kpiPolicies: KpiPolicy[];
  presentationConfig: PresentationConfig;
  savingThresholds: boolean;
  onSelectSignal: (signalId: string) => void;
  onSaveThresholds: (signalId: string, thresholds: Partial<Record<Level, ThresholdRule>>) => Promise<void>;
  onResetThresholds: (signalId: string) => Promise<void>;
};

export function MethodologyPanel({
  signalCount,
  signalConfigs,
  selectedSignalId,
  selectedSignalConfig,
  kpiPolicies,
  presentationConfig,
  savingThresholds,
  onSelectSignal,
  onSaveThresholds,
  onResetThresholds,
}: Props) {
  const [open, setOpen] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  const [rows, setRows] = useState(() => buildThresholdEditorRows(selectedSignalConfig));

  useEffect(() => {
    setRows(buildThresholdEditorRows(selectedSignalConfig));
    setSaveMessage("");
    setSaveError("");
  }, [selectedSignalConfig]);

  function updateCondition(level: Level, conditionIndex: 0 | 1, field: "metric" | "op" | "value", value: string): void {
    setRows((prev) =>
      prev.map((row) => {
        if (row.level !== level) {
          return row;
        }
        const conditions = [...row.conditions] as typeof row.conditions;
        conditions[conditionIndex] = {
          ...conditions[conditionIndex],
          [field]: value,
        };
        return {
          ...row,
          conditions,
        };
      }),
    );
  }

  function updateAction(level: Level, value: string): void {
    setRows((prev) =>
      prev.map((row) => (row.level === level ? { ...row, action: value } : row)),
    );
  }

  async function handleSave(): Promise<void> {
    if (!selectedSignalId) {
      return;
    }
    setSaveMessage("");
    setSaveError("");
    try {
      await onSaveThresholds(selectedSignalId, rowsToThresholds(rows));
      setSaveMessage("Threshold policy saved to the live backend.")
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to save threshold policy.");
    }
  }

  async function handleReset(): Promise<void> {
    if (!selectedSignalId) {
      return;
    }
    setSaveMessage("");
    setSaveError("");
    try {
      await onResetThresholds(selectedSignalId);
      setSaveMessage("Threshold policy reset to repository defaults.")
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to reset threshold policy.");
    }
  }

  return (
    <section className="panel collapsible-panel methodology-panel">
      <div className="section-head">
        <h2>Methodology, Thresholds, and KPI Ranges</h2>
        <div className="section-head-actions">
          <span>Threshold logic, KPI colors, and live threshold controls</span>
          <button className="collapse-toggle" onClick={() => setOpen((value) => !value)}>
            {open ? "Hide Detail" : "Show Detail"}
          </button>
        </div>
      </div>

      {open ? (
        <div className="methodology-stack">
          <div className="methodology-grid">
            <article>
              <h3>Signal Evaluation Logic</h3>
              <ul>
                <li>{signalCount} live signals are evaluated each cycle against per-signal predicate rules.</li>
                <li>Thresholds are checked in severity order, so the strongest matching state wins.</li>
                <li>The charts now plot the actual threshold-basis metric for the selected signal, not a generic severity score.</li>
              </ul>
            </article>

            <article>
              <h3>Overall Crisis Level Translation</h3>
              <ul>
                <li>`BAU`: no orange signals and fewer than two yellow signals.</li>
                <li>`Elevated`: at least one orange signal or at least two yellow signals.</li>
                <li>`Heightened`: at least one red signal or at least two orange signals.</li>
                <li>`Crisis`: at least one black signal or at least two red signals.</li>
                <li>The executive summary merges any black-tier break into the red count for simpler demo narration.</li>
              </ul>
            </article>

            <article>
              <h3>What Delta Means</h3>
              <ul>
                <li>`Cycle Delta` is the change versus the previous observation for that signal.</li>
                <li>For vendor fields that are already change-series, such as daily or weekly stock moves, delta is the reported market move itself.</li>
                <li>Threshold lines use the signal’s monitored metric, which can be level, daily change, daily percent move, divergence, or sentiment score.</li>
              </ul>
            </article>

            <article>
              <h3>Threshold Distance Columns</h3>
              <ul>
                <li>`To Higher Threshold` shows the remaining room before the next more severe band triggers.</li>
                <li>`To Lower Threshold` shows how far the signal must move to recover into the next less severe band.</li>
                <li>Distances are expressed in the same monitored metric shown on the chart for that signal.</li>
              </ul>
            </article>
          </div>

          <div className="methodology-grid methodology-grid-single">
            <article>
              <h3>KPI Threshold Ranges</h3>
              <div className="kpi-policy-grid">
                {kpiPolicies.map((policy) => (
                  <div key={policy.name} className="kpi-policy-card">
                    <strong>{policy.name}</strong>
                    <small>{policy.description}</small>
                    <ul>
                      {LEVEL_ORDER.map((level) =>
                        policy.ranges[level] ? <li key={`${policy.name}-${level}`}>{level.toUpperCase()}: {policy.ranges[level]}</li> : null,
                      )}
                    </ul>
                  </div>
                ))}
              </div>
            </article>
          </div>

          <div className="methodology-grid methodology-grid-single">
            <article>
              <h3>Presentation Profile</h3>
              <ul>
                <li>Active profile: `{presentationConfig.profile}`.</li>
                <li>Institution label: `{institutionName(presentationConfig)}`.</li>
                <li>Institution-specific labels are {presentationConfig.show_institution_branding ? "shown" : "masked"}.</li>
                <li>Controlled by backend environment variable `{presentationConfig.controlled_by || "PRESENTATION_PROFILE"}`; use `generic` for client-safe display or the institution-specific profile to restore the current demo.</li>
              </ul>
            </article>
          </div>

          <div className="methodology-grid methodology-grid-single">
            <article>
              <div className="threshold-table-head">
                <div>
                  <h3>Selected Signal Threshold Policy</h3>
                  <small>
                    {selectedSignalConfig
                      ? displaySignalLabel(selectedSignalConfig, selectedSignalId)
                      : "Select a signal to inspect its threshold logic."}
                  </small>
                </div>
                <label className="threshold-signal-picker">
                  Signal
                  <select value={selectedSignalId || signalConfigs[0]?.id || ""} onChange={(event) => onSelectSignal(event.target.value)}>
                    {signalConfigs.map((config) => (
                      <option key={config.id} value={config.id}>
                        {displaySignalLabel(config, config.id)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="threshold-summary-table">
                <div className="threshold-summary-row threshold-summary-header">
                  <span>Level</span>
                  <span>Rule</span>
                  <span>Action</span>
                </div>
                {LEVEL_ORDER.map((level) => (
                  <div key={level} className="threshold-summary-row">
                    <span className={`lvl-text lvl-${level}`}>{level.toUpperCase()}</span>
                    <span>{ruleSummary(selectedSignalConfig?.thresholds[level], selectedSignalConfig?.unit)}</span>
                    <span>{String(selectedSignalConfig?.thresholds[level]?.action ?? "none").replaceAll("_", " ")}</span>
                  </div>
                ))}
              </div>
            </article>
          </div>

          <div className="methodology-grid methodology-grid-single">
            <article>
              <div className="threshold-table-head">
                <div>
                  <h3>Live Threshold Control</h3>
                  <small>Edit operators or values to flip and adjust the green / amber / red policy on the running backend.</small>
                </div>
                <div className="threshold-editor-actions">
                  <button className="btn-strong" disabled={savingThresholds || !selectedSignalId} onClick={() => void handleSave()}>
                    {savingThresholds ? "Saving..." : "Save Threshold Policy"}
                  </button>
                  <button className="btn-muted" disabled={savingThresholds || !selectedSignalId} onClick={() => void handleReset()}>
                    Reset to Repo Default
                  </button>
                </div>
              </div>

              <div className="threshold-editor-grid">
                {rows.map((row) => (
                  <div key={row.level} className="threshold-editor-row">
                    <div className="threshold-editor-level">
                      <span className={`pill pill-${row.level}`}>{row.level.toUpperCase()}</span>
                    </div>
                    {row.conditions.map((condition, index) => (
                      <div key={`${row.level}-${index}`} className="threshold-editor-condition">
                        <label className="threshold-field-label">
                          Metric
                        <select
                          value={condition.metric}
                          onChange={(event) => updateCondition(row.level, index as 0 | 1, "metric", event.target.value)}
                        >
                          {METRIC_OPTIONS.map((metric) => (
                            <option key={`${row.level}-${index}-${metric}`} value={metric}>
                              {metricLabel(metric, selectedSignalConfig?.unit)}
                            </option>
                          ))}
                        </select>
                        </label>
                        <label className="threshold-field-label">
                          Comparator
                        <select
                          value={condition.op}
                          onChange={(event) => updateCondition(row.level, index as 0 | 1, "op", event.target.value)}
                        >
                          {OPERATOR_OPTIONS.map((op) => (
                            <option key={`${row.level}-${index}-${op}`} value={op}>
                              {operatorLabel(op)}
                            </option>
                          ))}
                        </select>
                        </label>
                        <label className="threshold-field-label">
                          Threshold Value
                        <input
                          type="number"
                          step="0.01"
                          value={condition.value}
                          onChange={(event) => updateCondition(row.level, index as 0 | 1, "value", event.target.value)}
                          placeholder={index === 0 ? "Required" : "Optional"}
                        />
                        </label>
                      </div>
                    ))}
                    <label className="threshold-field-label threshold-action-wrap">
                      Action
                      <input
                        className="threshold-action-input"
                        value={row.action}
                        onChange={(event) => updateAction(row.level, event.target.value)}
                        placeholder="e.g. log_and_monitor"
                      />
                    </label>
                  </div>
                ))}
              </div>

              {saveMessage ? <p className="methodology-success">{saveMessage}</p> : null}
              {saveError ? <p className="methodology-error">{saveError}</p> : null}
            </article>
          </div>
        </div>
      ) : (
        <p className="collapsed-hint">Collapsed. Open for threshold logic, KPI ranges, delta definition, and live threshold controls.</p>
      )}
    </section>
  );
}
