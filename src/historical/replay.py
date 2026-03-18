from __future__ import annotations

import asyncio
import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

from src.ingestion.factory import build_sources
from src.signals.processor import SignalProcessor
from src.signals.state import SignalStateMachine
from src.signals.timeseries import TimeSeriesStore
from src.thresholds.escalation_level import EscalationEngine
from src.thresholds.evaluator import ThresholdEvaluator


LEVEL_WEIGHT = {
    "green": 0,
    "yellow": 1,
    "orange": 2,
    "red": 3,
    "black": 4,
}

SYNTHETIC_REPLAY_PRESETS: dict[str, dict[str, float | str]] = {
    "stable_drift": {
        "name": "Stable Drift",
        "description": "Low-volatility baseline with mild credit drift and scattered yellow alerts.",
        "stress_bias": 0.9,
        "volatility": 0.8,
        "expected_level": "level_1_ELEVATED",
    },
    "credit_stress_wave": {
        "name": "Credit Stress Wave",
        "description": "Sustained credit widening, weaker sentiment, and elevated macro stress.",
        "stress_bias": 2.2,
        "volatility": 1.35,
        "expected_level": "level_2_HEIGHTENED",
    },
    "funding_squeeze": {
        "name": "Funding Squeeze",
        "description": "Acute liquidity shock with FX/rates dislocation and escalating funding actions.",
        "stress_bias": 3.1,
        "volatility": 1.95,
        "expected_level": "level_3_CRISIS",
    },
}


def _pct_change(current: float, previous: float | None) -> float:
    if previous in {None, 0.0}:
        return 0.0
    return ((current - previous) / previous) * 100.0


def _clamp(value: float, low: float, high: float) -> float:
    return min(high, max(low, value))


def _iso_at_close(date_str: str) -> str:
    return f"{date_str}T16:00:00Z"


def _date_key_from_ts(ts: int | float) -> str:
    return datetime.fromtimestamp(float(ts), tz=timezone.utc).date().isoformat()


