from __future__ import annotations

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from src.api.dependencies import get_service
from src.app_service import TreasurySentinelService


router = APIRouter(prefix="", tags=["dashboard"])


class RunCycleRequest(BaseModel):
    route_notifications: bool | None = None
    overrides: dict[str, float] = Field(default_factory=dict)
    scenario_id: str | None = None


@router.get("/signals")
def get_signals(service: TreasurySentinelService = Depends(get_service)) -> list[dict[str, object]]:
    return [item.model_dump(mode="json") for item in service.latest_signals()]


@router.get("/escalation-status")
def get_escalation_status(service: TreasurySentinelService = Depends(get_service)) -> dict[str, object]:
    return service.escalation_status()


@router.post("/run-cycle")
async def run_cycle(
    route_notifications: bool = Query(default=True),
    request: RunCycleRequest | None = Body(default=None),
    service: TreasurySentinelService = Depends(get_service),
) -> dict[str, object]:
    final_route_notifications = (
        request.route_notifications
        if request is not None and request.route_notifications is not None
        else route_notifications
    )

    if request is not None and request.scenario_id:
        try:
            cycle = await service.run_scenario(
                scenario_id=request.scenario_id,
                route_notifications=final_route_notifications,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    else:
        overrides = request.overrides if request is not None and request.overrides else None
        context = {"mode": "manual_overrides"} if overrides else {"mode": "live_poll"}
        cycle = await service.run_cycle(
            overrides=overrides,
            route_notifications=final_route_notifications,
            cycle_context=context,
        )

    return cycle.model_dump(mode="json")


@router.get("/dashboard-state")
def get_dashboard_state(service: TreasurySentinelService = Depends(get_service)) -> dict[str, object]:
    return service.dashboard_state()


@router.get("/history/signals")
def get_signal_history(
    limit: int = Query(default=240, ge=1, le=3000),
    service: TreasurySentinelService = Depends(get_service),
) -> list[dict[str, object]]:
    return service.recent_signal_history(limit=limit)


@router.get("/history/signals/{signal_id}")
def get_signal_history_for_id(
    signal_id: str,
    limit: int = Query(default=240, ge=1, le=3000),
    service: TreasurySentinelService = Depends(get_service),
) -> list[dict[str, object]]:
    return service.signal_history(signal_id=signal_id, limit=limit)


@router.get("/audit-feed")
def get_audit_feed(
    limit: int = Query(default=120, ge=1, le=1000),
    event_type: str | None = Query(default=None),
    service: TreasurySentinelService = Depends(get_service),
) -> list[dict[str, object]]:
    return service.audit_feed(limit=limit, event_type=event_type)


@router.get("/scenario-templates")
def get_scenario_templates(service: TreasurySentinelService = Depends(get_service)) -> list[dict[str, object]]:
    return service.scenario_templates()
