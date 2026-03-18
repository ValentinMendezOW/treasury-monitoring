from __future__ import annotations

import asyncio
import copy
import json
import math
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from src.config_loader import ConfigLoader
from src.escalation.audit import AuditLogger
from src.escalation.router import EscalationRouter
from src.ingestion.factory import build_sources
from src.ingestion.perplexity_finance import PerplexityFinanceSource
from src.interpretation.agent import InterpretationAgent
from src.historical.replay import HistoricalReplayBuilder, SYNTHETIC_REPLAY_PRESETS
from src.models import CycleResult, InterpretationResult, SignalSnapshot
from src.signals.processor import SignalProcessor
from src.signals.registry import SignalRegistry
from src.signals.state import SignalStateMachine
from src.signals.timeseries import TimeSeriesStore
from src.thresholds.escalation_level import EscalationEngine
from src.thresholds.evaluator import ThresholdEvaluator
from src.utils import utc_now_iso


LEVEL_WEIGHT = {
    "green": 0,
    "yellow": 1,
    "orange": 2,
    "red": 3,
    "black": 4,
}


SCENARIO_TEMPLATES: dict[str, dict[str, Any]] = {
    "idiosyncratic_credit_shock": {
        "name": "Institution Credit Shock",
        "description": "Anchor credit spread and unsecured funding spreads widen relative to peers while institution sentiment deteriorates.",
        "expected_level": "level_3_CRISIS",
        "stress_tier": "crisis",
        "focus_signals": [
            "CIBC_CDS_5Y",
            "PEER_CDS_DIVERGENCE",
            "CIBC_SECONDARY_SPREAD_3Y",
            "CIBC_SECONDARY_SPREAD_5Y",
            "FACTIVA_SENTIMENT_CIBC",
        ],
        "expected_kpis": {
            "non_green": "6-9",
            "critical": "2-4",
            "stress_score": "12-18",
        },
        "overrides": {
            "CIBC_CDS_5Y": 330.0,
            "CIBC_STOCK_DAILY": -9.0,
            "CIBC_SECONDARY_SPREAD_3Y": 95.0,
            "CIBC_SECONDARY_SPREAD_5Y": 120.0,
            "FACTIVA_SENTIMENT_CIBC": -0.78,
        },
    },
    "market_volatility_spike": {
        "name": "Global Volatility Spike",
        "description": "Cross-asset volatility, rates, and FX move sharply in a short window.",
        "expected_level": "level_2_HEIGHTENED",
        "stress_tier": "heightened",
        "focus_signals": [
            "EQUITY_VOL_VIX",
            "USDCAD_FX",
            "EURCAD_FX",
            "SOFR_RATE",
            "BOC_OVERNIGHT",
        ],
        "expected_kpis": {
            "non_green": "4-7",
            "critical": "1-2",
            "stress_score": "7-12",
        },
        "overrides": {
            "EQUITY_VOL_VIX": 46.0,
            "USDCAD_FX": 1.46,
            "EURCAD_FX": 1.59,
            "SOFR_RATE": 6.3,
            "BOE_SONIA": 5.4,
            "BOC_OVERNIGHT": 5.7,
        },
    },
    "em_contagion_wave": {
        "name": "EM Contagion Wave",
        "description": "Negative sovereign sentiment propagates into funding and credit channels.",
        "expected_level": "level_2_HEIGHTENED",
        "stress_tier": "heightened",
        "focus_signals": [
            "FACTIVA_SENTIMENT_COUNTRY",
            "FACTIVA_SENTIMENT_CIBC",
            "CIBC_CDS_5Y",
            "USDCAD_FX",
            "EQUITY_VOL_VIX",
        ],
        "expected_kpis": {
            "non_green": "4-6",
            "critical": "0-2",
            "stress_score": "6-10",
        },
        "overrides": {
            "FACTIVA_SENTIMENT_COUNTRY": -0.82,
            "FACTIVA_SENTIMENT_CIBC": -0.55,
            "CIBC_CDS_5Y": 240.0,
            "USDCAD_FX": 1.43,
            "EQUITY_VOL_VIX": 37.5,
        },
    },
    "funding_market_freeze": {
        "name": "Funding Market Freeze",
        "description": "Rates and spreads gap wider at the same time, forcing contingency funding posture.",
        "expected_level": "level_3_CRISIS",
        "stress_tier": "crisis",
        "focus_signals": [
            "SOFR_RATE",
            "BOE_SONIA",
            "BOC_OVERNIGHT",
            "CIBC_SECONDARY_SPREAD_5Y",
            "CIBC_CDS_5Y",
            "EQUITY_VOL_VIX",
        ],
        "expected_kpis": {
            "non_green": "7-10",
            "critical": "3-5",
            "stress_score": "14-20",
        },
        "overrides": {
            "SOFR_RATE": 6.8,
            "BOE_SONIA": 5.9,
            "BOC_OVERNIGHT": 6.0,
            "CIBC_SECONDARY_SPREAD_5Y": 145.0,
            "CIBC_CDS_5Y": 365.0,
            "EQUITY_VOL_VIX": 56.0,
        },
    },
}


