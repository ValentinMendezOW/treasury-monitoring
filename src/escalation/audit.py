from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class AuditLogger:
    def __init__(self, log_path: str | Path) -> None:
        self.log_path = Path(log_path)
        self.log_path.parent.mkdir(parents=True, exist_ok=True)
        if not self.log_path.exists():
            self.log_path.touch()

    def log(self, event_type: str, payload: dict[str, Any]) -> None:
        row = {
            "event_type": event_type,
            "timestamp_utc": datetime.now(timezone.utc).isoformat(),
            "payload": payload,
        }
        with self.log_path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(row, ensure_ascii=True))
            f.write("\n")

    def recent(self, limit: int = 200, event_type: str | None = None) -> list[dict[str, Any]]:
        if limit <= 0 or not self.log_path.exists():
            return []

        rows: list[dict[str, Any]] = []
        with self.log_path.open("r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                payload = json.loads(line)
                if event_type and payload.get("event_type") != event_type:
                    continue
                rows.append(payload)
        return rows[-limit:]
