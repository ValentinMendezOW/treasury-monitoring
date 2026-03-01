from typing import Optional, Union, List

import asyncio

from src.ingestion.perplexity_finance import PerplexityFinanceSource


def test_extract_json_blob_from_fenced_text() -> None:
    content = """```json
{"sentiment_label":"bearish","score":-0.42,"confidence":0.71}
```"""
    payload = PerplexityFinanceSource._extract_json_blob(content)
    assert payload is not None
    assert payload["sentiment_label"] == "bearish"
    assert payload["score"] == -0.42


def test_score_from_payload_with_numeric_score() -> None:
    payload = {"sentiment_label": "bullish", "score": 0.81}
    score = PerplexityFinanceSource._score_from_payload(payload)
    assert score == 0.81


def test_score_from_payload_with_label_only() -> None:
    payload = {"sentiment_label": "neutral"}
    score = PerplexityFinanceSource._score_from_payload(payload)
    assert score == 0.0


def test_fetch_uses_cache() -> None:
    source = PerplexityFinanceSource(api_key="test-key")
    calls = {"count": 0}

    async def fake_request(_: dict[str, object]) -> dict[str, object]:
        calls["count"] += 1
        return {
            "choices": [
                {
                    "message": {
                        "content": '{"sentiment_label":"bearish","score":-0.35,"confidence":0.67}',
                    }
                }
            ]
        }

    source._request_sentiment = fake_request  # type: ignore[method-assign]

    signal = {
        "id": "FACTIVA_SENTIMENT_CIBC",
        "entity": "Canadian Imperial Bank of Commerce",
        "perplexity_query": "Assess CIBC risk sentiment.",
        "perplexity_recency": "day",
    }

    first = asyncio.run(source.fetch(signal))
    second = asyncio.run(source.fetch(signal))

    assert first == -0.35
    assert second == -0.35
    assert calls["count"] == 1


def test_ask_returns_structured_payload() -> None:
    source = PerplexityFinanceSource(api_key="test-key")

    async def fake_request_chat(
        query: str,
        recency: Optional[str] = None,
        domain_filter: Optional[Union[str, List[str]]] = None,
    ) -> dict[str, object]:
        assert "liquidity" in query.lower()
        assert recency == "day"
        return {
            "citations": ["https://example.com/a", "https://example.com/b"],
            "choices": [
                {
                    "message": {
                        "content": (
                            '{"answer":"Funding conditions are stable with mild widening risks.",'
                            '"sentiment_label":"neutral","sentiment_score":0.05,'
                            '"confidence":0.64,"key_drivers":["CDS stable","VIX range-bound"]}'
                        )
                    }
                }
            ],
        }

    source._request_chat = fake_request_chat  # type: ignore[method-assign]

    result = asyncio.run(
        source.ask(
            query="What does current liquidity sentiment imply for CIBC funding spreads?",
            recency="day",
        )
    )

    assert result["sentiment_label"] == "neutral"
    assert result["sentiment_score"] == 0.05
    assert result["citations"] == ["https://example.com/a", "https://example.com/b"]
