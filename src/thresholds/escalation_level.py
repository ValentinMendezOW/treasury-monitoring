from __future__ import annotations

from typing import Any

from src.models import SignalSnapshot
from src.thresholds.multi_signal import summarize_levels


class EscalationEngine:
    def __init__(self, escalation_matrix: dict[str, Any]) -> None:
        self.matrix = escalation_matrix

    def compute(self, snapshots: list[SignalSnapshot]) -> tuple[str, list[str], dict[str, int]]:
        counts = summarize_levels(snapshots)

        if counts["black"] >= 1 or counts["red"] >= 2:
            level_key = "level_3_CRISIS"
        elif counts["red"] >= 1 or counts["orange"] >= 2:
            level_key = "level_2_HEIGHTENED"
        elif counts["orange"] >= 1 or counts["yellow"] >= 2:
            level_key = "level_1_ELEVATED"
        else:
            level_key = "level_0_BAU"

        actions = self.matrix.get(level_key, {}).get("actions", [])
        return level_key, list(actions), counts
