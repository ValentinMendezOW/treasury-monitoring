from __future__ import annotations

import os
from typing import Any

from src.ingestion.base import DataSource
from src.ingestion.yfinance_fallback import YahooFinanceFallback
from src.utils import stable_noise


class BloombergSource(DataSource):
    name = "bloomberg"

    def __init__(self) -> None:
        self.fallback = YahooFinanceFallback()

    async def fetch(self, signal: dict[str, Any]) -> float:
        value = await self.fallback.metric_value(signal)
        if os.getenv("SIMULATE_CRISIS", "false").lower() in {"1", "true", "yes"}:
            unit = signal.get("unit")
            signal_id = signal.get("id", "")
            if unit in {"bps", "index_level"}:
                return value + abs(stable_noise(f"crisis:{signal_id}", scale=130.0, offset=160.0))
            if unit in {"percent", "rate"}:
                return value + stable_noise(f"crisis:{signal_id}", scale=4.0, offset=3.5)
        return value
