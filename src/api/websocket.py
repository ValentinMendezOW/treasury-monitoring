from __future__ import annotations

import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from src.api.dependencies import get_service


router = APIRouter(tags=["websocket"])


@router.websocket("/ws/signals")
async def signals_ws(websocket: WebSocket) -> None:
    await websocket.accept()
    service = get_service()
    try:
        while True:
            payload = {
                "signals": [s.model_dump(mode="json") for s in service.latest_signals()],
                "escalation": service.escalation_status(),
            }
            await websocket.send_json(payload)
            await asyncio.sleep(3)
    except WebSocketDisconnect:
        return
