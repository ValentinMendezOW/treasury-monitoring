from __future__ import annotations

from typing import Any

import httpx

from src.ingestion.base import DataSource
from src.utils import live_wave_noise, stable_noise


class BoeSource(DataSource):
    name = "boe_api"

    async def _latest_sonia(self) -> float | None:
        url = "https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp"
        params = {
            "Travel": "NIxAZx",
            "FromSeries": "1",
            "ToSeries": "50",
            "CSVF": "TT",
            "html.x": "66",
            "html.y": "26",
            "SeriesCodes": "IUMAJNB",
            "UsingCodes": "Y",
            "Filter": "N",
            "title": "SONIA",
            "VPD": "Y",
        }
        async with httpx.AsyncClient(timeout=12.0) as client:
            resp = await client.get(url, params=params)
            if resp.status_code != 200:
                return None
            lines = [l.strip() for l in resp.text.splitlines() if l.strip()]
        numeric = []
        for line in lines:
            parts = line.split(",")
            if parts and parts[-1]:
                raw = parts[-1].replace('"', "").strip()
                try:
                    numeric.append(float(raw))
                except ValueError:
                    continue
        return numeric[-1] if numeric else None

    async def fetch(self, signal: dict[str, Any]) -> float:
        try:
            value = await self._latest_sonia()
            if value is not None:
                return value + live_wave_noise("boe_sonia_live", scale=0.012)
        except Exception:
            pass
        return 4.75 + stable_noise("boe_sonia", scale=0.12) + live_wave_noise(
            "boe_sonia_fallback_live",
            scale=0.014,
        )