class TreasurySentinelService:
    def __init__(self, root: str | Path) -> None:
        self.root = Path(root)
        self.config = ConfigLoader(self.root)
        self.registry = SignalRegistry(self.root / "config" / "signals.yaml")
        self.base_signals = self.registry.load()
        self.signals = copy.deepcopy(self.base_signals)
        self.threshold_override_path = self.root / "data" / "signal_threshold_overrides.json"
        self._threshold_overrides = self._load_threshold_overrides()
        self._apply_threshold_overrides()

        threshold_cfg = self.config.thresholds()
        level_order = threshold_cfg.get("levels", {}).get("order", ["black", "red", "orange", "yellow", "green"])

        self.store = TimeSeriesStore(self.root / "data" / "signal_timeseries.jsonl")
        self.state = SignalStateMachine()
        self.evaluator = ThresholdEvaluator(level_order=level_order)
        self.data_sources = build_sources()
        self.processor = SignalProcessor(
            signals=self.signals,
            data_sources=self.data_sources,
            store=self.store,
            evaluator=self.evaluator,
            state_machine=self.state,
        )
        self.escalation_engine = EscalationEngine(self.config.escalation())
        self.audit = AuditLogger(self.root / "data" / "audit_log.jsonl")
        self.router = EscalationRouter(self.audit)
        self.agent = InterpretationAgent(self.root / "knowledge_base")
        self.replay_path = self.root / "data" / "historical_replay.json"
        self.replay_cache_dir = self.root / "data" / "replay_presets"
        self._historical_replay = self._load_historical_replay()
        self._last_cycle: CycleResult | None = None
        self._last_notified_at: datetime | None = None
        self.notification_cooldown_seconds = int(os.getenv("NOTIFICATION_COOLDOWN_SECONDS", "300"))
        self.llm_query_timeout_seconds = max(3.0, float(os.getenv("PPLX_CHAT_HARD_TIMEOUT_SECONDS", "12")))

    def _load_threshold_overrides(self) -> dict[str, dict[str, Any]]:
        if not self.threshold_override_path.exists():
            return {}
        try:
            with self.threshold_override_path.open("r", encoding="utf-8") as f:
                payload = json.load(f)
        except Exception:
            return {}
        if not isinstance(payload, dict):
            return {}
        normalized: dict[str, dict[str, Any]] = {}
        for signal_id, thresholds in payload.items():
            if not isinstance(signal_id, str) or not isinstance(thresholds, dict):
                continue
            try:
                normalized[signal_id] = self._normalize_thresholds(thresholds)
            except ValueError:
                continue
        return normalized

    def _save_threshold_overrides(self) -> None:
        self.threshold_override_path.parent.mkdir(parents=True, exist_ok=True)
        with self.threshold_override_path.open("w", encoding="utf-8") as f:
            json.dump(self._threshold_overrides, f, ensure_ascii=True, indent=2, sort_keys=True)

    def _find_signal_config(self, signal_id: str, signals: list[dict[str, Any]] | None = None) -> dict[str, Any] | None:
        for signal in signals or self.signals:
            if signal.get("id") == signal_id:
                return signal
        return None

    def _apply_threshold_overrides(self) -> None:
        for signal in self.signals:
            signal_id = str(signal.get("id", ""))
            override = self._threshold_overrides.get(signal_id)
            if override:
                signal["thresholds"] = copy.deepcopy(override)

    @staticmethod
    def _normalize_thresholds(thresholds: dict[str, Any]) -> dict[str, dict[str, Any]]:
        allowed_levels = {"green", "yellow", "orange", "red", "black"}
        allowed_ops = {"gt", "gte", "lt", "lte"}
        normalized: dict[str, dict[str, Any]] = {}

        for level, raw_rule in thresholds.items():
            if level not in allowed_levels:
                raise ValueError(f"Unsupported threshold level: {level}")
            if not isinstance(raw_rule, dict):
                raise ValueError(f"Threshold rule for {level} must be an object.")
            normalized_rule: dict[str, Any] = {}
            for key, value in raw_rule.items():
                if key == "action":
                    normalized_rule[key] = str(value).strip() or "none"
                    continue
                if "_" not in key:
                    raise ValueError(f"Threshold key '{key}' must be metric_operator format.")
                metric_name, op = key.rsplit("_", 1)
                if not metric_name or op not in allowed_ops:
                    raise ValueError(f"Unsupported threshold operator in key '{key}'.")
                try:
                    numeric_value = float(value)
                except (TypeError, ValueError) as exc:
                    raise ValueError(f"Threshold value for '{key}' must be numeric.") from exc
                if not math.isfinite(numeric_value):
                    raise ValueError(f"Threshold value for '{key}' must be finite.")
                normalized_rule[key] = numeric_value
            if "action" not in normalized_rule:
                normalized_rule["action"] = "none"
            normalized[level] = normalized_rule

        if not normalized:
            raise ValueError("Threshold policy cannot be empty.")
        if "green" not in normalized:
            raise ValueError("Threshold policy must include a green rule.")
        return normalized

    @staticmethod
    def _normalize_historical_replay(payload: Any) -> dict[str, Any]:
        if not isinstance(payload, dict):
            return {"metadata": {}, "frames": []}
        frames = payload.get("frames", [])
        if not isinstance(frames, list):
            frames = []
        metadata = payload.get("metadata", {})
        if not isinstance(metadata, dict):
            metadata = {}
        return {
            "metadata": metadata,
            "frames": frames,
        }

    def _load_historical_replay_from_path(self, path: Path) -> dict[str, Any]:
        if not path.exists():
            return {"metadata": {}, "frames": []}
        try:
            with path.open("r", encoding="utf-8") as f:
                payload = json.load(f)
        except Exception:
            return {"metadata": {}, "frames": []}
        return self._normalize_historical_replay(payload)

    def _load_historical_replay(self) -> dict[str, Any]:
        return self._load_historical_replay_from_path(self.replay_path)

    def _replay_cache_path(self, preset_id: str) -> Path:
        return self.replay_cache_dir / f"{preset_id}.json"

    def _replay_matches_preset(self, payload: dict[str, Any], preset_id: str, days: int) -> bool:
        metadata = payload.get("metadata", {})
        frames = payload.get("frames", [])
        if not isinstance(metadata, dict) or not isinstance(frames, list) or not frames:
            return False
        stored_preset = str(metadata.get("synthetic_preset", "")).strip()
        market_data_source = str(metadata.get("market_data_source", "")).strip()
        if stored_preset != preset_id and market_data_source != f"synthetic::{preset_id}":
            return False
        return len(frames) >= max(1, days)

    def _activate_replay_dataset(self, payload: dict[str, Any]) -> dict[str, object]:
        self._historical_replay = self._normalize_historical_replay(payload)
        return self.historical_replay_metadata()

    def _persist_replay_cache(self, preset_id: str, payload: dict[str, Any]) -> None:
        normalized = self._normalize_historical_replay(payload)
        self.replay_cache_dir.mkdir(parents=True, exist_ok=True)
        cache_path = self._replay_cache_path(preset_id)
        with cache_path.open("w", encoding="utf-8") as f:
            json.dump(normalized, f, ensure_ascii=True)

    def _top_trigger(self, snapshots: list[SignalSnapshot]) -> SignalSnapshot | None:
        ranked = sorted(
            snapshots,
            key=lambda s: (LEVEL_WEIGHT.get(s.level, 0), abs(s.change), abs(s.value)),
            reverse=True,
        )
        for item in ranked:
            if item.level in {"orange", "red", "black"}:
                return item
        return None

    def _should_route_notifications(self, escalation_level: str, snapshots: list[SignalSnapshot]) -> bool:
        # Always notify when there is no previous baseline.
        if self._last_cycle is None:
            return True

        previous_level = self._last_cycle.escalation_level
        if previous_level != escalation_level:
            return True

        if self._last_notified_at is not None:
            elapsed = (datetime.now(timezone.utc) - self._last_notified_at).total_seconds()
            if elapsed < self.notification_cooldown_seconds:
                return False

        prev_by_id = {row.signal_id: row for row in self._last_cycle.snapshots}
        for current in snapshots:
            previous = prev_by_id.get(current.signal_id)
            if previous is None:
                continue
            if current.level != previous.level and (
                LEVEL_WEIGHT.get(current.level, 0) >= 2 or LEVEL_WEIGHT.get(previous.level, 0) >= 2
            ):
                return True

            # Notify if critical signals move materially even without level change.
            if LEVEL_WEIGHT.get(current.level, 0) >= 3:
                baseline = max(1e-6, abs(previous.value))
                if abs(current.value - previous.value) / baseline >= 0.05:
                    return True

        # Emit sparse heartbeat notifications for persistent severe states after cooldown.
        return escalation_level in {"level_2_HEIGHTENED", "level_3_CRISIS"}

    def _signal_group(self, signal_id: str) -> str:
        sid = signal_id.upper()
        if "CDS" in sid or "SPREAD" in sid:
            return "credit_and_funding"
        if "FX" in sid:
            return "fx"
        if "SENTIMENT" in sid:
            return "sentiment"
        if "SOFR" in sid or "SONIA" in sid or "OVERNIGHT" in sid or "CORRA" in sid:
            return "rates"
        if "VIX" in sid or "STOCK" in sid:
            return "equity_and_volatility"
        return "macro"

    def _escalation_status_for(self, snapshots: list[SignalSnapshot]) -> dict[str, object]:
        if not snapshots:
            return {
                "escalation_level": "level_0_BAU",
                "actions": self.config.escalation().get("level_0_BAU", {}).get("actions", []),
                "counts": {"green": 0, "yellow": 0, "orange": 0, "red": 0, "black": 0},
            }
        level, actions, counts = self.escalation_engine.compute(snapshots)
        return {
            "escalation_level": level,
            "actions": actions,
            "counts": counts,
        }

    def _group_health(self, snapshots: list[SignalSnapshot]) -> list[dict[str, object]]:
        grouped: dict[str, dict[str, object]] = {}
        for snapshot in snapshots:
            group = self._signal_group(snapshot.signal_id)
            item = grouped.setdefault(
                group,
                {
                    "group": group,
                    "signals": 0,
                    "non_green": 0,
                    "worst_level": "green",
                    "avg_abs_change": 0.0,
                    "members": [],
                },
            )

            item["signals"] = int(item["signals"]) + 1
            if snapshot.level != "green":
                item["non_green"] = int(item["non_green"]) + 1
            if LEVEL_WEIGHT[snapshot.level] > LEVEL_WEIGHT[str(item["worst_level"])]:
                item["worst_level"] = snapshot.level
            item["avg_abs_change"] = float(item["avg_abs_change"]) + abs(snapshot.change)
            members = list(item["members"])
            members.append(snapshot.signal_id)
            item["members"] = members

        output = []
        for row in grouped.values():
            signals = max(1, int(row["signals"]))
            row["avg_abs_change"] = float(row["avg_abs_change"]) / signals
            output.append(row)

        output.sort(
            key=lambda r: (
                LEVEL_WEIGHT[str(r["worst_level"])],
                int(r["non_green"]),
                float(r["avg_abs_change"]),
            ),
            reverse=True,
        )
        return output

    async def run_cycle(
        self,
        overrides: dict[str, float] | None = None,
        route_notifications: bool = True,
        cycle_context: dict[str, Any] | None = None,
    ) -> CycleResult:
        snapshots = await self.processor.process(overrides=overrides)
        escalation_level, actions, counts = self.escalation_engine.compute(snapshots)

        interpretation_summary = None
        trigger = self._top_trigger(snapshots)
        if trigger is not None:
            interpretation = self.agent.analyze(trigger, snapshots, escalation_level)
            interpretation_summary = interpretation.situation_assessment
            self.audit.log(
                "interpretation_generated",
                {
                    "trigger_signal": trigger.signal_id,
                    "level": trigger.level,
                    "citations": interpretation.citations,
                },
            )

        notifications: list[dict[str, object]] = []
        should_notify = route_notifications and self._should_route_notifications(escalation_level, snapshots)
        if should_notify:
            notifications = await self.router.route(
                escalation_level=escalation_level,
                actions=actions,
                snapshots=snapshots,
                interpretation_summary=interpretation_summary,
            )
            self._last_notified_at = datetime.now(timezone.utc)
        elif route_notifications:
            self.audit.log(
                "notification_suppressed",
                {
                    "reason": "no_material_change_or_cooldown",
                    "escalation_level": escalation_level,
                    "cooldown_seconds": self.notification_cooldown_seconds,
                },
            )

        cycle = CycleResult(
            snapshots=snapshots,
            escalation_level=escalation_level,
            escalation_actions=actions,
            routed_notifications=notifications,
        )
        self._last_cycle = cycle

        hot = sorted(
            [s for s in snapshots if s.level != "green"],
            key=lambda s: (LEVEL_WEIGHT[s.level], abs(s.change)),
            reverse=True,
        )[:6]
        self.audit.log(
            "cycle_completed",
            {
                "escalation_level": escalation_level,
                "signals": len(snapshots),
                "counts": counts,
                "hotspots": [
                    {
                        "signal_id": s.signal_id,
                        "level": s.level,
                        "value": round(s.value, 6),
                        "change": round(s.change, 6),
                    }
                    for s in hot
                ],
                "context": cycle_context or {},
            },
        )
        return cycle

    async def run_scenario(self, scenario_id: str, route_notifications: bool = False) -> CycleResult:
        template = SCENARIO_TEMPLATES.get(scenario_id)
        if template is None:
            raise ValueError(f"Unknown scenario template: {scenario_id}")

        self.audit.log(
            "scenario_started",
            {
                "scenario_id": scenario_id,
                "name": template["name"],
                "description": template["description"],
            },
        )

        return await self.run_cycle(
            overrides=dict(template.get("overrides", {})),
            route_notifications=route_notifications,
            cycle_context={
                "mode": "scenario",
                "scenario_id": scenario_id,
                "scenario_name": template["name"],
                "expected_level": template.get("expected_level"),
            },
        )

    def scenario_templates(self) -> list[dict[str, object]]:
        return [
            {
                "id": scenario_id,
                "name": template["name"],
                "description": template["description"],
                "expected_level": template.get("expected_level"),
                "stress_tier": template.get("stress_tier"),
                "focus_signals": template.get("focus_signals", []),
                "expected_kpis": template.get("expected_kpis", {}),
                "overrides": template.get("overrides", {}),
            }
            for scenario_id, template in SCENARIO_TEMPLATES.items()
        ]

    def update_signal_thresholds(self, signal_id: str, thresholds: dict[str, Any]) -> dict[str, object]:
        signal = self._find_signal_config(signal_id)
        if signal is None:
            raise ValueError(f"Unknown signal id: {signal_id}")
        normalized = self._normalize_thresholds(thresholds)
        signal["thresholds"] = copy.deepcopy(normalized)
        self._threshold_overrides[signal_id] = normalized
        self._save_threshold_overrides()
        self.audit.log(
            "signal_thresholds_updated",
            {
                "signal_id": signal_id,
                "levels": list(normalized.keys()),
            },
        )
        return copy.deepcopy(signal)

    def reset_signal_thresholds(self, signal_id: str) -> dict[str, object]:
        signal = self._find_signal_config(signal_id)
        if signal is None:
            raise ValueError(f"Unknown signal id: {signal_id}")
        base_signal = self._find_signal_config(signal_id, signals=self.base_signals)
        if base_signal is None:
            raise ValueError(f"Missing base signal config for: {signal_id}")
        signal["thresholds"] = copy.deepcopy(base_signal.get("thresholds", {}))
        self._threshold_overrides.pop(signal_id, None)
        self._save_threshold_overrides()
        self.audit.log(
            "signal_thresholds_reset",
            {
                "signal_id": signal_id,
            },
        )
        return copy.deepcopy(signal)

    def latest_signals(self) -> list[SignalSnapshot]:
        by_id = self.store.latest_all()
        ordered = []
        for signal in self.signals:
            signal_id = signal["id"]
            if signal_id in by_id:
                ordered.append(by_id[signal_id])
        return ordered

    def escalation_status(self) -> dict[str, object]:
        snapshots = self.latest_signals()
        return self._escalation_status_for(snapshots)

    def dashboard_state(self) -> dict[str, object]:
        snapshots = self.latest_signals()
        status = self._escalation_status_for(snapshots)
        hotspots = sorted(
            [s for s in snapshots if s.level != "green"],
            key=lambda s: (LEVEL_WEIGHT[s.level], abs(s.change)),
            reverse=True,
        )[:8]

        return {
            "timestamp_utc": utc_now_iso(),
            "signals": [item.model_dump(mode="json") for item in snapshots],
            "escalation": status,
            "group_health": self._group_health(snapshots),
            "active_hotspots": [item.model_dump(mode="json") for item in hotspots],
            "last_cycle": self._last_cycle.model_dump(mode="json") if self._last_cycle else None,
        }

    def recent_signal_history(self, limit: int = 300) -> list[dict[str, object]]:
        rows = self.store.recent(limit=limit)
        return [row.model_dump(mode="json") for row in rows]

    def signal_history(self, signal_id: str, limit: int = 200) -> list[dict[str, object]]:
        rows = self.store.recent_for_signal(signal_id=signal_id, limit=limit)
        return [row.model_dump(mode="json") for row in rows]

    def audit_feed(self, limit: int = 200, event_type: str | None = None) -> list[dict[str, object]]:
        return self.audit.recent(limit=limit, event_type=event_type)

    async def interpret(self, signal_id: str | None = None) -> InterpretationResult:
        snapshots = self.latest_signals()
        if not snapshots:
            seed_cycle = await self.run_cycle(
                route_notifications=False,
                cycle_context={"mode": "interpret_seed"},
            )
            snapshots = list(seed_cycle.snapshots)
            if not snapshots:
                raise ValueError("No signals available after seeding cycle.")

        trigger: SignalSnapshot | None = None
        if signal_id:
            for s in snapshots:
                if s.signal_id == signal_id:
                    trigger = s
                    break
            if trigger is None:
                trigger = self._top_trigger(snapshots)
        else:
            trigger = self._top_trigger(snapshots)
        if trigger is None:
            trigger = max(snapshots, key=lambda s: abs(s.change))

        tier = self.escalation_status()["escalation_level"]
        return self.agent.analyze(trigger, snapshots, str(tier))

    async def build_historical_replay(
        self,
        days: int = 260,
        refresh_market_data: bool = False,
        dump_path: str | None = None,
        prefer_synthetic: bool = True,
        synthetic_preset: str = "stable_drift",
    ) -> dict[str, object]:
        if synthetic_preset not in SYNTHETIC_REPLAY_PRESETS:
            synthetic_preset = "stable_drift"

        resolved_dump_path: Path | None = None
        if dump_path:
            candidate = Path(dump_path)
            resolved_dump_path = candidate if candidate.is_absolute() else (self.root / candidate)

        builder = HistoricalReplayBuilder(
            root=self.root,
            signals=self.signals,
            evaluator=self.evaluator,
            escalation_engine=self.escalation_engine,
        )
        dataset = await builder.build(
            days=days,
            refresh_market_data=refresh_market_data,
            dump_path=resolved_dump_path,
            prefer_synthetic=prefer_synthetic,
            synthetic_preset=synthetic_preset,
        )
        self._historical_replay = dataset
        if prefer_synthetic:
            preset_id = str(dataset.get("metadata", {}).get("synthetic_preset", "")).strip()
            if preset_id:
                self._persist_replay_cache(preset_id, dataset)
        metadata = dict(dataset.get("metadata", {}))
        self.audit.log(
            "historical_replay_built",
            {
                "frames": metadata.get("frames", 0),
                "start_timestamp_utc": metadata.get("start_timestamp_utc"),
                "end_timestamp_utc": metadata.get("end_timestamp_utc"),
                "market_data_source": metadata.get("market_data_source"),
                "synthetic_preset": metadata.get("synthetic_preset"),
            },
        )
        return metadata

    async def load_demo_replay(self, preset_id: str, days: int = 260) -> dict[str, object]:
        if preset_id not in SYNTHETIC_REPLAY_PRESETS:
            raise ValueError(f"Unknown replay demo preset: {preset_id}")
        if self._replay_matches_preset(self._historical_replay, preset_id, days):
            return self.historical_replay_metadata()

        cached_replay = self._load_historical_replay_from_path(self._replay_cache_path(preset_id))
        if self._replay_matches_preset(cached_replay, preset_id, days):
            return self._activate_replay_dataset(cached_replay)

        current_replay = self._load_historical_replay_from_path(self.replay_path)
        if self._replay_matches_preset(current_replay, preset_id, days):
            self._persist_replay_cache(preset_id, current_replay)
            return self._activate_replay_dataset(current_replay)

        return await self.build_historical_replay(
            days=days,
            refresh_market_data=False,
            prefer_synthetic=True,
            synthetic_preset=preset_id,
        )

    def historical_replay_demo_presets(self) -> list[dict[str, object]]:
        return [
            {
                "id": preset_id,
                "name": str(meta.get("name", preset_id)),
                "description": str(meta.get("description", "")),
                "expected_level": str(meta.get("expected_level", "")),
            }
            for preset_id, meta in SYNTHETIC_REPLAY_PRESETS.items()
        ]

    def historical_replay_metadata(self) -> dict[str, object]:
        meta = dict(self._historical_replay.get("metadata", {}))
        return {
            "built_at_utc": str(meta.get("built_at_utc", "")),
            "market_data_source": str(meta.get("market_data_source", "")),
            "synthetic_preset": str(meta.get("synthetic_preset", "")),
            "market_dump_path": str(meta.get("market_dump_path", "")),
            "frames": int(meta.get("frames", 0) or 0),
            "start_timestamp_utc": str(meta.get("start_timestamp_utc", "")),
            "end_timestamp_utc": str(meta.get("end_timestamp_utc", "")),
            "signals": list(meta.get("signals", [])),
        }

    def historical_replay_frames(self, limit: int = 400) -> list[dict[str, object]]:
        frames = list(self._historical_replay.get("frames", []))
        if limit > 0:
            frames = frames[-limit:]
        output: list[dict[str, object]] = []
        for frame in frames:
            row = dict(frame)
            row.pop("snapshots", None)
            output.append(row)
        return output

    def historical_replay_frame(self, frame_index: int) -> dict[str, object]:
        frames = list(self._historical_replay.get("frames", []))
        if frame_index < 0 or frame_index >= len(frames):
            raise ValueError(f"Frame index {frame_index} out of range (0..{max(len(frames) - 1, 0)}).")
        return dict(frames[frame_index])

    def historical_replay_signal(self, signal_id: str, limit: int = 400) -> list[dict[str, object]]:
        frames = list(self._historical_replay.get("frames", []))
        points: list[dict[str, object]] = []
        for frame in frames:
            snapshots = frame.get("snapshots", [])
            if not isinstance(snapshots, list):
                continue
            for snapshot in snapshots:
                if not isinstance(snapshot, dict):
                    continue
                if snapshot.get("signal_id") != signal_id:
                    continue
                points.append(
                    {
                        "index": frame.get("index"),
                        "timestamp_utc": frame.get("timestamp_utc"),
                        "name": snapshot.get("name"),
                        "value": snapshot.get("value"),
                        "previous_value": snapshot.get("previous_value"),
                        "change": snapshot.get("change"),
                        "pct_change": snapshot.get("pct_change"),
                        "level": snapshot.get("level"),
                        "action": snapshot.get("action"),
                        "source": snapshot.get("source"),
                        "metrics": snapshot.get("metrics", {}),
                    }
                )
                break
        if limit > 0:
            points = points[-limit:]
        return points

    @staticmethod
    def _sentiment_label_from_score(score: float) -> str:
        if score > 0.15:
            return "bullish"
        if score < -0.15:
            return "bearish"
        return "neutral"

    async def _perplexity_query_fallback(
        self,
        query: str,
        recency: str | None,
        reason: str,
    ) -> dict[str, object]:
        snapshots = self.latest_signals()
        if not snapshots:
            await self.run_cycle(
                route_notifications=False,
                cycle_context={"mode": "perplexity_fallback_seed"},
            )
            snapshots = self.latest_signals()

        sentiment_ids = {"FACTIVA_SENTIMENT_CIBC", "FACTIVA_SENTIMENT_COUNTRY"}
        sentiment_rows = [row for row in snapshots if row.signal_id in sentiment_ids]
        if sentiment_rows:
            sentiment_score = sum(row.value for row in sentiment_rows) / len(sentiment_rows)
        else:
            sentiment_score = 0.0
        sentiment_label = self._sentiment_label_from_score(sentiment_score)

        stressed = sorted(
            [row for row in snapshots if row.level != "green"],
            key=lambda row: (LEVEL_WEIGHT.get(row.level, 0), abs(row.change)),
            reverse=True,
        )[:4]
        key_drivers = (
            [f"{row.signal_id}: {row.level.upper()} (delta {row.change:+.2f})" for row in stressed]
            if stressed
            else ["Current cycle is predominantly green; no major stressed hotspots detected."]
        )

        reason_lower = reason.lower()
        missing_key = "pplx_api_key" in reason_lower or "perplexity_api_key" in reason_lower
        if missing_key:
            answer = (
                "The external finance LLM tool is not configured on the backend right now, so this response is generated "
                "from local signal state and fallback sentiment logic. Add PPLX_API_KEY in Render and redeploy to enable "
                "live external market-context responses with citations."
            )
            configuration_hint = (
                "Set PPLX_API_KEY in Render environment variables and redeploy the API service."
            )
        else:
            answer = (
                "The external finance LLM tool is temporarily unavailable, so this response is generated from local signal state "
                "and fallback sentiment logic to keep the dashboard usable."
            )
            configuration_hint = (
                "Check Render logs for transient upstream errors/timeouts. "
                "If persistent, verify PPLX_API_KEY validity and model settings."
            )

        return {
            "answer": answer,
            "sentiment_label": sentiment_label,
            "sentiment_score": round(sentiment_score, 4),
            "confidence": None,
            "key_drivers": key_drivers,
            "citations": [],
            "model": "fallback-local",
            "recency": (recency or "day"),
            "fallback_mode": True,
            "configuration_hint": configuration_hint,
            "error_reason": reason,
            "query_echo": query[:500],
        }

    async def query_perplexity_finance(
        self,
        query: str,
        recency: str | None = None,
        history: list[dict[str, str]] | None = None,
    ) -> dict[str, object]:
        source = self.data_sources.get("perplexity_finance")
        if not isinstance(source, PerplexityFinanceSource):
            raise RuntimeError("External finance LLM source is not configured.")

        sanitized_history: list[dict[str, str]] = []
        for turn in history or []:
            role = str(turn.get("role", "")).strip().lower()
            content = str(turn.get("content", "")).strip()
            if role not in {"user", "assistant"} or not content:
                continue
            sanitized_history.append({"role": role, "content": content[:4000]})

        try:
            result = await asyncio.wait_for(
                source.ask(
                    query=query,
                    recency=recency,
                    conversation_history=sanitized_history,
                ),
                timeout=self.llm_query_timeout_seconds,
            )
        except asyncio.TimeoutError:
            result = await self._perplexity_query_fallback(
                query=query,
                recency=recency,
                reason=f"External finance LLM timed out after {self.llm_query_timeout_seconds:.0f}s.",
            )
            self.audit.log(
                "perplexity_finance_query_fallback",
                {
                    "query": query[:500],
                    "reason": f"timeout_after_{self.llm_query_timeout_seconds:.0f}s",
                    "history_len": len(sanitized_history),
                },
            )
            return result
        except Exception as exc:
            result = await self._perplexity_query_fallback(
                query=query,
                recency=recency,
                reason=str(exc),
            )
            self.audit.log(
                "perplexity_finance_query_fallback",
                {
                    "query": query[:500],
                    "reason": str(exc)[:500],
                    "history_len": len(sanitized_history),
                },
            )
            return result

        self.audit.log(
            "perplexity_finance_query",
            {
                "query": query[:500],
                "sentiment_label": result.get("sentiment_label"),
                "sentiment_score": result.get("sentiment_score"),
                "citations": len(result.get("citations", [])) if isinstance(result.get("citations"), list) else 0,
                "history_len": len(sanitized_history),
            },
        )
        return result
