from __future__ import annotations

import json
import math
import os
import re
import time
from typing import Any

import httpx

from src.ingestion.base import DataSource


_JSON_PATTERN = re.compile(r"\{.*\}", flags=re.DOTALL)
_LABEL_TO_SCORE = {
    "bullish": 0.6,
    "bearish": -0.6,
    "neutral": 0.0,
}


def _is_finite_number(value: Any) -> bool:
    if not isinstance(value, (float, int)):
        return False
    return math.isfinite(float(value))


class PerplexityFinanceSource(DataSource):
    name = "perplexity_finance"

    def __init__(self, api_key: str | None = None) -> None:
        key_from_env = self._api_key_from_env()
        self.api_key = (api_key if api_key is not None else (key_from_env or "")).strip()

        self.api_url = os.getenv("PPLX_FINANCE_API_URL", "https://api.perplexity.ai/chat/completions")
        self.model = os.getenv("PPLX_FINANCE_MODEL", "sonar-pro")
        fallback_models_raw = os.getenv("PPLX_FINANCE_MODEL_FALLBACKS", "sonar")
        self.model_fallbacks = [
            token.strip()
            for token in fallback_models_raw.split(",")
            if token.strip()
        ][:5]
        self.timeout_seconds = float(os.getenv("PPLX_FINANCE_TIMEOUT_SECONDS", "20"))
        self.chat_timeout_seconds = float(os.getenv("PPLX_FINANCE_CHAT_TIMEOUT_SECONDS", "10"))
        self.cache_ttl_seconds = max(10, int(os.getenv("PPLX_FINANCE_TTL_SECONDS", "300")))
        self.default_recency = os.getenv("PPLX_FINANCE_RECENCY", "day")
        self.chat_use_structured_output = os.getenv("PPLX_FINANCE_STRUCTURED_CHAT", "false").strip().lower() in {
            "1",
            "true",
            "yes",
            "on",
        }

        raw_domain_filter = os.getenv("PPLX_FINANCE_DOMAIN_FILTER", "")
        self.default_domain_filter = [token.strip() for token in raw_domain_filter.split(",") if token.strip()][:20]

        self._cache: dict[str, tuple[float, float]] = {}

    @staticmethod
    def _api_key_from_env() -> str:
        return (
            (os.getenv("PPLX_API_KEY") or "")
            or (os.getenv("PERPLEXITY_API_KEY") or "")
        ).strip()

    @staticmethod
    def _extract_json_blob(content: str) -> dict[str, Any] | None:
        text = content.strip()
        if not text:
            return None

        if text.startswith("```"):
            lines = text.splitlines()
            if len(lines) >= 2:
                lines = lines[1:]
            if lines and lines[-1].strip().startswith("```"):
                lines = lines[:-1]
            text = "\n".join(lines).strip()

        try:
            payload = json.loads(text)
            if isinstance(payload, dict):
                return payload
        except json.JSONDecodeError:
            pass

        match = _JSON_PATTERN.search(text)
        if not match:
            return None

        try:
            payload = json.loads(match.group(0))
            if isinstance(payload, dict):
                return payload
        except json.JSONDecodeError:
            return None
        return None

    @staticmethod
    def _score_from_payload(payload: dict[str, Any]) -> float | None:
        raw_score = payload.get("score")
        if _is_finite_number(raw_score):
            return max(-1.0, min(1.0, float(raw_score)))

        label = str(payload.get("sentiment_label", "")).strip().lower()
        if label in _LABEL_TO_SCORE:
            return _LABEL_TO_SCORE[label]
        return None

    @staticmethod
    def _score_from_text_fallback(text: str) -> float:
        lower = text.lower()
        if "bearish" in lower or "negative sentiment" in lower:
            return -0.55
        if "bullish" in lower or "positive sentiment" in lower:
            return 0.55
        return 0.0

    @classmethod
    def _normalize_answer_text(cls, text: str) -> tuple[str, dict[str, Any] | None]:
        current = str(text).strip()
        nested_payload: dict[str, Any] | None = None
        for _ in range(2):
            payload = cls._extract_json_blob(current)
            if not payload or not isinstance(payload.get("answer"), str):
                break
            candidate = str(payload.get("answer", "")).strip()
            if not candidate:
                break
            nested_payload = payload
            current = candidate
        return current, nested_payload

    def _cache_key(self, signal: dict[str, Any]) -> str:
        recency = str(signal.get("perplexity_recency", self.default_recency))
        query = self._build_query(signal)
        return f"{query}|{recency}"

    def _build_query(self, signal: dict[str, Any]) -> str:
        explicit = str(signal.get("perplexity_query", "")).strip()
        if explicit:
            return explicit

        entity = str(signal.get("entity", "")).strip()
        entities = signal.get("entities", [])
        if not entity and isinstance(entities, list):
            entity = ", ".join(str(item) for item in entities if item)

        if entity:
            return f"Assess current financial sentiment for {entity}. Focus on credit, liquidity, and market-risk implications."
        return f"Assess current financial sentiment for {signal.get('id', 'target')}."

    def _build_request_payload(self, signal: dict[str, Any], use_structured_output: bool) -> dict[str, Any]:
        query = self._build_query(signal)
        recency = str(signal.get("perplexity_recency", self.default_recency))
        domain_filter = signal.get("perplexity_domain_filter")
        if isinstance(domain_filter, str):
            domains = [token.strip() for token in domain_filter.split(",") if token.strip()][:20]
        elif isinstance(domain_filter, list):
            domains = [str(token).strip() for token in domain_filter if str(token).strip()][:20]
        else:
            domains = list(self.default_domain_filter)

        payload: dict[str, Any] = {
            "model": self.model,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "You are a financial risk sentiment classifier. "
                        "Classify latest sentiment as bullish, neutral, or bearish. "
                        "Score must be between -1.0 and 1.0 where negative means risk-off."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"Query: {query}\n"
                        "Return current sentiment for treasury risk monitoring over the requested recency window."
                    ),
                },
            ],
            "temperature": 0.0,
            "max_tokens": 250,
            "search_mode": "web",
            "search_recency_filter": recency,
            "search_language_filter": ["en"],
            "return_related_questions": False,
            "web_search_options": {
                "search_context_size": "medium",
                "user_location": {
                    "country": "US",
                },
            },
        }
        if domains:
            payload["search_domain_filter"] = domains

        if use_structured_output:
            payload["response_format"] = {
                "type": "json_schema",
                "json_schema": {
                    "name": "finance_sentiment",
                    "schema": {
                        "type": "object",
                        "additionalProperties": False,
                        "required": ["sentiment_label", "score"],
                        "properties": {
                            "sentiment_label": {
                                "type": "string",
                                "enum": ["bullish", "neutral", "bearish"],
                            },
                            "score": {
                                "type": "number",
                                "minimum": -1.0,
                                "maximum": 1.0,
                            },
                            "confidence": {
                                "type": "number",
                                "minimum": 0.0,
                                "maximum": 1.0,
                            },
                            "key_drivers": {
                                "type": "array",
                                "items": {"type": "string"},
                            },
                        },
                    },
                },
            }
        return payload

    def _normalize_domains(self, domain_filter: str | list[str] | None) -> list[str]:
        if isinstance(domain_filter, str):
            return [token.strip() for token in domain_filter.split(",") if token.strip()][:20]
        if isinstance(domain_filter, list):
            return [str(token).strip() for token in domain_filter if str(token).strip()][:20]
        return list(self.default_domain_filter)

    def _chat_model_candidates(self) -> list[str]:
        out: list[str] = []
        for model_name in [self.model, *self.model_fallbacks]:
            candidate = str(model_name).strip()
            if candidate and candidate not in out:
                out.append(candidate)
        if "sonar-pro" not in out:
            out.append("sonar-pro")
        return out

    @staticmethod
    def _is_model_unsupported(exc: httpx.HTTPStatusError) -> bool:
        if exc.response.status_code not in {400, 404, 422}:
            return False
        text = exc.response.text.lower()
        return (
            "model" in text
            and (
                "not found" in text
                or "unsupported" in text
                or "unknown" in text
                or "invalid" in text
                or "does not exist" in text
                or "unavailable" in text
            )
        )

    @staticmethod
    def _sanitize_history_messages(
        conversation_history: list[dict[str, str]] | None,
    ) -> list[dict[str, str]]:
        out: list[dict[str, str]] = []
        for turn in conversation_history or []:
            role = str(turn.get("role", "")).strip().lower()
            content = str(turn.get("content", "")).strip()
            if role not in {"user", "assistant"}:
                continue
            if not content:
                continue
            out.append({"role": role, "content": content[:4000]})
        return out[-12:]

    def _build_chat_payload(
        self,
        query: str,
        recency: str | None,
        domain_filter: str | list[str] | None,
        model: str,
        conversation_history: list[dict[str, str]] | None,
        use_structured_output: bool,
        system_context: list[str] | None = None,
    ) -> dict[str, Any]:
        effective_recency = (recency or self.default_recency).strip() or self.default_recency
        domains = self._normalize_domains(domain_filter)
        history_messages = self._sanitize_history_messages(conversation_history)
        extra_system_messages = [
            {"role": "system", "content": str(item).strip()}
            for item in system_context or []
            if str(item).strip()
        ][:4]

        messages: list[dict[str, str]] = [
            {
                "role": "system",
                "content": (
                    "You are an external finance LLM copilot for treasury and liquidity monitoring. "
                    "You are not a generic chatbot: use the dashboard context provided in later system messages as the primary frame for reasoning. "
                    "Answer in the monitored-institution context first. Tie analysis to funding, liquidity, credit spread, unsecured funding, FX, rates, market volatility, and sentiment implications. "
                    "When the user asks a hypothetical question, explain what happens to the other dashboard indicators, identify the key EWIs, and use provided backtesting relationships when available. "
                    "Separate measured relationships from judgment or inference. Do not use markdown tables. Use short headings and bullet lists instead."
                ),
            },
            {
                "role": "system",
                "content": (
                    "Conversation may contain follow-up questions. Maintain continuity with previous turns, "
                    "but correct prior statements when newer evidence conflicts."
                ),
            },
            {
                "role": "system",
                "content": (
                    "If oil, commodity, or sector-exposure shocks are discussed, explicitly consider whether the monitored institution's energy-linked corporate exposures, "
                    "Western Canada sensitivity, funding conditions, and CAD market dynamics amplify or offset the impact."
                ),
            },
            *extra_system_messages,
            *history_messages,
            {
                "role": "user",
                "content": (
                    f"{query}\n\n"
                    "Return: (1) direct monitored-institution answer, (2) impacted dashboard indicators / EWIs, "
                    "(3) key market drivers, (4) sentiment classification (bullish/neutral/bearish) with score [-1,1], "
                    "(5) confidence [0,1]."
                ),
            },
        ]

        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": 0.1,
            "max_tokens": 420,
            "search_mode": "web",
            "search_recency_filter": effective_recency,
            "search_language_filter": ["en"],
            "return_related_questions": False,
            "web_search_options": {
                "search_context_size": "medium",
                "user_location": {
                    "country": "US",
                },
            },
        }
        if domains:
            payload["search_domain_filter"] = domains

        if use_structured_output:
            payload["response_format"] = {
                "type": "json_schema",
                "json_schema": {
                    "name": "finance_chat_answer",
                    "schema": {
                        "type": "object",
                        "additionalProperties": False,
                        "required": ["answer"],
                        "properties": {
                            "answer": {"type": "string"},
                            "sentiment_label": {
                                "type": "string",
                                "enum": ["bullish", "neutral", "bearish"],
                            },
                            "sentiment_score": {
                                "type": "number",
                                "minimum": -1.0,
                                "maximum": 1.0,
                            },
                            "confidence": {
                                "type": "number",
                                "minimum": 0.0,
                                "maximum": 1.0,
                            },
                            "key_drivers": {
                                "type": "array",
                                "items": {"type": "string"},
                            },
                        },
                    },
                },
            }
        return payload

    async def _post(self, payload: dict[str, Any], timeout_seconds: float | None = None) -> dict[str, Any]:
        if not self.api_key:
            # Resolve key lazily as a safety net when process boot order/env propagation is delayed.
            self.api_key = self._api_key_from_env()
        if not self.api_key:
            raise RuntimeError("Missing PPLX_API_KEY/PERPLEXITY_API_KEY for perplexity_finance source.")

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        async with httpx.AsyncClient(timeout=timeout_seconds or self.timeout_seconds) as client:
            response = await client.post(self.api_url, headers=headers, json=payload)
            response.raise_for_status()
            return response.json()

    @staticmethod
    def _response_has_message_content(response: dict[str, Any]) -> bool:
        choices = response.get("choices", [])
        if not isinstance(choices, list) or not choices:
            return False
        first = choices[0] if isinstance(choices[0], dict) else {}
        message = first.get("message", {}) if isinstance(first, dict) else {}
        content = str(message.get("content", "")).strip()
        return bool(content)

    async def _request_sentiment(self, signal: dict[str, Any]) -> dict[str, Any]:
        structured_payload = self._build_request_payload(signal, use_structured_output=True)
        try:
            return await self._post(structured_payload)
        except httpx.HTTPStatusError as exc:
            # Some tiers/accounts may reject response_format. Retry without it.
            if exc.response.status_code not in {400, 422}:
                raise
        plain_payload = self._build_request_payload(signal, use_structured_output=False)
        return await self._post(plain_payload)

    async def _request_chat(
        self,
        query: str,
        recency: str | None = None,
        domain_filter: str | list[str] | None = None,
        conversation_history: list[dict[str, str]] | None = None,
        system_context: list[str] | None = None,
    ) -> tuple[dict[str, Any], str]:
        last_exception: Exception | None = None

        for model_name in self._chat_model_candidates():
            output_modes = [False, True] if self.chat_use_structured_output else [False]
            for use_structured_output in output_modes:
                payload = self._build_chat_payload(
                    query=query,
                    recency=recency,
                    domain_filter=domain_filter,
                    model=model_name,
                    conversation_history=conversation_history,
                    use_structured_output=use_structured_output,
                    system_context=system_context,
                )
                try:
                    response = await self._post(payload, timeout_seconds=self.chat_timeout_seconds)
                    if self._response_has_message_content(response):
                        return response, model_name
                    last_exception = RuntimeError(f"Perplexity model {model_name} returned empty content.")
                    break
                except httpx.HTTPStatusError as exc:
                    if self._is_model_unsupported(exc):
                        last_exception = exc
                        break
                    if use_structured_output and exc.response.status_code in {400, 422}:
                        last_exception = exc
                        continue
                    last_exception = exc
                    break
                except Exception as exc:
                    last_exception = exc
                    break

        if last_exception is not None:
            raise last_exception
        raise RuntimeError("Perplexity chat request failed without a response.")

    async def ask(
        self,
        query: str,
        recency: str | None = None,
        domain_filter: str | list[str] | None = None,
        conversation_history: list[dict[str, str]] | None = None,
        system_context: list[str] | None = None,
    ) -> dict[str, Any]:
        if not query or not query.strip():
            raise ValueError("Query is required.")

        response, model_used = await self._request_chat(
            query=query.strip(),
            recency=recency,
            domain_filter=domain_filter,
            conversation_history=conversation_history,
            system_context=system_context,
        )
        choices = response.get("choices", [])
        if not isinstance(choices, list) or not choices:
            raise ValueError("Perplexity response missing choices.")

        first = choices[0] if isinstance(choices[0], dict) else {}
        message = first.get("message", {}) if isinstance(first, dict) else {}
        content = str(message.get("content", "")).strip()
        if not content:
            raise ValueError("Perplexity response missing message content.")

        payload = self._extract_json_blob(content) or {}
        answer = str(payload.get("answer") or content).strip()
        answer, nested_payload = self._normalize_answer_text(answer)

        score_raw = payload.get("sentiment_score")
        if _is_finite_number(score_raw):
            sentiment_score = max(-1.0, min(1.0, float(score_raw)))
        else:
            label_for_score = str(payload.get("sentiment_label", "")).strip().lower()
            if label_for_score in _LABEL_TO_SCORE:
                sentiment_score = _LABEL_TO_SCORE[label_for_score]
            else:
                sentiment_score = self._score_from_text_fallback(content)

        sentiment_label = str(payload.get("sentiment_label", "")).strip().lower()
        if sentiment_label not in {"bullish", "neutral", "bearish"}:
            sentiment_label = (
                "bullish" if sentiment_score > 0.15 else "bearish" if sentiment_score < -0.15 else "neutral"
            )

        confidence_raw = payload.get("confidence")
        confidence = float(confidence_raw) if _is_finite_number(confidence_raw) else None
        if confidence is not None:
            confidence = max(0.0, min(1.0, confidence))

        key_drivers_raw = payload.get("key_drivers", [])
        if (not isinstance(key_drivers_raw, list) or not key_drivers_raw) and nested_payload is not None:
            key_drivers_raw = nested_payload.get("key_drivers", [])
        key_drivers = (
            [str(item).strip() for item in key_drivers_raw if str(item).strip()]
            if isinstance(key_drivers_raw, list)
            else []
        )

        citations_raw = response.get("citations", [])
        if (not isinstance(citations_raw, list) or not citations_raw) and nested_payload is not None:
            citations_raw = nested_payload.get("citations", [])
        citations = [str(url).strip() for url in citations_raw if str(url).strip()] if isinstance(citations_raw, list) else []

        return {
            "answer": answer,
            "sentiment_label": sentiment_label,
            "sentiment_score": sentiment_score,
            "confidence": confidence,
            "key_drivers": key_drivers,
            "citations": citations[:10],
            "model": model_used,
            "recency": (recency or self.default_recency).strip() or self.default_recency,
        }

    async def fetch(self, signal: dict[str, Any]) -> float:
        cache_key = self._cache_key(signal)
        now_ts = time.time()
        cached = self._cache.get(cache_key)
        if cached and (now_ts - cached[1]) < self.cache_ttl_seconds:
            return cached[0]

        response = await self._request_sentiment(signal)
        choices = response.get("choices", [])
        if not isinstance(choices, list) or not choices:
            raise ValueError("Perplexity response missing choices.")
        first = choices[0] if isinstance(choices[0], dict) else {}
        message = first.get("message", {}) if isinstance(first, dict) else {}
        content = str(message.get("content", "")).strip()
        if not content:
            raise ValueError("Perplexity response missing message content.")

        payload = self._extract_json_blob(content)
        score = self._score_from_payload(payload or {})
        if score is None:
            score = self._score_from_text_fallback(content)

        self._cache[cache_key] = (score, now_ts)
        return score
