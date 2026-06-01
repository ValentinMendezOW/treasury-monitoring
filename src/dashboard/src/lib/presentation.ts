import type {
  DashboardState,
  InterpretationResult,
  PresentationConfig,
  ScenarioTemplate,
  SignalConfig,
  SignalSnapshot,
} from "../types";

export const DEFAULT_PRESENTATION_CONFIG: PresentationConfig = {
  profile: "cibc",
  show_institution_branding: true,
  institution_name: "CIBC",
  generic_institution_name: "Monitored Institution",
  generic_institution_reference: "the monitored institution",
  controlled_by: "PRESENTATION_PROFILE",
  signal_aliases: {},
  text_replacements: {},
};

export function isGenericPresentation(presentation: PresentationConfig): boolean {
  return !presentation.show_institution_branding;
}

export function institutionName(presentation: PresentationConfig): string {
  return isGenericPresentation(presentation)
    ? presentation.generic_institution_name || "Monitored Institution"
    : presentation.institution_name || "CIBC";
}

export function institutionReference(presentation: PresentationConfig): string {
  return isGenericPresentation(presentation)
    ? presentation.generic_institution_reference || "the monitored institution"
    : presentation.institution_name || "CIBC";
}

export function aliasSignalId(signalId: string, presentation: PresentationConfig): string {
  if (!isGenericPresentation(presentation)) {
    return signalId;
  }
  return presentation.signal_aliases?.[signalId] ?? signalId;
}

export function presentText(value: string, presentation: PresentationConfig): string {
  if (!isGenericPresentation(presentation)) {
    return value;
  }
  return Object.entries(presentation.text_replacements ?? {}).reduce(
    (output, [source, target]) => output.replaceAll(source, target),
    value,
  );
}

export function presentSignalConfig(config: SignalConfig, presentation: PresentationConfig): SignalConfig {
  return {
    ...config,
    display_id: aliasSignalId(config.id, presentation),
    name: presentText(config.name, presentation),
    description: config.description ? presentText(config.description, presentation) : config.description,
  };
}

export function presentSignalSnapshot(signal: SignalSnapshot, presentation: PresentationConfig): SignalSnapshot {
  return {
    ...signal,
    name: presentText(signal.name, presentation),
  };
}

export function presentDashboardState(dashboard: DashboardState, presentation: PresentationConfig): DashboardState {
  return {
    ...dashboard,
    signals: dashboard.signals.map((signal) => presentSignalSnapshot(signal, presentation)),
    active_hotspots: dashboard.active_hotspots.map((signal) => presentSignalSnapshot(signal, presentation)),
  };
}

export function presentScenarioTemplate(template: ScenarioTemplate, presentation: PresentationConfig): ScenarioTemplate {
  return {
    ...template,
    name: presentText(template.name, presentation),
    description: presentText(template.description, presentation),
  };
}

export function presentInterpretationResult(
  result: InterpretationResult | null,
  presentation: PresentationConfig,
): InterpretationResult | null {
  if (!result || !isGenericPresentation(presentation)) {
    return result;
  }
  return {
    ...result,
    situation_assessment: presentText(result.situation_assessment, presentation),
    historical_parallels: result.historical_parallels.map((item) => ({
      event: presentText(item.event, presentation),
      analogy: presentText(item.analogy, presentation),
    })),
    contagion_risk_map: result.contagion_risk_map.map((item) => ({
      exposure: presentText(item.exposure, presentation),
      rationale: presentText(item.rationale, presentation),
    })),
    draft_escalation_email: presentText(result.draft_escalation_email, presentation),
  };
}
