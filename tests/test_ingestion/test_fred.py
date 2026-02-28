import asyncio

from src.ingestion.fred import FredSource


async def _fetch() -> float:
    source = FredSource()
    return await source.fetch({"fred_series": "SOFR"})


def test_fred_source_returns_float() -> None:
    value = asyncio.run(_fetch())
    assert isinstance(value, float)
