from __future__ import annotations

from collections import Counter

from src.models import SignalSnapshot


def summarize_levels(snapshots: list[SignalSnapshot]) -> dict[str, int]:
    counter = Counter(s.level for s in snapshots)
    return {
        "green": counter.get("green", 0),
        "yellow": counter.get("yellow", 0),
        "orange": counter.get("orange", 0),
        "red": counter.get("red", 0),
        "black": counter.get("black", 0),
    }
