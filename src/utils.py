from __future__ import annotations

import hashlib
import json
import math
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


def live_wave_noise(
    key: str,
    scale: float = 1.0,
    short_period_seconds: int = 900,
    long_period_seconds: int = 5400,
    now_ts: float | None = None,
) -> float:
    """Smooth deterministic motion for PoC live signals."""
    now = now_ts if now_ts is not None else datetime.now(timezone.utc).timestamp()

    d1 = hashlib.sha256(f"{key}:phase1".encode("utf-8")).hexdigest()
    d2 = hashlib.sha256(f"{key}:phase2".encode("utf-8")).hexdigest()
    d3 = hashlib.sha256(f"{key}:amp".encode("utf-8")).hexdigest()

    phase1 = (int(d1[:8], 16) / 0xFFFFFFFF) * (2.0 * math.pi)
    phase2 = (int(d2[:8], 16) / 0xFFFFFFFF) * (2.0 * math.pi)
    amp = 0.55 + ((int(d3[:8], 16) / 0xFFFFFFFF) * 0.45)

    wave_short = math.sin((2.0 * math.pi * now / max(short_period_seconds, 1)) + phase1)
    wave_long = math.sin((2.0 * math.pi * now / max(long_period_seconds, 1)) + phase2)
    blended = (0.75 * wave_short) + (0.25 * wave_long)

    return scale * amp * blended
