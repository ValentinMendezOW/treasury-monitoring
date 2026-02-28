from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def load_yaml(path: str | Path) -> dict[str, Any]:
    with Path(path).open("r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def json_dumps(data: Any) -> str:
    return json.dumps(data, ensure_ascii=True, sort_keys=True)


def stable_noise(key: str, scale: float = 1.0, offset: float = 0.0) -> float:
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()
    as_int = int(digest[:8], 16)
    normalized = (as_int / 0xFFFFFFFF) * 2.0 - 1.0
    return offset + (normalized * scale)
