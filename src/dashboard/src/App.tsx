import React, { useEffect, useMemo, useState } from "react";
import { AgentPanel } from "./components/AgentPanel";
import { AuditFeed } from "./components/AuditFeed";
import { EscalationBanner } from "./components/EscalationBanner";
import { GroupHealthBoard } from "./components/GroupHealthBoard";
import { HotspotList } from "./components/HotspotList";
import { MethodologyPanel } from "./components/MethodologyPanel";
import { ScenarioLab } from "./components/ScenarioLab";
import { SignalGrid } from "./components/SignalGrid";
import { SignalHistoryChart } from "./components/SignalHistoryChart";
import { apiGet, apiPost } from "./lib/api";
import "./styles.css";
import type {
  AuditEvent,
  DashboardState,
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
    setRunningCycle(true);
    setError("");
    try {
      await apiPost("/run-cycle", {
        route_notifications: false,
      });
      await hydrateDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run live cycle.");
    } finally {
      setRunningCycle(false);
    }
  }

  async function runScenarioTemplate(): Promise<void> {
    if (!selectedTemplateId) {
      return;
    }
    setRunningScenario(true);
    setError("");
    try {
      await apiPost("/run-cycle", {
        route_notifications: false,
        scenario_id: selectedTemplateId,
      });
      await hydrateDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run template scenario.");
    } finally {
      setRunningScenario(false);
    }
  }

  async function runCustomScenario(): Promise<void> {
    setRunningScenario(true);
    setError("");
    try {
      await apiPost("/run-cycle", {
        route_notifications: false,
        overrides: customOverrides,
      });
      await hydrateDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run custom scenario.");
    } finally {
      setRunningScenario(false);
    }
  }

  async function runInterpretation(): Promise<void> {
    setRunningAgent(true);
    setError("");
    try {
      const result = await apiPost<InterpretationResult>("/interpret", {
        signal_id: selectedSignalId || null,
      });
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
  }

  useEffect(() => {
    const boot = async () => {
      try {
        const templates = await apiGet<ScenarioTemplate[]>("/scenario-templates");
        setScenarioTemplates(templates);
        setSelectedTemplateId(templates[0]?.id ?? "");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load scenario templates.");
      }
      await runLiveCycle();
    };

    void boot();

    const timer = window.setInterval(() => {
      if (!runningScenario && !runningCycle) {
        void runLiveCycle();
      }
    }, 20000);

    return () => window.clearInterval(timer);
  }, []);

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
        <MethodologyPanel signalCount={dashboard.signals.length} />
      </section>
    </main>
  );
}
