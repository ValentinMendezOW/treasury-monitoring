from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from src.models import SignalSnapshot


class TimeSeriesStore:
    def __init__(self, data_path: str | Path) -> None:
        self.data_path = Path(data_path)
        self.data_path.parent.mkdir(parents=True, exist_ok=True)
        if not self.data_path.exists():
            self.data_path.touch()

    def append(self, snapshot: SignalSnapshot) -> None:
        with self.data_path.open("a", encoding="utf-8") as f:
            f.write(snapshot.model_dump_json())
            f.write("\n")

    def latest(self, signal_id: str) -> SignalSnapshot | None:
        if not self.data_path.exists():
            return None
        latest_payload: dict[str, Any] | None = None
        with self.data_path.open("r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                payload = json.loads(line)
                if payload.get("signal_id") == signal_id:
                    latest_payload = payload
        if latest_payload is None:
            return None
        return SignalSnapshot.model_validate(latest_payload)

    def latest_all(self) -> dict[str, SignalSnapshot]:
        latest_by_id: dict[str, SignalSnapshot] = {}
        if not self.data_path.exists():
            return latest_by_id
        with self.data_path.open("r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                payload = json.loads(line)
                snapshot = SignalSnapshot.model_validate(payload)
                latest_by_id[snapshot.signal_id] = snapshot
        return latest_by_id

    def recent(self, limit: int = 200) -> list[SignalSnapshot]:
        if limit <= 0 or not self.data_path.exists():
            return []
        rows: list[SignalSnapshot] = []
        with self.data_path.open("r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                payload = json.loads(line)
                rows.append(SignalSnapshot.model_validate(payload))
        return rows[-limit:]

    def recent_for_signal(self, signal_id: str, limit: int = 200) -> list[SignalSnapshot]:
        if limit <= 0 or not self.data_path.exists():
            return []
        rows: list[SignalSnapshot] = []
        with self.data_path.open("r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                payload = json.loads(line)
                if payload.get("signal_id") != signal_id:
                    continue
                rows.append(SignalSnapshot.model_validate(payload))
        return rows[-limit:]
