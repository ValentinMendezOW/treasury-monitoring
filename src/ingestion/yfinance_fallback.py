from __future__ import annotations

import math
from typing import Any

import httpx

from src.utils import stable_noise


class YahooFinanceFallback:
    """Uses free Yahoo chart endpoints as a Bloomberg/CapIQ fallback for PoC."""

    _bloomberg_to_yahoo = {
        "CM CN Equity": "CM.TO",
        "CM US Equity": "CM",
        "RY CN Equity": "RY.TO",
        "TD CN Equity": "TD.TO",
        "BNS CN Equity": "BNS.TO",
        "BMO CN Equity": "BMO.TO",
        "NA CN Equity": "NA.TO",
        "VIX Index": "^VIX",
        "USDCAD Curncy": "USDCAD=X",
        "EURCAD Curncy": "EURCAD=X",
        "GBPCAD Curncy": "GBPCAD=X",
        "JPYCAD Curncy": "JPYCAD=X",
    }

    _fx_bases = {
        "USDCAD Curncy": 1.35,
        "EURCAD Curncy": 1.47,
        "GBPCAD Curncy": 1.72,
        "JPYCAD Curncy": 0.009,
    }

    async def _chart(self, yahoo_symbol: str, range_: str = "1mo", interval: str = "1d") -> list[float]:
        url = f"https://query1.finance.yahoo.com/v8/finance/chart/{yahoo_symbol}"
        params = {"range": range_, "interval": interval}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(url, params=params)
                resp.raise_for_status()
                payload = resp.json()
        except Exception:
            return []
        result = payload.get("chart", {}).get("result") or []
        if not result:
            return []
        closes = result[0].get("indicators", {}).get("quote", [{}])[0].get("close", [])
        return [float(v) for v in closes if v is not None]

    def _is_valid(self, value: float) -> bool:
        return math.isfinite(value)

    def map_symbol(self, ticker: str | None) -> str | None:
        if not ticker:
            return None
        return self._bloomberg_to_yahoo.get(ticker, ticker)

    async def latest_price(self, ticker: str) -> float:
        yahoo = self.map_symbol(ticker)
        if yahoo is None:
            raise ValueError("Ticker is required")
        prices = await self._chart(yahoo, range_="5d", interval="1d")
        if prices:
            latest = prices[-1]
            if self._is_valid(latest):
                return latest
        return 100.0 + stable_noise(ticker, scale=3.5)

    async def pct_change(self, ticker: str, periods: int = 1) -> float:
        yahoo = self.map_symbol(ticker)
        if yahoo is None:
            raise ValueError("Ticker is required")
        prices = await self._chart(yahoo, range_="1mo", interval="1d")
        if len(prices) > periods:
            latest = prices[-1]
            prev = prices[-1 - periods]
            if prev != 0:
                return ((latest - prev) / prev) * 100.0
        return stable_noise(f"pct:{ticker}:{periods}", scale=1.5)

    async def latest_level(self, ticker: str) -> float:
        value = await self.latest_price(ticker)
        if ticker == "VIX Index":
            if 5.0 <= value <= 95.0:
                return value
            return 18.0 + stable_noise("vix_fallback", scale=6.0)
        return value

    async def latest_fx_rate(self, pair_ticker: str) -> float:
        try:
            raw = await self.latest_price(pair_ticker)
            # Guard against fallback equity-like values (e.g., ~100) contaminating FX series.
            if 0.0001 <= raw <= 10.0 and self._is_valid(raw):
                return raw
        except Exception:
            pass

        base = self._fx_bases.get(pair_ticker, 1.0)
        return base + stable_noise(pair_ticker, scale=0.02)

    async def latest_sentiment(self, entity: str) -> float:
        return max(-1.0, min(1.0, stable_noise(f"sent:{entity}", scale=0.35)))

    async def latest_cds(self, key: str, base_level: float = 90.0) -> float:
        return max(20.0, base_level + stable_noise(f"cds:{key}", scale=20.0))

    async def latest_spread(self, key: str, base_level: float = 45.0) -> float:
        return max(5.0, base_level + stable_noise(f"spread:{key}", scale=12.0))

    async def latest_rate(self, key: str, base_level: float) -> float:
        return max(0.0, base_level + stable_noise(f"rate:{key}", scale=0.15))

    async def metric_value(self, signal: dict[str, Any]) -> float:
        ticker = signal.get("ticker", "")
        field = signal.get("bloomberg_field")

        if field == "CHG_PCT_1D":
            return await self.pct_change(ticker, periods=1)
        if field == "CHG_PCT_5D":
            return await self.pct_change(ticker, periods=5)
        if field == "CDS_SPREAD_5Y":
            return await self.latest_cds(signal.get("id", ticker))
        if field == "YAS_ASW_SPREAD":
            return await self.latest_spread(signal.get("id", ticker))

        if ticker.endswith("Curncy"):
            return await self.latest_fx_rate(ticker)
        if ticker == "VIX Index":
            return await self.latest_level(ticker)

        if signal.get("unit") == "sentiment_score":
            entity = signal.get("entity") or signal.get("id", "UNKNOWN")
            return await self.latest_sentiment(entity)
        return await self.latest_price(ticker)
