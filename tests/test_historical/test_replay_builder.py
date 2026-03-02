from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path

from src.app_service import TreasurySentinelService
from src.historical.replay import HistoricalReplayBuilder


def _series(start: datetime, days: int, base: float, step: float) -> list[dict[str, float | str]]:
    rows: list[dict[str, float | str]] = []
    for idx in range(days):
        day = (start + timedelta(days=idx)).date().isoformat()
        rows.append({"date": day, "value": base + (idx * step)})
    return rows


def test_timeline_overrides_has_required_signal_inputs_and_time_variation() -> None:
    root = Path(__file__).resolve().parents[2]
    service = TreasurySentinelService(root=root)
    builder = HistoricalReplayBuilder(
        root=root,
        signals=service.signals,
        evaluator=service.evaluator,
        escalation_engine=service.escalation_engine,
    )

    start = datetime(2024, 1, 2, tzinfo=timezone.utc)
    dump = {
        "metadata": {},
        "series": {
            "cm_to": _series(start, days=18, base=58.0, step=0.12),
            "vix": _series(start, days=18, base=17.5, step=0.25),
            "usdcad": _series(start, days=18, base=1.33, step=0.001),
            "eurcad": _series(start, days=18, base=1.45, step=0.0007),
            "sofr": _series(start, days=18, base=5.1, step=-0.002),
        },
    }

    rows = builder._timeline_overrides(dump=dump, days=15)
    assert len(rows) == 15

    required_base_signals = [s["id"] for s in service.signals if not s.get("computed")]
    last_overrides = rows[-1]["overrides"]
    for signal_id in required_base_signals:
        assert signal_id in last_overrides

    daily_moves = [row["overrides"]["CIBC_STOCK_DAILY"] for row in rows]
    assert any(abs(daily_moves[i] - daily_moves[i - 1]) > 1e-9 for i in range(1, len(daily_moves)))


def test_build_works_with_synthetic_preset_without_network() -> None:
    root = Path(__file__).resolve().parents[2]
    service = TreasurySentinelService(root=root)
    builder = HistoricalReplayBuilder(
        root=root,
        signals=service.signals,
        evaluator=service.evaluator,
        escalation_engine=service.escalation_engine,
    )

    dataset = asyncio.run(
        builder.build(
            days=45,
            refresh_market_data=False,
            prefer_synthetic=True,
            synthetic_preset="credit_stress_wave",
        )
    )
    metadata = dataset["metadata"]
    assert metadata["frames"] == 45
    assert metadata["market_data_source"].startswith("synthetic::")
