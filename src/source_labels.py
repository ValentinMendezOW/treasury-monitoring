from __future__ import annotations

from typing import Any


DIRECT_SOURCE_ALIASES = {
    "fred": "fred",
    "boe_api": "bank_of_england_api",
    "boc_api": "bank_of_canada_api",
    "perplexity_finance": "external_llm",
    "factiva": "synthetic_sentiment",
    "computed": "computed",
    "override": "manual_override",
}


def display_source_name(source_name: str | None, signal: dict[str, Any] | None = None) -> str:
    normalized = str(source_name or "").strip().lower()
    if not normalized:
        return "unknown"

    if normalized in DIRECT_SOURCE_ALIASES:
        return DIRECT_SOURCE_ALIASES[normalized]

    signal = signal or {}
    field = str(signal.get("bloomberg_field", "") or "").strip()
    ticker = str(signal.get("ticker", "") or "").strip()
    unit = str(signal.get("unit", "") or "").strip().lower()

    if normalized in {"bloomberg", "capitaliq"}:
        if field in {"CHG_PCT_1D", "CHG_PCT_5D"} or ticker.endswith("Curncy") or ticker == "VIX Index":
            return "yahoo"
        if field in {"CDS_SPREAD_5Y", "YAS_ASW_SPREAD"}:
            return "synthetic_credit_proxy"
        if unit == "sentiment_score":
            return "synthetic_sentiment"
        return "yahoo"

    return normalized
