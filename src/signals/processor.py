from __future__ import annotations

import math
import os
from statistics import mean
from typing import Any

from src.ingestion.base import DataSource
from src.models import SignalSnapshot
from src.source_labels import display_source_name
from src.signals.state import SignalStateMachine
from src.signals.timeseries import TimeSeriesStore
from src.thresholds.evaluator import ThresholdEvaluator


class SignalProcessor:
    def __init__(
        self,
        signals: list[dict[str, Any]],
        data_sources: dict[str, DataSource],
        store: TimeSeriesStore,
        evaluator: ThresholdEvaluator,
        state_machine: SignalStateMachine,
    ) -> None:
        self.signals = signals
        self.data_sources = data_sources
        self.store = store
        self.evaluator = evaluator
        self.state_machine = state_machine
        self.enable_perplexity_ingestion = str(
            os.getenv("ENABLE_PERPLEXITY_SIGNAL_INGESTION", "0")
        ).strip().lower() in {"1", "true", "yes", "on"}

    async def _fetch_with_fallback(self, signal: dict[str, Any]) -> tuple[float, str]:
        source_name = signal.get("source", "bloomberg")
        fallback_name = signal.get("fallback_source")
        if source_name == "perplexity_finance" and not self.enable_perplexity_ingestion and fallback_name:
            source_name = str(fallback_name)

        source = self.data_sources[source_name]
        try:
            return await source.fetch(signal), source_name
        except Exception:
            if fallback_name and fallback_name in self.data_sources:
                return await self.data_sources[fallback_name].fetch(signal), fallback_name
            raise

    def _build_metrics(
        self,
        signal: dict[str, Any],
        value: float,
        previous_value: float | None,
    ) -> tuple[float, float, dict[str, float]]:
        def _safe(num: float) -> float:
            return float(num) if math.isfinite(float(num)) else 0.0

        unit = signal.get("unit")
        field = signal.get("bloomberg_field", "")
        direction = str(signal.get("direction", "")).lower()

        value = _safe(value)
        prev = _safe(previous_value) if previous_value is not None else None

        if field in {"CHG_PCT_1D", "CHG_PCT_5D"}:
            change = value
            pct_change = value
            abs_change_metric = abs(value)
        else:
            if prev is None:
                change = 0.0
                pct_change = 0.0
            else:
                change = value - prev
                pct_change = (change / prev) * 100.0 if prev else 0.0
            abs_change_metric = abs(change)

        if unit in {"percent", "rate"} and field not in {"CHG_PCT_1D", "CHG_PCT_5D"}:
            # Standardize rate/percent deltas in bps for threshold consistency.
            daily_change = abs(change) * 100.0
        else:
            daily_change = abs(change)

        daily_widening = max(change, 0.0)
        negative_move = max(-change, 0.0)
        positive_move = max(change, 0.0)

        if direction == "negative_is_bad":
            directional_risk = max(-(value if field in {"CHG_PCT_1D", "CHG_PCT_5D"} else change), 0.0)
        elif direction in {"positive_is_bad", "spike_is_bad"}:
            directional_risk = max(change, 0.0)
        elif direction == "volatility_is_bad":
            directional_risk = abs(pct_change if field not in {"CHG_PCT_1D", "CHG_PCT_5D"} else value)
        else:
            directional_risk = abs_change_metric

        metrics = {
            "level": _safe(value),
            "abs_level": abs(value),
            "abs_change": _safe(abs_change_metric),
            "daily_change": _safe(daily_change),
            "daily_widening": _safe(daily_widening),
            "daily_pct_change": _safe(abs(pct_change if field not in {"CHG_PCT_1D", "CHG_PCT_5D"} else value)),
            "negative_move": _safe(negative_move),
            "positive_move": _safe(positive_move),
            "directional_risk": _safe(directional_risk),
            "score": _safe(value),
            "divergence": _safe(value),
        }
        return _safe(change), _safe(pct_change), metrics

    def _compute_derived(self, signal: dict[str, Any], values: dict[str, float]) -> float:
        signal_id = signal.get("id")
        if signal_id == "PEER_CDS_DIVERGENCE":
            cibc = values["CIBC_CDS_5Y"]
            peers = [
                values["RY_CDS_5Y"],
                values["TD_CDS_5Y"],
                values["BNS_CDS_5Y"],
                values["BMO_CDS_5Y"],
                values["NA_CDS_5Y"],
            ]
            return cibc - mean(peers)
        return 0.0

    async def process(self, overrides: dict[str, float] | None = None) -> list[SignalSnapshot]:
        overrides = overrides or {}
        snapshots: list[SignalSnapshot] = []
        values: dict[str, float] = {}

        base_signals = [s for s in self.signals if not s.get("computed")]
        for signal in base_signals:
            signal_id = signal["id"]
            previous = self.store.latest(signal_id)
            previous_value = previous.value if previous else None

            if signal_id in overrides:
                value = overrides[signal_id]
                source_used = "override"
            else:
                value, source_used = await self._fetch_with_fallback(signal)

            change, pct_change, metrics = self._build_metrics(signal, value, previous_value)
            level, action = self.evaluator.evaluate(metrics, signal.get("thresholds", {}))
            snapshot = SignalSnapshot(
                signal_id=signal_id,
                name=signal.get("name", signal_id),
                value=float(value),
                previous_value=previous_value,
                change=float(change),
                pct_change=float(pct_change),
                level=level,
                action=action,
                source=display_source_name(source_used, signal),
                metrics=metrics,
            )
            self.state_machine.update(signal_id, level)
            self.store.append(snapshot)
            snapshots.append(snapshot)
            values[signal_id] = snapshot.value

        derived_signals = [s for s in self.signals if s.get("computed")]
        for signal in derived_signals:
            signal_id = signal["id"]
            previous = self.store.latest(signal_id)
            previous_value = previous.value if previous else None
            value = self._compute_derived(signal, values)
            change, pct_change, metrics = self._build_metrics(signal, value, previous_value)
            level, action = self.evaluator.evaluate(metrics, signal.get("thresholds", {}))
            snapshot = SignalSnapshot(
                signal_id=signal_id,
                name=signal.get("name", signal_id),
                value=float(value),
                previous_value=previous_value,
                change=float(change),
                pct_change=float(pct_change),
                level=level,
                action=action,
                source=display_source_name("computed", signal),
                metrics=metrics,
            )
            self.state_machine.update(signal_id, level)
            self.store.append(snapshot)
            snapshots.append(snapshot)
            values[signal_id] = snapshot.value

        return snapshots
