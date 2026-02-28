from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from src.app_service import TreasurySentinelService


def _is_valid_root(candidate: Path) -> bool:
    return (
        (candidate / "config" / "signals.yaml").exists()
        and (candidate / "config" / "thresholds.yaml").exists()
        and (candidate / "config" / "escalation.yaml").exists()
    )


def _resolve_root() -> Path:
    env_root = os.getenv("TREASURY_SENTINEL_ROOT", "").strip()
    if env_root:
        path = Path(env_root).expanduser().resolve()
        if _is_valid_root(path):
            return path

    candidates = [
        Path.cwd().resolve(),
        Path(__file__).resolve().parents[2],
    ]
    for candidate in candidates:
        if _is_valid_root(candidate):
            return candidate

    return Path.cwd().resolve()


@lru_cache(maxsize=1)
def get_service() -> TreasurySentinelService:
    return TreasurySentinelService(root=_resolve_root())
