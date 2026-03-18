from __future__ import annotations

import os
from typing import Any

from src.ingestion.base import DataSource
from src.ingestion.yfinance_fallback import YahooFinanceFallback
from src.utils import stable_noise


class FactivaSource(DataSource):
    name = "factiva"

    def __init__(self) -> None:
        self.fallback = YahooFinanceFallback()

    async def fetch(self, signal: dict[str, Any]) -> float:
        entity = signal.get("entity") or ",".join(signal.get("entities", [])) or signal.get("id", "MONITORED_ENTITY")
        value = await self.fallback.latest_sentiment(entity)
        if os.getenv("SIMULATE_CRISIS", "false").lower() in {"1", "true", "yes"}:
            return min(-0.95, value - abs(stable_noise(f"factiva:{entity}", scale=0.4, offset=0.45)))
        return value
