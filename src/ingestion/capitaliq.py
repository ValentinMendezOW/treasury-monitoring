from __future__ import annotations

from typing import Any

from src.ingestion.base import DataSource
from src.ingestion.yfinance_fallback import YahooFinanceFallback


class CapitalIQSource(DataSource):
    name = "capitaliq"

    def __init__(self) -> None:
        self.fallback = YahooFinanceFallback()

    async def fetch(self, signal: dict[str, Any]) -> float:
        return await self.fallback.metric_value(signal)
