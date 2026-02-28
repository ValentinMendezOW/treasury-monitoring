from __future__ import annotations

import os
from typing import Any

import httpx


class TeamsNotifier:
    async def send(self, title: str, summary: str) -> dict[str, Any]:
        webhook = os.getenv("TEAMS_WEBHOOK_URL", "")
        if not webhook or "<" in webhook:
            return {
                "channel": "teams",
                "status": "skipped",
                "reason": "TEAMS_WEBHOOK_URL not configured",
            }

        payload = {
            "@type": "MessageCard",
            "@context": "https://schema.org/extensions",
            "summary": title,
            "themeColor": "D35400",
            "title": title,
            "text": summary,
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(webhook, json=payload)
        return {
            "channel": "teams",
            "status": "sent" if resp.status_code < 300 else "failed",
            "status_code": resp.status_code,
        }
