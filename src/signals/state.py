from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone


@dataclass
class StateTransition:
    signal_id: str
    previous_level: str
    new_level: str
    timestamp_utc: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


class SignalStateMachine:
    def __init__(self) -> None:
        self._levels: dict[str, str] = {}
        self.transitions: list[StateTransition] = []

    def update(self, signal_id: str, new_level: str) -> StateTransition | None:
        previous = self._levels.get(signal_id)
        self._levels[signal_id] = new_level
        if previous is None or previous == new_level:
            return None
        transition = StateTransition(
            signal_id=signal_id,
            previous_level=previous,
            new_level=new_level,
        )
        self.transitions.append(transition)
        return transition

    def get_level(self, signal_id: str) -> str | None:
        return self._levels.get(signal_id)
