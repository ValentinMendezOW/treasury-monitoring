from __future__ import annotations

import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.api.routes import agent, config, dashboard
from src.api.websocket import router as ws_router

app = FastAPI(title="CIBC Treasury Sentinel", version="0.1.0")

cors_origins_raw = os.getenv("CORS_ALLOW_ORIGINS", "*")
cors_origins = [item.strip() for item in cors_origins_raw.split(",") if item.strip()]
allow_all_origins = cors_origins == ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if allow_all_origins else cors_origins,
    allow_credentials=False if allow_all_origins else True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(dashboard.router)
app.include_router(config.router)
app.include_router(agent.router)
app.include_router(ws_router)
