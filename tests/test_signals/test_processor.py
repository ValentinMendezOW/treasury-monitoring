import asyncio
from pathlib import Path

from src.app_service import TreasurySentinelService


async def _run_cycle() -> str:
    root = Path(__file__).resolve().parents[2]
    service = TreasurySentinelService(root=root)
    result = await service.run_cycle(
        overrides={
            "CIBC_STOCK_DAILY": -6.5,
            "CIBC_CDS_5Y": 240.0,
            "EQUITY_VOL_VIX": 42.0,
            "USDCAD_FX": 1.5,
            "FACTIVA_SENTIMENT_CIBC": -0.7,
        },
        route_notifications=False,
    )
    return result.escalation_level


def test_processor_runs_cycle_with_overrides() -> None:
    level = asyncio.run(_run_cycle())
    assert level in {"level_1_ELEVATED", "level_2_HEIGHTENED", "level_3_CRISIS"}
