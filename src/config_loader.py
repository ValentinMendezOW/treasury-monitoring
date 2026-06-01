from __future__ import annotations

import os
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

    def presentation(self) -> dict[str, Any]:
        path = self.root / "config" / "presentation.yaml"
        raw = load_yaml(path).get("presentation", {}) if path.exists() else {}
        profile = str(
            os.getenv("PRESENTATION_PROFILE")
            or os.getenv("BRANDING_PROFILE")
            or raw.get("profile")
            or "cibc"
        ).strip().lower()
        show_institution_branding = profile not in {"generic", "neutral", "client_safe", "client-safe"}
        return {
            "profile": profile,
            "show_institution_branding": show_institution_branding,
            "institution_name": str(raw.get("institution_name", "CIBC")),
            "generic_institution_name": str(raw.get("generic_institution_name", "Monitored Institution")),
            "generic_institution_reference": str(raw.get("generic_institution_reference", "the monitored institution")),
            "controlled_by": "PRESENTATION_PROFILE",
            "signal_aliases": raw.get("signal_aliases", {}),
            "text_replacements": raw.get("text_replacements", {}),
        }
