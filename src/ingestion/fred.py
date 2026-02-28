from __future__ import annotations

import os
from datetime import datetime, timedelta
from typing import Any

import httpx

from src.ingestion.base import DataSource
from src.utils import live_wave_noise, stable_noise


class FredSource(DataSource):
    name = "fred"

    async def _latest_fred_value(self, series_id: str) -> float | None:
        start_date = (datetime.utcnow() - timedelta(days=45)).strftime("%Y-%m-%d")
        params = {
            "series_id": series_id,
            "observation_start": start_date,
            "file_type": "json",
        }
        api_key = os.getenv("FRED_API_KEY")
        if api_key and "<" not in api_key:
            params["api_key"] = api_key
            url = "https://api.stlouisfed.org/fred/series/observations"
        else:
            url = "https://api.stlouisfed.org/fred/series/observations"
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            payload = resp.json()
        observations = payload.get("observations", [])
        values = [o.get("value") for o in observations if o.get("value") not in {".", None}]
        if not values:
            return None
        try:
            return float(values[-1])
        except (TypeError, ValueError):
            return None

    async def fetch(self, signal: dict[str, Any]) -> float:
        series = signal.get("fred_series", "SOFR")
        try:
            fetched = await self._latest_fred_value(series)
            if fetched is not None:
                return fetched + live_wave_noise(f"fred_live:{series}", scale=0.015)
        except Exception:
            pass
        base = 5.0 if series == "SOFR" else 3.5
        return base + stable_noise(f"fred:{series}", scale=0.2) + live_wave_noise(
            f"fred_fallback_live:{series}",
            scale=0.02,
        )
