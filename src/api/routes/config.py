from __future__ import annotations

from fastapi import APIRouter, Depends

from src.api.dependencies import get_service
from src.app_service import TreasurySentinelService


router = APIRouter(prefix="/config", tags=["config"])


@router.get("/signals")
def get_signal_config(service: TreasurySentinelService = Depends(get_service)) -> list[dict[str, object]]:
    return service.signals


@router.get("/identity")
def get_identity_config(service: TreasurySentinelService = Depends(get_service)) -> dict[str, object]:
    return service.config.identity()