class HistoricalReplayBuilder:
    def __init__(
        self,
        root: Path,
        signals: list[dict[str, Any]],
        evaluator: ThresholdEvaluator,
        escalation_engine: EscalationEngine,
    ) -> None:
        self.root = root
        self.signals = signals
        self.evaluator = evaluator
        self.escalation_engine = escalation_engine

    def _range_from_days(self, days: int) -> str:
        if days <= 30:
            return "3mo"
        if days <= 90:
            return "6mo"
        if days <= 180:
            return "1y"
        if days <= 365:
            return "2y"
        return "5y"

    async def _fetch_yahoo_series(self, symbol: str, days: int) -> list[dict[str, float | str]]:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
        params = {
            "range": self._range_from_days(days),
            "interval": "1d",
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.get(url, params=params)
                response.raise_for_status()
                payload = response.json()
        except Exception:
            return []

        result = payload.get("chart", {}).get("result") or []
        if not result:
            return []
        row = result[0]
        timestamps = row.get("timestamp", [])
        closes = row.get("indicators", {}).get("quote", [{}])[0].get("close", [])
        points: list[dict[str, float | str]] = []
        for ts, close in zip(timestamps, closes):
            if close is None:
                continue
            points.append(
                {
                    "date": _date_key_from_ts(ts),
                    "value": float(close),
                }
            )
        return points

    async def _fetch_fred_series(self, series_id: str, days: int) -> list[dict[str, float | str]]:
        start = (datetime.now(timezone.utc) - timedelta(days=days + 35)).date().isoformat()
        params = {
            "series_id": series_id,
            "observation_start": start,
            "file_type": "json",
        }
        url = "https://api.stlouisfed.org/fred/series/observations"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                response = await client.get(url, params=params)
                response.raise_for_status()
                payload = response.json()
        except Exception:
            return []

        points: list[dict[str, float | str]] = []
        for row in payload.get("observations", []):
            raw = row.get("value")
            if raw in {None, "."}:
                continue
            try:
                value = float(raw)
            except (TypeError, ValueError):
                continue
            points.append({"date": str(row.get("date")), "value": value})
        return points

    async def fetch_market_dump(self, days: int = 260) -> dict[str, Any]:
        cm_task = self._fetch_yahoo_series("CM.TO", days)
        vix_task = self._fetch_yahoo_series("^VIX", days)
        usdcad_task = self._fetch_yahoo_series("USDCAD=X", days)
        eurcad_task = self._fetch_yahoo_series("EURCAD=X", days)
        sofr_task = self._fetch_fred_series("SOFR", days)

        cm, vix, usdcad, eurcad, sofr = await asyncio.gather(
            cm_task,
            vix_task,
            usdcad_task,
            eurcad_task,
            sofr_task,
        )

        return {
            "metadata": {
                "generated_at_utc": datetime.now(timezone.utc).isoformat(),
                "days_requested": days,
                "source": "yahoo_chart+fred",
                "coverage": {
                    "cm_to": len(cm),
                    "vix": len(vix),
                    "usdcad": len(usdcad),
                    "eurcad": len(eurcad),
                    "sofr": len(sofr),
                },
            },
            "series": {
                "cm_to": cm,
                "vix": vix,
                "usdcad": usdcad,
                "eurcad": eurcad,
                "sofr": sofr,
            },
        }

    @staticmethod
    def _series_map(points: list[dict[str, Any]]) -> dict[str, float]:
        out: dict[str, float] = {}
        for row in points:
            try:
                date = str(row["date"])
                value = float(row["value"])
            except (KeyError, TypeError, ValueError):
                continue
            out[date] = value
        return out

    @staticmethod
    def _forward_fill(dates: list[str], values_map: dict[str, float], default: float) -> list[float]:
        out: list[float] = []
        current = default
        for date in dates:
            if date in values_map:
                current = values_map[date]
            out.append(current)
        return out

    def _build_synthetic_cm_series(self, days: int) -> list[dict[str, float | str]]:
        now = datetime.now(timezone.utc).date()
        rows: list[dict[str, float | str]] = []
        for idx in range(days):
            day = now - timedelta(days=(days - idx))
            seasonal = math.sin(idx / 13.0) * 1.9
            drift = (idx / max(days, 1)) * 4.5
            rows.append(
                {
                    "date": day.isoformat(),
                    "value": 56.0 + seasonal + drift,
                }
            )
        return rows

    def _build_synthetic_market_dump(self, days: int, preset_id: str = "stable_drift") -> dict[str, Any]:
        preset = SYNTHETIC_REPLAY_PRESETS.get(preset_id) or SYNTHETIC_REPLAY_PRESETS["stable_drift"]
        stress_bias = float(preset.get("stress_bias", 1.0))
        volatility = float(preset.get("volatility", 1.0))

        now = datetime.now(timezone.utc).date()
        cm: list[dict[str, float | str]] = []
        vix: list[dict[str, float | str]] = []
        usdcad: list[dict[str, float | str]] = []
        eurcad: list[dict[str, float | str]] = []
        sofr: list[dict[str, float | str]] = []

        for idx in range(days):
            day = now - timedelta(days=(days - idx))
            t = idx / max(days, 1)

            cyc_fast = math.sin(idx / 6.0) * volatility
            cyc_slow = math.cos(idx / 17.0) * volatility
            stress = max(0.0, stress_bias + cyc_fast * 0.7 + cyc_slow * 0.45)

            cm_value = 58.0 + (t * 2.6) - (stress * 1.9) + math.sin(idx / 13.0) * 1.1
            vix_value = 16.5 + (stress * 4.9) + max(0.0, math.sin(idx / 4.0)) * 1.8
            usdcad_value = 1.325 + (stress * 0.018) + math.cos(idx / 11.0) * 0.003
            eurcad_value = 1.46 + (stress * 0.013) + math.sin(idx / 10.0) * 0.0035
            sofr_value = 4.7 + (stress * 0.16) + math.sin(idx / 20.0) * 0.05

            cm.append({"date": day.isoformat(), "value": round(max(22.0, cm_value), 6)})
            vix.append({"date": day.isoformat(), "value": round(max(10.0, vix_value), 6)})
            usdcad.append({"date": day.isoformat(), "value": round(max(1.05, usdcad_value), 6)})
            eurcad.append({"date": day.isoformat(), "value": round(max(1.1, eurcad_value), 6)})
            sofr.append({"date": day.isoformat(), "value": round(max(0.1, sofr_value), 6)})

        return {
            "metadata": {
                "generated_at_utc": datetime.now(timezone.utc).isoformat(),
                "days_requested": days,
                "source": f"synthetic::{preset_id}",
                "preset_id": preset_id,
                "preset_name": str(preset.get("name", "Synthetic")),
                "coverage": {
                    "cm_to": len(cm),
                    "vix": len(vix),
                    "usdcad": len(usdcad),
                    "eurcad": len(eurcad),
                    "sofr": len(sofr),
                },
            },
            "series": {
                "cm_to": cm,
                "vix": vix,
                "usdcad": usdcad,
                "eurcad": eurcad,
                "sofr": sofr,
            },
        }

    def _timeline_overrides(self, dump: dict[str, Any], days: int) -> list[dict[str, Any]]:
        series = dump.get("series", {})

        cm_points = list(series.get("cm_to", []))
        if not cm_points:
            cm_points = self._build_synthetic_cm_series(days)

        cm_map = self._series_map(cm_points)
        dates = sorted(cm_map.keys())[-days:]
        cm_values = [cm_map[d] for d in dates]

        vix_map = self._series_map(list(series.get("vix", [])))
        usdcad_map = self._series_map(list(series.get("usdcad", [])))
        eurcad_map = self._series_map(list(series.get("eurcad", [])))
        sofr_map = self._series_map(list(series.get("sofr", [])))

        vix_values = self._forward_fill(dates, vix_map, default=19.5)
        usdcad_values = self._forward_fill(dates, usdcad_map, default=1.35)
        eurcad_values = self._forward_fill(dates, eurcad_map, default=1.47)
        sofr_values = self._forward_fill(dates, sofr_map, default=5.05)

        rows: list[dict[str, Any]] = []
        for idx, date in enumerate(dates):
            cm = cm_values[idx]
            cm_prev = cm_values[idx - 1] if idx > 0 else cm
            cm_prev_5d = cm_values[idx - 5] if idx >= 5 else cm_prev

            cibc_daily = _pct_change(cm, cm_prev)
            cibc_weekly = _pct_change(cm, cm_prev_5d)

            vix = vix_values[idx]
            vix_prev = vix_values[idx - 1] if idx > 0 else vix
            vix_delta = vix - vix_prev

            usdcad = usdcad_values[idx]
            usdcad_prev = usdcad_values[idx - 1] if idx > 0 else usdcad
            usdcad_pct = _pct_change(usdcad, usdcad_prev)

            eurcad = eurcad_values[idx]
            eurcad_prev = eurcad_values[idx - 1] if idx > 0 else eurcad
            eurcad_pct = _pct_change(eurcad, eurcad_prev)

            sofr = sofr_values[idx]
            sofr_prev = sofr_values[idx - 1] if idx > 0 else sofr
            rate_shock_bps = abs((sofr - sofr_prev) * 100.0)

            stress = (
                max(0.0, -cibc_daily) * 1.15
                + max(0.0, -cibc_weekly) * 0.45
                + max(0.0, vix - 18.0) * 0.58
                + abs(usdcad_pct) * 1.7
                + abs(eurcad_pct) * 1.35
                + max(0.0, vix_delta) * 0.34
                + rate_shock_bps * 0.06
            )

            peer_base = max(34.0, 52.0 + (stress * 5.9))
            cyc1 = math.sin(idx / 7.0) * 1.2
            cyc2 = math.cos(idx / 9.0) * 1.0

            cibc_cds = max(40.0, peer_base + 9.0 + max(0.0, -cibc_daily) * 2.7 + max(0.0, -cibc_weekly) * 1.1)
            ry_cds = max(30.0, peer_base - 7.5 + cyc1)
            td_cds = max(30.0, peer_base - 5.2 + cyc2)
            bns_cds = max(30.0, peer_base - 6.0 - cyc1 * 0.35)
            bmo_cds = max(30.0, peer_base - 6.6 + cyc2 * 0.25)
            na_cds = max(30.0, peer_base - 8.1 - cyc2 * 0.3)

            spread_3y = max(8.0, 14.0 + cibc_cds * 0.24 + max(0.0, vix - 20.0) * 0.44)
            spread_5y = max(10.0, 21.0 + cibc_cds * 0.27 + max(0.0, vix - 20.0) * 0.62)

            sonia = max(0.0, sofr - 0.22 + math.sin(idx / 13.0) * 0.03)
            boc_overnight = max(0.0, sofr + 0.08 + math.cos(idx / 11.0) * 0.03)

            sentiment_cibc = _clamp(-0.02 - (stress * 0.021) + math.sin(idx / 9.0) * 0.03, -0.98, 0.45)
            sentiment_country = _clamp(
                -0.09 - (stress * 0.028) - max(0.0, vix - 24.0) * 0.008 + math.cos(idx / 7.0) * 0.025,
                -0.99,
                0.35,
            )

            rows.append(
                {
                    "timestamp_utc": _iso_at_close(date),
                    "overrides": {
                        "CIBC_STOCK_DAILY": cibc_daily,
                        "CIBC_STOCK_WEEKLY": cibc_weekly,
                        "CIBC_CDS_5Y": cibc_cds,
                        "RY_CDS_5Y": ry_cds,
                        "TD_CDS_5Y": td_cds,
                        "BNS_CDS_5Y": bns_cds,
                        "BMO_CDS_5Y": bmo_cds,
                        "NA_CDS_5Y": na_cds,
                        "CIBC_SECONDARY_SPREAD_3Y": spread_3y,
                        "CIBC_SECONDARY_SPREAD_5Y": spread_5y,
                        "EQUITY_VOL_VIX": vix,
                        "SOFR_RATE": sofr,
                        "BOE_SONIA": sonia,
                        "BOC_OVERNIGHT": boc_overnight,
                        "USDCAD_FX": usdcad,
                        "EURCAD_FX": eurcad,
                        "FACTIVA_SENTIMENT_CIBC": sentiment_cibc,
                        "FACTIVA_SENTIMENT_COUNTRY": sentiment_country,
                    },
                }
            )
        return rows

    async def build(
        self,
        days: int = 260,
        refresh_market_data: bool = False,
        dump_path: Path | None = None,
        prefer_synthetic: bool = False,
        synthetic_preset: str = "stable_drift",
    ) -> dict[str, Any]:
        data_dir = self.root / "data"
        data_dir.mkdir(parents=True, exist_ok=True)
        resolved_dump_path = dump_path if dump_path is not None else (data_dir / "historical_market_dump.json")
        replay_path = data_dir / "historical_replay.json"

        market_dump: dict[str, Any]
        if not refresh_market_data and resolved_dump_path.exists() and not prefer_synthetic:
            with resolved_dump_path.open("r", encoding="utf-8") as f:
                market_dump = json.load(f)
        elif prefer_synthetic:
            market_dump = self._build_synthetic_market_dump(days=days, preset_id=synthetic_preset)
            with resolved_dump_path.open("w", encoding="utf-8") as f:
                json.dump(market_dump, f, ensure_ascii=True, indent=2)
        else:
            try:
                market_dump = await self.fetch_market_dump(days=days)
            except Exception:
                market_dump = self._build_synthetic_market_dump(days=days, preset_id=synthetic_preset)
            with resolved_dump_path.open("w", encoding="utf-8") as f:
                json.dump(market_dump, f, ensure_ascii=True, indent=2)

        timeline = self._timeline_overrides(market_dump, days=days)
        if not timeline:
            raise ValueError("No historical timeline rows available.")

        temp_store_path = data_dir / "_historical_replay_tmp.jsonl"
        if temp_store_path.exists():
            temp_store_path.unlink()

        processor = SignalProcessor(
            signals=self.signals,
            data_sources=build_sources(),
            store=TimeSeriesStore(temp_store_path),
            evaluator=self.evaluator,
            state_machine=SignalStateMachine(),
        )

        frames: list[dict[str, Any]] = []
        prev_levels: dict[str, str] = {}
        for index, row in enumerate(timeline):
            timestamp_utc = str(row["timestamp_utc"])
            timestamp_dt = datetime.fromisoformat(timestamp_utc.replace("Z", "+00:00"))
            overrides = dict(row["overrides"])
            generated = await processor.process(overrides=overrides)
            snapshots = [snapshot.model_copy(update={"timestamp_utc": timestamp_dt}) for snapshot in generated]

            escalation_level, actions, counts = self.escalation_engine.compute(snapshots)

            triggered_signals: list[str] = []
            for snapshot in snapshots:
                prev = prev_levels.get(snapshot.signal_id)
                if prev is None:
                    continue
                if LEVEL_WEIGHT.get(snapshot.level, 0) > LEVEL_WEIGHT.get(prev, 0) and snapshot.level != "green":
                    triggered_signals.append(snapshot.signal_id)
                prev_levels[snapshot.signal_id] = snapshot.level
            for snapshot in snapshots:
                if snapshot.signal_id not in prev_levels:
                    prev_levels[snapshot.signal_id] = snapshot.level

            hotspots = sorted(
                [s for s in snapshots if s.level != "green"],
                key=lambda s: (LEVEL_WEIGHT.get(s.level, 0), abs(s.change)),
                reverse=True,
            )[:6]

            frames.append(
                {
                    "index": index,
                    "timestamp_utc": timestamp_utc,
                    "escalation_level": escalation_level,
                    "actions": actions,
                    "counts": counts,
                    "triggered_signals": triggered_signals,
                    "hotspots": [
                        {
                            "signal_id": s.signal_id,
                            "level": s.level,
                            "value": round(s.value, 6),
                            "change": round(s.change, 6),
                            "action": s.action,
                        }
                        for s in hotspots
                    ],
                    "snapshots": [s.model_dump(mode="json") for s in snapshots],
                }
            )

        if temp_store_path.exists():
            temp_store_path.unlink()

        dataset = {
            "metadata": {
                "built_at_utc": datetime.now(timezone.utc).isoformat(),
                "market_data_source": market_dump.get("metadata", {}).get("source", "unknown"),
                "synthetic_preset": market_dump.get("metadata", {}).get("preset_id"),
                "market_dump_path": str(resolved_dump_path),
                "frames": len(frames),
                "start_timestamp_utc": frames[0]["timestamp_utc"],
                "end_timestamp_utc": frames[-1]["timestamp_utc"],
                "signals": [s["id"] for s in self.signals],
            },
            "frames": frames,
        }
        with replay_path.open("w", encoding="utf-8") as f:
            json.dump(dataset, f, ensure_ascii=True)
        return dataset
