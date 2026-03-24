from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from src.api.dependencies import get_service
from src.app_service import TreasurySentinelService


router = APIRouter(prefix="", tags=["dashboard"])


class RunCycleRequest(BaseModel):
    route_notifications: bool | None = None
    overrides: dict[str, float] = Field(default_factory=dict)
    scenario_id: str | None = None


class BuildHistoricalReplayRequest(BaseModel):
    days: int = Field(default=260, ge=30, le=1500)
    refresh_market_data: bool = False
    prefer_synthetic: bool = True
    synthetic_preset: str = Field(default="stable_drift", min_length=1, max_length=80)
    dump_path: str | None = None


class LoadDemoReplayRequest(BaseModel):
    preset_id: str = Field(min_length=1, max_length=80)
    days: int = Field(default=260, ge=30, le=1500)


class PerplexityFinanceHistoryTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class PerplexityFinanceQueryRequest(BaseModel):
    query: str = Field(min_length=8, max_length=1200)
    recency: str | None = Field(default="day")
    history: list[PerplexityFinanceHistoryTurn] = Field(default_factory=list, max_length=20)
    selected_signal_id: str | None = Field(default=None, max_length=120)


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


@router.post("/historical-replay/build")
async def build_historical_replay(
    request: BuildHistoricalReplayRequest,
    service: TreasurySentinelService = Depends(get_service),
) -> dict[str, object]:
    try:
        return await service.build_historical_replay(
            days=request.days,
            refresh_market_data=request.refresh_market_data,
            prefer_synthetic=request.prefer_synthetic,
            synthetic_preset=request.synthetic_preset,
            dump_path=request.dump_path,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/historical-replay/demo-presets")
def get_historical_replay_demo_presets(
    service: TreasurySentinelService = Depends(get_service),
) -> list[dict[str, object]]:
    return service.historical_replay_demo_presets()


@router.post("/historical-replay/load-demo")
async def load_historical_replay_demo(
    request: LoadDemoReplayRequest,
    service: TreasurySentinelService = Depends(get_service),
) -> dict[str, object]:
    try:
        return await service.load_demo_replay(
            preset_id=request.preset_id,
            days=request.days,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/historical-replay/meta")
def get_historical_replay_meta(service: TreasurySentinelService = Depends(get_service)) -> dict[str, object]:
    return service.historical_replay_metadata()


@router.get("/historical-replay/frames")
def get_historical_replay_frames(
    limit: int = Query(default=400, ge=1, le=2000),
    service: TreasurySentinelService = Depends(get_service),
) -> list[dict[str, object]]:
    return service.historical_replay_frames(limit=limit)


@router.get("/historical-replay/frame/{frame_index}")
def get_historical_replay_frame(
    frame_index: int,
    service: TreasurySentinelService = Depends(get_service),
) -> dict[str, object]:
    try:
        return service.historical_replay_frame(frame_index=frame_index)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/historical-replay/signal/{signal_id}")
def get_historical_replay_signal(
    signal_id: str,
    limit: int = Query(default=400, ge=1, le=2000),
    service: TreasurySentinelService = Depends(get_service),
) -> list[dict[str, object]]:
    return service.historical_replay_signal(signal_id=signal_id, limit=limit)


@router.post("/perplexity-finance/query")
async def query_perplexity_finance(
    request: PerplexityFinanceQueryRequest,
    service: TreasurySentinelService = Depends(get_service),
) -> dict[str, object]:
    try:
        return await service.query_perplexity_finance(
            query=request.query,
            recency=request.recency,
            history=[turn.model_dump(mode="json") for turn in request.history],
            selected_signal_id=request.selected_signal_id,
        )
    except (ValueError, RuntimeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
