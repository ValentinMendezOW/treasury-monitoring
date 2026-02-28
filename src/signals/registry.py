from __future__ import annotations

from pathlib import Path
from typing import Any

from src.utils import load_yaml


class SignalRegistry:
    def __init__(self, config_path: str | Path) -> None:
        self.config_path = Path(config_path)
        self._signals: list[dict[str, Any]] = []

    def load(self) -> list[dict[str, Any]]:
        payload = load_yaml(self.config_path)
        self._signals = payload.get("signals", [])
        return self._signals

    @property
    def signals(self) -> list[dict[str, Any]]:
        return self._signals

    def get_by_id(self, signal_id: str) -> dict[str, Any] | None:
        for signal in self._signals:
            if signal.get("id") == signal_id:
                return signal
        return None
