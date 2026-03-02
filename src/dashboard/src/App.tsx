import React, { useEffect, useMemo, useRef, useState } from "react";
import { AgentPanel } from "./components/AgentPanel";
import { AuditFeed } from "./components/AuditFeed";
import { EscalationBanner } from "./components/EscalationBanner";
import { GroupHealthBoard } from "./components/GroupHealthBoard";
import { HistoricalReplayLab } from "./components/HistoricalReplayLab";
import { HotspotList } from "./components/HotspotList";
import { MethodologyPanel } from "./components/MethodologyPanel";
import { PerplexityFinanceWorkbench } from "./components/PerplexityFinanceWorkbench";
import { ScenarioLab } from "./components/ScenarioLab";
import { SignalGrid } from "./components/SignalGrid";
import { SignalHistoryChart } from "./components/SignalHistoryChart";
import { apiGet, apiPost } from "./lib/api";
import "./styles.css";
import type {
  AuditEvent,
  DashboardState,
  HistoricalReplayFrame,
  HistoricalReplayMeta,
  HistoricalReplayPreset,
  HistoricalReplaySignalPoint,
  InterpretationResult,
  ScenarioTemplate,
  SignalSnapshot,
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
  EQUITY_VOL_VIX: 38,
  USDCAD_FX: 1.43,
  SOFR_RATE: 6.0,
  FACTIVA_SENTIMENT_CIBC: -0.65,
};

