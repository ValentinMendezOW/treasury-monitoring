from __future__ import annotations


SOURCE_DISPLAY_ALIASES = {
    "bloomberg": "yahoo",
    "capitaliq": "yahoo",
    "fred": "fred",
    "boe_api": "bank_of_england_api",
    "boc_api": "bank_of_canada_api",
    "perplexity_finance": "external_llm",
    "factiva": "synthetic_sentiment",
    "computed": "computed",
    "override": "manual_override",
}


def display_source_name(source_name: str | None) -> str:
    normalized = str(source_name or "").strip().lower()
    if not normalized:
        return "unknown"
    return SOURCE_DISPLAY_ALIASES.get(normalized, normalized)
