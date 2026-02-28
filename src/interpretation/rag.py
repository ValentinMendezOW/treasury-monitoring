from __future__ import annotations

import re
from collections import Counter

from src.interpretation.historical_crises import CrisisDocument


WORD_RE = re.compile(r"[A-Za-z]{3,}")


def _tokens(text: str) -> list[str]:
    return [m.group(0).lower() for m in WORD_RE.finditer(text)]


class SimpleRAG:
    def __init__(self, docs: list[CrisisDocument]) -> None:
        self.docs = docs

    def retrieve(self, query: str, top_k: int = 3) -> list[CrisisDocument]:
        q_counts = Counter(_tokens(query))
        if not q_counts:
            return self.docs[:top_k]

        scored: list[tuple[float, CrisisDocument]] = []
        for doc in self.docs:
            d_counts = Counter(_tokens(doc.content + " " + doc.title))
            overlap = sum(min(q_counts[k], d_counts[k]) for k in q_counts)
            norm = max(1, sum(q_counts.values()))
            score = overlap / norm
            scored.append((score, doc))

        scored.sort(key=lambda x: x[0], reverse=True)
        return [doc for score, doc in scored[:top_k] if score > 0] or [d for _, d in scored[:top_k]]
