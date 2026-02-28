from __future__ import annotations

from pathlib import Path
from typing import Any

from src.utils import load_yaml


class ConfigLoader:
    def __init__(self, root: str | Path) -> None:
        self.root = Path(root)

    def signals(self) -> list[dict[str, Any]]:
        return load_yaml(self.root / "config" / "signals.yaml").get("signals", [])

    def thresholds(self) -> dict[str, Any]:
        return load_yaml(self.root / "config" / "thresholds.yaml")

    def escalation(self) -> dict[str, Any]:
        return load_yaml(self.root / "config" / "escalation.yaml").get("escalation_matrix", {})

    def identity(self) -> dict[str, Any]:
        return load_yaml(self.root / "config" / "cibc_identity.yaml").get("cibc_identity", {})
