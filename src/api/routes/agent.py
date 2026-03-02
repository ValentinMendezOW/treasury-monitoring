from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from src.api.dependencies import get_service
from src.app_service import TreasurySentinelService


router = APIRouter(prefix="", tags=["agent"])


class InterpretRequest(BaseModel):
    signal_id: str | None = None


@router.post("/interpret")
async def interpret(req: InterpretRequest, service: TreasurySentinelService = Depends(get_service)) -> dict[str, object]:
    try:
        result = await service.interpret(signal_id=req.signal_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return result.model_dump(mode="json")
