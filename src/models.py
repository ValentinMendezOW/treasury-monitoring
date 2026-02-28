from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field


class SignalSnapshot(BaseModel):
    signal_id: str
    name: str
    timestamp_utc: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    value: float
    previous_value: float | None = None
    change: float = 0.0
    pct_change: float = 0.0
    level: str
    action: str
    source: str
    metrics: dict[str, float] = Field(default_factory=dict)


class CycleResult(BaseModel):
    timestamp_utc: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    snapshots: list[SignalSnapshot]
    escalation_level: str
    escalation_actions: list[str]
    routed_notifications: list[dict[str, Any]]


class InterpretationResult(BaseModel):
    situation_assessment: str
    historical_parallels: list[dict[str, str]]
    contagion_risk_map: list[dict[str, str]]
    suggested_defensive_actions: list[str]
    recommended_monitoring_additions: list[str]
    draft_escalation_email: str
    uncertainty: str
    citations: list[str]