export default function App() {
  const [dashboard, setDashboard] = useState<DashboardState>(EMPTY_DASHBOARD);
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
  const [lastRefresh, setLastRefresh] = useState("");
  const [error, setError] = useState("");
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

  const signals = dashboard.signals;

  const kpis = useMemo(() => {
    const nonGreen = signals.filter((signal) => signal.level !== "green").length;
    const critical = signals.filter((signal) => signal.level === "red" || signal.level === "black").length;
    const severity = signals.reduce((acc, signal) => {
      const score = { green: 0, yellow: 1, orange: 2, red: 3, black: 4 }[signal.level] ?? 0;
      return acc + score;
    }, 0);
    return {
      total: signals.length,
      nonGreen,
      critical,
      severity,
    };
  }, [signals]);

  async function fetchSignalHistory(signalId: string): Promise<void> {
    if (!signalId) {
      setSignalHistory([]);
      return;
    }
    const history = await apiGet<SignalSnapshot[]>(`/history/signals/${signalId}?limit=150`);
    setSignalHistory(history);
  }

  async function fetchReplaySignal(signalId: string): Promise<void> {
    if (!signalId) {
      setReplaySignalPoints([]);
      return;
    }
    const points = await apiGet<HistoricalReplaySignalPoint[]>(`/historical-replay/signal/${signalId}?limit=500`);
    setReplaySignalPoints(points);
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
      selectedSignalId || frames[frames.length - 1]?.hotspots[0]?.signal_id || dashboard.signals[0]?.signal_id || "";
    if (fallbackSignal) {
      if (fallbackSignal !== selectedSignalId) {
        setSelectedSignalId(fallbackSignal);
        await fetchSignalHistory(fallbackSignal);
      }
      await fetchReplaySignal(fallbackSignal);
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
          prefer_synthetic: true,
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

  async function hydrateDashboard(): Promise<void> {
    const [state, audit] = await Promise.all([
      apiGet<DashboardState>("/dashboard-state"),
      apiGet<AuditEvent[]>("/audit-feed?limit=80"),
    ]);

    setDashboard(state);
    setAuditEvents(audit);
    setLastRefresh(new Date().toLocaleTimeString());

    const preferred = selectedSignalId || state.active_hotspots[0]?.signal_id || state.signals[0]?.signal_id || "";
    if (preferred && preferred !== selectedSignalId) {
      setSelectedSignalId(preferred);
      await fetchSignalHistory(preferred);
      return;
    }
    if (preferred) {
      await fetchSignalHistory(preferred);
    }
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
      await apiPost("/run-cycle", {
        route_notifications: false,
      }, { timeoutMs: 90000, retries: 2 });
    } catch (err) {
      cycleError = err instanceof Error ? err.message : "Failed to run live cycle.";
    }

    try {
      await hydrateDashboard();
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
    try {
      await apiPost("/run-cycle", {
        route_notifications: false,
        scenario_id: selectedTemplateId,
      }, { timeoutMs: 90000, retries: 2 });
      await hydrateDashboard();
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
      await apiPost("/run-cycle", {
        route_notifications: false,
        overrides: customOverrides,
      }, { timeoutMs: 90000, retries: 2 });
      await hydrateDashboard();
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
      const result = await apiPost<InterpretationResult>("/interpret", {
        signal_id: selectedSignalId || null,
      }, { timeoutMs: 90000, retries: 2 });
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

  async function onSelectSignal(signalId: string): Promise<void> {
    setSelectedSignalId(signalId);
    await fetchSignalHistory(signalId);
    if (replayFrames.length) {
      await fetchReplaySignal(signalId);
    }
  }

  useEffect(() => {
    const boot = async () => {
      try {
        const templates = await apiGet<ScenarioTemplate[]>("/scenario-templates");
        setScenarioTemplates(templates);
        setSelectedTemplateId(templates[0]?.id ?? "");
        await loadReplayPresets();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load scenario templates.");
      }
      await runLiveCycle();
      try {
        const frames = await hydrateReplay();
        if (!frames) {
          await loadDemoReplay();
        }
      } catch {
        try {
          await loadDemoReplay();
        } catch {
          // Replay is optional for first-load.
        }
      }
    };

    void boot();

    const timer = window.setInterval(() => {
      if (!cycleRequestInFlightRef.current && !replayBuildInFlightRef.current) {
        void runLiveCycle();
      }
    }, 20000);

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
        <article className="kpi-card">
          <small>Total Signals</small>
          <strong>{kpis.total}</strong>
          <span>Registry coverage</span>
        </article>
        <article className="kpi-card">
          <small>Non-Green Signals</small>
          <strong>{kpis.nonGreen}</strong>
          <span>Requires monitoring</span>
        </article>
        <article className="kpi-card">
          <small>Critical Signals</small>
          <strong>{kpis.critical}</strong>
          <span>Red/Black status</span>
        </article>
        <article className="kpi-card">
          <small>Enterprise Stress Score</small>
          <strong>{kpis.severity}</strong>
          <span>Aggregate severity</span>
        </article>
      </section>

      {error ? <div className="error-banner">{error}</div> : null}

      <section className="grid-main">
        <SignalGrid
          signals={dashboard.signals}
          selectedSignalId={selectedSignalId}
          onSelectSignal={(id) => {
            void onSelectSignal(id);
          }}
        />
        <div className="stack-right">
          <GroupHealthBoard
            groups={dashboard.group_health}
            onSelectSignal={(id) => {
              void onSelectSignal(id);
            }}
          />
          <HotspotList
            hotspots={dashboard.active_hotspots}
            selectedSignalId={selectedSignalId}
            onSelectSignal={(id) => {
              void onSelectSignal(id);
            }}
          />
        </div>
      </section>

      <section className="row-full">
        <SignalHistoryChart
          signalId={selectedSignalId}
          points={signalHistory}
          signals={dashboard.signals}
          onSelectSignal={(id) => {
            void onSelectSignal(id);
          }}
        />
      </section>

      <section className="row-full">
        <ScenarioLab
          templates={scenarioTemplates}
          selectedTemplateId={selectedTemplateId}
          customOverrides={customOverrides}
          running={runningScenario}
          onSelectTemplate={setSelectedTemplateId}
          onRunTemplate={() => {
            void runScenarioTemplate();
          }}
          onChangeOverride={onChangeOverride}
          onRunCustom={() => {
            void runCustomScenario();
          }}
        />
      </section>

      <section className="row-full">
        <HistoricalReplayLab
          frames={replayFrames}
          signalPoints={replaySignalPoints}
          selectedFrameIndex={selectedReplayFrameIndex}
          selectedSignalId={selectedSignalId}
          availableSignalIds={
            dashboard.signals.length
              ? dashboard.signals.map((signal) => signal.signal_id)
              : (replayMeta?.signals ?? [])
          }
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
          result={agentResult}
          running={runningAgent}
          onRun={() => {
            void runInterpretation();
          }}
        />
      </section>

      <section className="row-full">
        <AuditFeed events={auditEvents} />
      </section>

      <section className="row-full">
        <PerplexityFinanceWorkbench />
      </section>

      <section className="row-full">
        <MethodologyPanel signalCount={dashboard.signals.length} />
      </section>
    </main>
  );
}
