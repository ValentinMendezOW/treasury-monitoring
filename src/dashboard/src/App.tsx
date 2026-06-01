import React, { useEffect, useMemo, useRef, useState } from "react";
import { AgentPanel } from "./components/AgentPanel";
import { AuditFeed } from "./components/AuditFeed";
import { EscalationBanner } from "./components/EscalationBanner";
import { GroupHealthBoard } from "./components/GroupHealthBoard";
import { HistoricalReplayLab } from "./components/HistoricalReplayLab";
import { MethodologyPanel } from "./components/MethodologyPanel";
import { PerplexityFinanceWorkbench } from "./components/PerplexityFinanceWorkbench";
import { ScenarioLab } from "./components/ScenarioLab";
import { SignalGrid } from "./components/SignalGrid";
import { SignalHistoryChart } from "./components/SignalHistoryChart";
import { apiDelete, apiGet, apiPost } from "./lib/api";
import {
  DEFAULT_PRESENTATION_CONFIG,
  presentDashboardState,
  presentInterpretationResult,
  presentScenarioTemplate,
  presentSignalConfig,
  presentSignalSnapshot,
  presentText,
} from "./lib/presentation";
import "./styles.css";
import type {
  AuditEvent,
  DashboardState,
  HistoricalReplayFrame,
  HistoricalReplayMeta,
  HistoricalReplayPreset,
  HistoricalReplaySignalPoint,
  InterpretationResult,
  Level,
  PresentationConfig,
  ScenarioTemplate,
  SignalConfig,
  SignalSnapshot,
  ThresholdRule,
} from "./types";

const EMPTY_DASHBOARD: DashboardState = {
  timestamp_utc: "",
  signals: [],
  escalation: {
    escalation_level: "level_0_BAU",
    actions: ["standard_daily_report"],
    counts: { green: 0, yellow: 0, orange: 0, red: 0, black: 0 },
  },
  group_health: [],
  active_hotspots: [],
  last_cycle: null,
};

const DEFAULT_CUSTOM_OVERRIDES: Record<string, number> = {
  CIBC_CDS_5Y: 280,
  PEER_CDS_DIVERGENCE: 32,
  CIBC_SECONDARY_SPREAD_5Y: 88,
  EQUITY_VOL_VIX: 38,
  BRENT_OIL_USD: 118,
  USDCAD_FX: 1.43,
  SOFR_RATE: 6.0,
  FACTIVA_SENTIMENT_COUNTRY: -0.35,
  FACTIVA_SENTIMENT_CIBC: -0.65,
};

type KpiCard = {
  key: string;
  label: string;
  value: number;
  note: string;
  level: Level;
};

type KpiPolicy = {
  name: string;
  description: string;
  ranges: Partial<Record<Level, string>>;
};

function buildKpiPolicies(expectedSignals: number): KpiPolicy[] {
  const expected = Math.max(1, expectedSignals);
  const orangeCoverage = Math.max(1, expected - 2);
  return [
    {
      name: "Total Signals",
      description: "Configured signal coverage loaded into the current dashboard cycle.",
      ranges: {
        green: `${expected}`,
        yellow: `${expected - 1}`,
        orange: `${orangeCoverage} to ${expected - 2}`,
        red: `< ${orangeCoverage}`,
      },
    },
    {
      name: "Non-Green Signals",
      description: "Signals in yellow/orange/red/black states.",
      ranges: {
        green: "0-1",
        yellow: "2-4",
        orange: "5-6",
        red: "7-8",
        black: "9+",
      },
    },
    {
      name: "Critical Signals",
      description: "Signals in red or black states.",
      ranges: {
        green: "0",
        yellow: "1",
        orange: "2",
        red: "3",
        black: "4+",
      },
    },
    {
      name: "CFP Stress Score",
      description: "Aggregate severity score using level weights green=0 through black=4.",
      ranges: {
        green: "0-3",
        yellow: "4-8",
        orange: "9-13",
        red: "14-18",
        black: "19+",
      },
    },
  ];
}

