from __future__ import annotations

import asyncio
import os
from pathlib import Path

from celery import Celery

from src.app_service import TreasurySentinelService


REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")

celery_app = Celery("treasury_sentinel", broker=REDIS_URL, backend=REDIS_URL)
celery_app.conf.beat_schedule = {
    "poll-signals": {
        "task": "src.ingestion.scheduler.poll_all_signals",
        "schedule": int(os.getenv("POLLING_INTERVAL_SECONDS", "900")),
    }
}


@celery_app.task(name="src.ingestion.scheduler.poll_all_signals")
def poll_all_signals() -> dict[str, str]:
    service = TreasurySentinelService(root=Path.cwd())
    result = asyncio.run(service.run_cycle())
    return {
        "timestamp_utc": result.timestamp_utc.isoformat(),
        "escalation_level": result.escalation_level,
    }
