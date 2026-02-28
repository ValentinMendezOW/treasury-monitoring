from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from src.app_service import TreasurySentinelService


@lru_cache(maxsize=1)
def get_service() -> TreasurySentinelService:
    return TreasurySentinelService(root=Path.cwd())
