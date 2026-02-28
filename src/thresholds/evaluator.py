from __future__ import annotations

import math
from typing import Any


class ThresholdEvaluator:
    def __init__(self, level_order: list[str] | None = None, epsilon: float = 1e-9) -> None:
        self.level_order = level_order or ["black", "red", "orange", "yellow", "green"]
        self.epsilon = epsilon

    def _predicate(self, metric_value: float, op: str, target: float) -> bool:
        if not (math.isfinite(metric_value) and math.isfinite(target)):
            return False
        if op == "gt":
            return metric_value > (target + self.epsilon)
        if op == "gte":
            return metric_value >= (target - self.epsilon)
        if op == "lt":
            return metric_value < (target - self.epsilon)
        if op == "lte":
            return metric_value <= (target + self.epsilon)
        return False

    def _matches(self, metrics: dict[str, float], rule: dict[str, Any]) -> bool:
        for key, value in rule.items():
            if key == "action":
                continue
            if "_" not in key:
                return False
            metric_name, op = key.rsplit("_", 1)
            if metric_name not in metrics:
                return False
            try:
                metric_val = float(metrics[metric_name])
                target = float(value)
            except (TypeError, ValueError):
                return False
            if not self._predicate(metric_val, op, target):
                return False
        return True

    def evaluate(self, metrics: dict[str, float], thresholds: dict[str, Any]) -> tuple[str, str]:
        if not thresholds:
            return "green", "none"

        for level in self.level_order:
            rule = thresholds.get(level)
            if not isinstance(rule, dict):
                continue
            if self._matches(metrics, rule):
                return level, str(rule.get("action", "none"))

        if "green" in thresholds:
            green_action = thresholds["green"].get("action", "none")
            return "green", str(green_action)
        return "green", "none"
