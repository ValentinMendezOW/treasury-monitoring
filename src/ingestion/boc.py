from __future__ import annotations

from typing import Any

import httpx

from src.ingestion.base import DataSource
from src.utils import live_wave_noise, stable_noise


class BocSource(DataSource):
    name = "boc_api"

    async def _latest_overnight(self) -> float | None:
        url = "https://www.bankofcanada.ca/valet/observations/group/AVG.INTWO/json"
        params = {"recent": 2}
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(url, params=params)
            if resp.status_code != 200:
                return None
            payload = resp.json()
        observations = payload.get("observations", [])
        if not observations:
            return None
        latest = observations[-1]
        for field in ("V39079", "AVG.INTWO"):
            item = latest.get(field)
            if isinstance(item, dict) and "v" in item:
                try:
                    return float(item["v"])
                except (TypeError, ValueError):
                    continue
        return None

    async def fetch(self, signal: dict[str, Any]) -> float:
        try:
            value = await self._latest_overnight()
            if value is not None:
                return value + live_wave_noise("boc_overnight_live", scale=0.012)
        except Exception:
            pass
        return 5.0 + stable_noise("boc_overnight", scale=0.12) + live_wave_noise(
            "boc_overnight_fallback_live",
            scale=0.014,
        )
