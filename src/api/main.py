from __future__ import annotations

import os
from urllib.parse import urlparse

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.api.routes import agent, config, dashboard
from src.api.websocket import router as ws_router

app = FastAPI(title="CFP Market Monitoring and Escalation Orchestrator", version="0.1.0")


def _extract_host(origin_like: str) -> str:
    cleaned = origin_like.strip().rstrip("/")
    if not cleaned:
        return ""
    parsed = urlparse(cleaned if "://" in cleaned else f"https://{cleaned}")
    return parsed.netloc or parsed.path


def _build_cors_settings(raw_value: str) -> tuple[list[str], str | None, bool]:
    tokens = [item.strip() for item in raw_value.split(",") if item.strip()]
    if not tokens:
        tokens = ["*"]

    allow_all = False
    origins: set[str] = set()
    regex_parts: set[str] = set()

    for token in tokens:
        if token == "*":
            allow_all = True
            continue

        token = token.rstrip("/")
        host = _extract_host(token)
        if not host:
            continue

        # Accept both explicit scheme and host-only env values.
        if "://" in token:
            origins.add(token)
        origins.add(f"https://{host}")
        origins.add(f"http://{host}")

        # If Vercel host is configured, allow preview subdomains too.
        if host.endswith(".vercel.app"):
            regex_parts.add(r"https://.*\.vercel\.app")

    if allow_all:
        return ["*"], None, True

    if not origins:
        return ["*"], None, True

    allow_origin_regex = "|".join(sorted(regex_parts)) if regex_parts else None
    return sorted(origins), allow_origin_regex, False


cors_origins_raw = os.getenv("CORS_ALLOW_ORIGINS", "*")
cors_origins, cors_origin_regex, allow_all_origins = _build_cors_settings(cors_origins_raw)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if allow_all_origins else cors_origins,
    allow_origin_regex=None if allow_all_origins else cors_origin_regex,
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
