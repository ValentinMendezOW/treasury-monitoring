from __future__ import annotations

from src.ingestion.base import DataSource
from src.ingestion.bloomberg import BloombergSource
from src.ingestion.boc import BocSource
from src.ingestion.boe import BoeSource
from src.ingestion.capitaliq import CapitalIQSource
from src.ingestion.factiva import FactivaSource
from src.ingestion.fred import FredSource
from src.ingestion.perplexity_finance import PerplexityFinanceSource


def build_sources() -> dict[str, DataSource]:
    return {
        "bloomberg": BloombergSource(),
        "capitaliq": CapitalIQSource(),
        "factiva": FactivaSource(),
        "perplexity_finance": PerplexityFinanceSource(),
        "fred": FredSource(),
        "boe_api": BoeSource(),
        "boc_api": BocSource(),
        "computed": BloombergSource(),
    }
