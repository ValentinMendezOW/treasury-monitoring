from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from src.api.dependencies import get_service
from src.app_service import TreasurySentinelService
from src.source_labels import display_source_name


router = APIRouter(prefix="/config", tags=["config"])


class UpdateSignalThresholdsRequest(BaseModel):
    thresholds: dict[str, dict[str, Any]] = Field(default_factory=dict)


@router.get("/signals")
def get_signal_config(service: TreasurySentinelService = Depends(get_service)) -> list[dict[str, object]]:
    output: list[dict[str, object]] = []
    for signal in service.signals:
        row = dict(signal)
        row["source"] = display_source_name(str(signal.get("source", "")), signal)
        if signal.get("fallback_source"):
            row["fallback_source"] = display_source_name(str(signal.get("fallback_source", "")), signal)
        output.append(row)
    return output


@router.get("/identity")
def get_identity_config(service: TreasurySentinelService = Depends(get_service)) -> dict[str, object]:
    return service.config.identity()


@router.get("/presentation")
def get_presentation_config(service: TreasurySentinelService = Depends(get_service)) -> dict[str, object]:
    return service.config.presentation()


@router.post("/signals/{signal_id}/thresholds")
def update_signal_thresholds(
    signal_id: str,
    request: UpdateSignalThresholdsRequest,
    service: TreasurySentinelService = Depends(get_service),
) -> dict[str, object]:
    try:
        return service.update_signal_thresholds(signal_id=signal_id, thresholds=request.thresholds)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.delete("/signals/{signal_id}/thresholds")
def reset_signal_thresholds(
    signal_id: str,
    service: TreasurySentinelService = Depends(get_service),
) -> dict[str, object]:
    try:
        return service.reset_signal_thresholds(signal_id=signal_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