export default function App() {
  const [dashboard, setDashboard] = useState<DashboardState>(EMPTY_DASHBOARD);
  const [signalConfigs, setSignalConfigs] = useState<SignalConfig[]>([]);
  const [presentationConfig, setPresentationConfig] = useState<PresentationConfig>(DEFAULT_PRESENTATION_CONFIG);
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([]);
  const [scenarioTemplates, setScenarioTemplates] = useState<ScenarioTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [selectedSignalId, setSelectedSignalId] = useState("");
  const [signalHistory, setSignalHistory] = useState<SignalSnapshot[]>([]);
  const [agentResult, setAgentResult] = useState<InterpretationResult | null>(null);
  const [customOverrides, setCustomOverrides] = useState<Record<string, number>>(DEFAULT_CUSTOM_OVERRIDES);
  const [runningCycle, setRunningCycle] = useState(false);
  const [runningScenario, setRunningScenario] = useState(false);
  const [runningAgent, setRunningAgent] = useState(false);
  const [savingThresholds, setSavingThresholds] = useState(false);
  const [lastRefresh, setLastRefresh] = useState("");
  const [error, setError] = useState("");
  const [agentStateSourceLabel, setAgentStateSourceLabel] = useState("Live dashboard state");
  const [replayFrames, setReplayFrames] = useState<HistoricalReplayFrame[]>([]);
  const [replayMeta, setReplayMeta] = useState<HistoricalReplayMeta | null>(null);
  const [replaySignalPoints, setReplaySignalPoints] = useState<HistoricalReplaySignalPoint[]>([]);
  const [replayPresets, setReplayPresets] = useState<HistoricalReplayPreset[]>([]);
  const [selectedReplayPreset, setSelectedReplayPreset] = useState("stable_drift");
  const [selectedReplayFrameIndex, setSelectedReplayFrameIndex] = useState(0);
  const [buildingReplay, setBuildingReplay] = useState(false);
  const [loadingReplayDemo, setLoadingReplayDemo] = useState(false);
  const [playingReplay, setPlayingReplay] = useState(false);
  const cycleRequestInFlightRef = useRef(false);
  const replayBuildInFlightRef = useRef(false);
  const signalHistoryRequestRef = useRef(0);
  const replaySignalRequestRef = useRef(0);
  const selectedSignalIdRef = useRef("");

  const selectedSignalConfig = useMemo(
    () => signalConfigs.find((config) => config.id === selectedSignalId) ?? null,
    [selectedSignalId, signalConfigs],
  );

  const displaySignalConfigs = useMemo(
    () => signalConfigs.map((config) => presentSignalConfig(config, presentationConfig)),
    [presentationConfig, signalConfigs],
  );

  const selectedDisplaySignalConfig = useMemo(
    () => displaySignalConfigs.find((config) => config.id === selectedSignalId) ?? null,
    [selectedSignalId, displaySignalConfigs],
  );

  const displayDashboard = useMemo(
    () => presentDashboardState(dashboard, presentationConfig),
    [dashboard, presentationConfig],
  );

  const displayScenarioTemplates = useMemo(
    () => scenarioTemplates.map((template) => presentScenarioTemplate(template, presentationConfig)),
    [presentationConfig, scenarioTemplates],
  );

  const displayAgentResult = useMemo(
    () => presentInterpretationResult(agentResult, presentationConfig),
    [agentResult, presentationConfig],
  );

  const kpiCards = useMemo<KpiCard[]>(() => {
    const redSummary = dashboard.escalation.counts.red + dashboard.escalation.counts.black;
    return [
      {
        key: "green",
        label: "Green Signals",
        value: dashboard.escalation.counts.green,
        note: "Within configured thresholds",
        level: "green",
      },
      {
        key: "yellow",
        label: "Yellow Signals",
        value: dashboard.escalation.counts.yellow,
        note: "Monitoring and watchlist state",
        level: "yellow",
      },
      {
        key: "orange",
        label: "Orange Signals",
        value: dashboard.escalation.counts.orange,
        note: "Escalation attention required",
        level: "orange",
      },
      {
        key: "red",
        label: "Red Signals",
        value: redSummary,
        note: dashboard.escalation.counts.black ? `Includes ${dashboard.escalation.counts.black} black-tier break(s)` : "Highest-severity summary bucket",
        level: "red",
      },
    ];
  }, [dashboard.escalation.counts]);

  const kpiPolicies = useMemo(() => buildKpiPolicies(Math.max(signalConfigs.length, 19)), [signalConfigs.length]);

  function suggestedOverrideValue(signalId: string): number {
    const liveSignal = dashboard.signals.find((signal) => signal.signal_id === signalId);
    if (liveSignal && Number.isFinite(liveSignal.value)) {
      return Number(liveSignal.value.toFixed(4));
    }
    const currentOverride = customOverrides[signalId];
    if (Number.isFinite(currentOverride)) {
      return currentOverride;
    }
    return 0;
  }

  async function loadSignalConfigs(): Promise<void> {
    const configs = await apiGet<SignalConfig[]>("/config/signals", { retries: 2 });
    setSignalConfigs(configs);
  }

  async function loadPresentationConfig(): Promise<void> {
    const config = await apiGet<PresentationConfig>("/config/presentation", { retries: 2 });
    setPresentationConfig({
      ...DEFAULT_PRESENTATION_CONFIG,
      ...config,
      signal_aliases: config.signal_aliases ?? {},
      text_replacements: config.text_replacements ?? {},
    });
  }

  async function loadScenarioTemplates(): Promise<void> {
    const templates = await apiGet<ScenarioTemplate[]>("/scenario-templates");
    setScenarioTemplates(templates);
    setSelectedTemplateId((current) => current || templates[0]?.id || "");
  }

  async function fetchSignalHistory(signalId: string): Promise<void> {
    const requestId = ++signalHistoryRequestRef.current;
    if (!signalId) {
      setSignalHistory([]);
      return;
    }
    const history = await apiGet<SignalSnapshot[]>(`/history/signals/${signalId}?limit=150`);
    if (requestId === signalHistoryRequestRef.current) {
      setSignalHistory(history);
    }
  }

  async function fetchReplaySignal(signalId: string): Promise<void> {
    const requestId = ++replaySignalRequestRef.current;
    if (!signalId) {
      setReplaySignalPoints([]);
      return;
    }
    const points = await apiGet<HistoricalReplaySignalPoint[]>(`/historical-replay/signal/${signalId}?limit=500`);
    if (requestId === replaySignalRequestRef.current) {
      setReplaySignalPoints(points);
    }
  }

  async function hydrateReplay(): Promise<number> {
    const [meta, frames] = await Promise.all([
      apiGet<HistoricalReplayMeta>("/historical-replay/meta"),
      apiGet<HistoricalReplayFrame[]>("/historical-replay/frames?limit=500"),
    ]);
    setReplayMeta(meta);
    setReplayFrames(frames);

    if (!frames.length) {
      setReplaySignalPoints([]);
      setSelectedReplayFrameIndex(0);
      return 0;
    }

    const lastIndex = frames[frames.length - 1]?.index ?? 0;
    setSelectedReplayFrameIndex(lastIndex);

    const fallbackSignal =
      selectedSignalIdRef.current || frames[frames.length - 1]?.hotspots[0]?.signal_id || dashboard.signals[0]?.signal_id || "";
    if (fallbackSignal) {
      setSelectedSignalId((current) => current || fallbackSignal);
      selectedSignalIdRef.current = selectedSignalIdRef.current || fallbackSignal;
      await Promise.all([fetchSignalHistory(fallbackSignal), fetchReplaySignal(fallbackSignal)]);
    }
    return frames.length;
  }

  async function loadReplayPresets(): Promise<void> {
    const presets = await apiGet<HistoricalReplayPreset[]>("/historical-replay/demo-presets");
    setReplayPresets(presets);
    if (presets.length && !presets.some((preset) => preset.id === selectedReplayPreset)) {
      setSelectedReplayPreset(presets[0].id);
    }
  }

  async function loadDemoReplay(): Promise<void> {
    if (replayBuildInFlightRef.current || cycleRequestInFlightRef.current) {
      return;
    }
    if (replayFrames.length && replayMeta?.synthetic_preset === selectedReplayPreset) {
      setError("");
      setPlayingReplay(false);
      await hydrateReplay();
      return;
    }
    replayBuildInFlightRef.current = true;
    setLoadingReplayDemo(true);
    setError("");
    setPlayingReplay(false);
    try {
      await apiPost(
        "/historical-replay/load-demo",
        {
          preset_id: selectedReplayPreset,
          days: 260,
        },
        { timeoutMs: 90000, retries: 2 },
      );
      await hydrateReplay();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load demo replay.");
    } finally {
      setLoadingReplayDemo(false);
      replayBuildInFlightRef.current = false;
    }
  }

  async function buildReplay(): Promise<void> {
    if (replayBuildInFlightRef.current || cycleRequestInFlightRef.current) {
      return;
    }
    replayBuildInFlightRef.current = true;
    setBuildingReplay(true);
    setError("");
    setPlayingReplay(false);
    try {
      await apiPost(
        "/historical-replay/build",
        {
          days: 260,
          refresh_market_data: false,
          prefer_synthetic: false,
          synthetic_preset: selectedReplayPreset,
        },
        { timeoutMs: 120000, retries: 2 },
      );
      await hydrateReplay();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to build historical replay.");
    } finally {
      setBuildingReplay(false);
      replayBuildInFlightRef.current = false;
    }
  }

  async function hydrateDashboard(): Promise<DashboardState> {
    const [state, audit] = await Promise.all([
      apiGet<DashboardState>("/dashboard-state"),
      apiGet<AuditEvent[]>("/audit-feed?limit=80"),
    ]);

    setDashboard(state);
    setAuditEvents(audit);
    setLastRefresh(new Date().toLocaleTimeString());

    const preferred = selectedSignalIdRef.current || state.active_hotspots[0]?.signal_id || state.signals[0]?.signal_id || "";
    if (preferred) {
      if (preferred !== selectedSignalIdRef.current) {
        setSelectedSignalId(preferred);
        selectedSignalIdRef.current = preferred;
      }
      await fetchSignalHistory(preferred);
    }
    return state;
  }

  async function runLiveCycle(): Promise<void> {
    if (cycleRequestInFlightRef.current || replayBuildInFlightRef.current) {
      return;
    }
    cycleRequestInFlightRef.current = true;
    setRunningCycle(true);
    setError("");
    let cycleError: string | null = null;
    try {
      await apiPost(
        "/run-cycle",
        {
          route_notifications: false,
        },
        { timeoutMs: 90000, retries: 2 },
      );
    } catch (err) {
      cycleError = err instanceof Error ? err.message : "Failed to run live cycle.";
    }

    try {
      await hydrateDashboard();
      setAgentStateSourceLabel("Live dashboard state from the latest scan");
      if (cycleError) {
        setError(`Live cycle request had an issue: ${cycleError}. Showing latest available state.`);
      }
    } catch (err) {
      const hydrateError = err instanceof Error ? err.message : "Failed to refresh dashboard state.";
      setError(cycleError ? `${cycleError} | ${hydrateError}` : hydrateError);
    } finally {
      setRunningCycle(false);
      cycleRequestInFlightRef.current = false;
    }
  }

  async function runScenarioTemplate(): Promise<void> {
    if (!selectedTemplateId) {
      return;
    }
    if (cycleRequestInFlightRef.current || replayBuildInFlightRef.current) {
      return;
    }
    cycleRequestInFlightRef.current = true;
    setRunningScenario(true);
    setError("");
    const selectedTemplate = scenarioTemplates.find((template) => template.id === selectedTemplateId) ?? null;
    try {
      await apiPost(
        "/run-cycle",
        {
          route_notifications: false,
          scenario_id: selectedTemplateId,
        },
        { timeoutMs: 90000, retries: 2 },
      );
      await hydrateDashboard();
      setAgentStateSourceLabel(`Applied preset: ${selectedTemplate?.name ?? selectedTemplateId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run template scenario.");
    } finally {
      setRunningScenario(false);
      cycleRequestInFlightRef.current = false;
    }
  }

  async function runCustomScenario(): Promise<void> {
    if (cycleRequestInFlightRef.current || replayBuildInFlightRef.current) {
      return;
    }
    cycleRequestInFlightRef.current = true;
    setRunningScenario(true);
    setError("");
    try {
      await apiPost(
        "/run-cycle",
        {
          route_notifications: false,
          overrides: customOverrides,
        },
        { timeoutMs: 90000, retries: 2 },
      );
      await hydrateDashboard();
      setAgentStateSourceLabel("Applied manual stress test from the Manual Override Builder");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run custom scenario.");
    } finally {
      setRunningScenario(false);
      cycleRequestInFlightRef.current = false;
    }
  }

  async function runInterpretation(): Promise<void> {
    setRunningAgent(true);
    setError("");
    try {
      const result = await apiPost<InterpretationResult>(
        "/interpret",
        {
          signal_id: selectedSignalId || null,
        },
        { timeoutMs: 90000, retries: 2 },
      );
      setAgentResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run interpretation agent.");
    } finally {
      setRunningAgent(false);
    }
  }

  function onChangeOverride(signalId: string, value: number): void {
    setCustomOverrides((prev) => ({
      ...prev,
      [signalId]: value,
    }));
  }

  function onChangeOverrideSignal(signalId: string, nextSignalId: string): void {
    if (!nextSignalId || nextSignalId === signalId) {
      return;
    }
    setCustomOverrides((prev) => {
      if (Object.prototype.hasOwnProperty.call(prev, nextSignalId)) {
        return prev;
      }
      const currentValue = prev[signalId];
      const { [signalId]: _, ...rest } = prev;
      return {
        ...rest,
        [nextSignalId]: Number.isFinite(currentValue) ? currentValue : suggestedOverrideValue(nextSignalId),
      };
    });
  }

  function onAddOverride(): void {
    const availableSignalId = signalConfigs.map((config) => config.id).find((signalId) => !(signalId in customOverrides));
    if (!availableSignalId) {
      return;
    }
    setCustomOverrides((prev) => ({
      ...prev,
      [availableSignalId]: suggestedOverrideValue(availableSignalId),
    }));
  }

  function onRemoveOverride(signalId: string): void {
    setCustomOverrides((prev) => {
      const next = { ...prev };
      delete next[signalId];
      return next;
    });
  }

  async function onSelectSignal(signalId: string): Promise<void> {
    setSelectedSignalId(signalId);
    selectedSignalIdRef.current = signalId;
    await Promise.all([
      fetchSignalHistory(signalId),
      replayFrames.length ? fetchReplaySignal(signalId) : Promise.resolve(),
    ]);
  }

  async function saveThresholdPolicy(
    signalId: string,
    thresholds: Partial<Record<Level, ThresholdRule>>,
  ): Promise<void> {
    setSavingThresholds(true);
    setError("");
    try {
      await apiPost(`/config/signals/${signalId}/thresholds`, { thresholds }, { timeoutMs: 45000, retries: 1 });
      await loadSignalConfigs();
      await runLiveCycle();
      if (replayFrames.length) {
        await loadDemoReplay();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to save threshold policy.";
      setError(message);
      throw err instanceof Error ? err : new Error(message);
    } finally {
      setSavingThresholds(false);
    }
  }

  async function resetThresholdPolicy(signalId: string): Promise<void> {
    setSavingThresholds(true);
    setError("");
    try {
      await apiDelete(`/config/signals/${signalId}/thresholds`, { timeoutMs: 45000, retries: 1 });
      await loadSignalConfigs();
      await runLiveCycle();
      if (replayFrames.length) {
        await loadDemoReplay();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to reset threshold policy.";
      setError(message);
      throw err instanceof Error ? err : new Error(message);
    } finally {
      setSavingThresholds(false);
    }
  }

  useEffect(() => {
    selectedSignalIdRef.current = selectedSignalId;
  }, [selectedSignalId]);

  useEffect(() => {
    const boot = async () => {
      try {
        await Promise.all([loadPresentationConfig(), loadScenarioTemplates(), loadReplayPresets(), loadSignalConfigs()]);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load dashboard configuration.");
      }
      let currentSignalCount = 0;
      try {
        const currentState = await hydrateDashboard();
        currentSignalCount = currentState.signals.length;
      } catch {
        // If there is no readable current state yet, bootstrap via a live cycle below.
      }
      if (currentSignalCount === 0) {
        await runLiveCycle();
      } else {
        void runLiveCycle();
      }
      try {
        const frames = await hydrateReplay();
        if (!frames) {
          await loadDemoReplay();
        }
      } catch {
        try {
          await loadDemoReplay();
        } catch {
          // Replay is optional on initial load.
        }
      }
    };

    void boot();

    const timer = window.setInterval(() => {
      if (!cycleRequestInFlightRef.current && !replayBuildInFlightRef.current) {
        void runLiveCycle();
      }
    }, 25000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!playingReplay || replayFrames.length === 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setSelectedReplayFrameIndex((prev) => {
        const maxIndex = replayFrames[replayFrames.length - 1]?.index ?? prev;
        if (prev >= maxIndex) {
          setPlayingReplay(false);
          return maxIndex;
        }
        return prev + 1;
      });
    }, 900);
    return () => window.clearInterval(timer);
  }, [playingReplay, replayFrames]);

  return (
    <main className="app-shell">
      <div className="orb orb-a" />
      <div className="orb orb-b" />
      <div className="orb orb-c" />

      <EscalationBanner
        escalation={dashboard.escalation}
        lastRefresh={lastRefresh}
        running={runningCycle}
        onRunLiveCycle={() => void runLiveCycle()}
      />

      <section className="kpi-band">
        {kpiCards.map((card) => (
          <article key={card.key} className={`kpi-card kpi-card-${card.level}`}>
            <small>{card.label}</small>
            <strong>{card.value}</strong>
            <span>{card.note}</span>
          </article>
        ))}
      </section>

      {error ? <div className="error-banner">{error}</div> : null}

      <section className="grid-main">
        <SignalGrid
          signals={displayDashboard.signals}
          signalConfigs={displaySignalConfigs}
          selectedSignalId={selectedSignalId}
          onSelectSignal={(id) => {
            void onSelectSignal(id);
          }}
        />
        <div className="stack-right">
          <GroupHealthBoard
            groups={displayDashboard.group_health}
            onSelectSignal={(id) => {
              void onSelectSignal(id);
            }}
          />
        </div>
      </section>

      <section className="row-full">
        <SignalHistoryChart
          signalId={selectedSignalId}
          signalConfig={selectedDisplaySignalConfig}
          signalConfigs={displaySignalConfigs}
          points={signalHistory.map((signal) => presentSignalSnapshot(signal, presentationConfig))}
          signals={displayDashboard.signals}
          onSelectSignal={(id) => {
            void onSelectSignal(id);
          }}
        />
      </section>

      <section className="row-full">
        <ScenarioLab
          templates={displayScenarioTemplates}
          selectedTemplateId={selectedTemplateId}
          customOverrides={customOverrides}
          running={runningScenario}
          signalConfigs={displaySignalConfigs}
          onSelectTemplate={setSelectedTemplateId}
          onRunTemplate={() => {
            void runScenarioTemplate();
          }}
          onChangeOverride={onChangeOverride}
          onChangeOverrideSignal={onChangeOverrideSignal}
          onAddOverride={onAddOverride}
          onRemoveOverride={onRemoveOverride}
          onRunCustom={() => {
            void runCustomScenario();
          }}
        />
      </section>

      <section className="row-full">
        <HistoricalReplayLab
          frames={replayFrames}
          signalPoints={replaySignalPoints.map((point) => ({
            ...point,
            name: point.name ? presentText(point.name, presentationConfig) : point.name,
          }))}
          selectedFrameIndex={selectedReplayFrameIndex}
          selectedSignalId={selectedSignalId}
          selectedSignalConfig={selectedDisplaySignalConfig}
          signalConfigs={displaySignalConfigs}
          availableSignalIds={signalConfigs.length ? signalConfigs.map((config) => config.id) : replayMeta?.signals ?? []}
          demoPresets={replayPresets}
          selectedDemoPreset={selectedReplayPreset}
          building={buildingReplay}
          loadingDemo={loadingReplayDemo}
          playing={playingReplay}
          meta={replayMeta}
          onBuild={() => {
            void buildReplay();
          }}
          onLoadDemo={() => {
            void loadDemoReplay();
          }}
          onTogglePlay={() => setPlayingReplay((prev) => !prev)}
          onStep={(delta) => {
            setPlayingReplay(false);
            setSelectedReplayFrameIndex((prev) => {
              if (!replayFrames.length) {
                return 0;
              }
              const minIndex = replayFrames[0]?.index ?? 0;
              const maxIndex = replayFrames[replayFrames.length - 1]?.index ?? 0;
              return Math.min(maxIndex, Math.max(minIndex, prev + delta));
            });
          }}
          onSelectFrame={(index) => {
            setPlayingReplay(false);
            setSelectedReplayFrameIndex(index);
          }}
          onSelectSignal={(signalId) => {
            void onSelectSignal(signalId);
          }}
          onSelectDemoPreset={setSelectedReplayPreset}
        />
      </section>

      <section className="row-full">
        <AgentPanel
          result={displayAgentResult}
          running={runningAgent}
          stateSourceLabel={agentStateSourceLabel}
          onRun={() => {
            void runInterpretation();
          }}
        />
      </section>

      <section className="row-full">
        <PerplexityFinanceWorkbench
          selectedSignalId={selectedSignalId}
          signals={displayDashboard.signals}
          signalConfigs={displaySignalConfigs}
          presentationConfig={presentationConfig}
        />
      </section>

      <section className="row-full">
        <MethodologyPanel
          signalCount={dashboard.signals.length}
          signalConfigs={displaySignalConfigs}
          selectedSignalId={selectedSignalId}
          selectedSignalConfig={selectedDisplaySignalConfig}
          kpiPolicies={kpiPolicies}
          presentationConfig={presentationConfig}
          savingThresholds={savingThresholds}
          onSelectSignal={(id) => {
            void onSelectSignal(id);
          }}
          onSaveThresholds={saveThresholdPolicy}
          onResetThresholds={resetThresholdPolicy}
        />
      </section>

      <section className="row-full">
        <AuditFeed events={auditEvents} />
      </section>
    </main>
  );
}
