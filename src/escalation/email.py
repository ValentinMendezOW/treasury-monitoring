from __future__ import annotations

from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Any

from src.models import SignalSnapshot


class EmailNotifier:
    def build_email(
        self,
        recipients: list[str],
        escalation_level: str,
        snapshots: list[SignalSnapshot],
        interpretation_summary: str | None = None,
    ) -> EmailMessage:
        msg = EmailMessage()
        msg["To"] = ", ".join(recipients)
        msg["From"] = "treasury-sentinel@cibc.com"
        msg["Subject"] = f"[CIBC Treasury Sentinel] {escalation_level}"

        hot = [s for s in snapshots if s.level in {"yellow", "orange", "red", "black"}]
        lines = [
            f"Timestamp (UTC): {datetime.now(timezone.utc).isoformat()}",
            f"Escalation Level: {escalation_level}",
            "",
            "Signals in non-green state:",
        ]
        for s in hot:
            lines.append(
                f"- {s.signal_id}: level={s.level}, value={s.value:.4f}, change={s.change:.4f}, action={s.action}"
            )

        if interpretation_summary:
            lines.extend(["", "Interpretation Summary:", interpretation_summary])

        msg.set_content("\n".join(lines))
        return msg

    async def send(self, message: EmailMessage) -> dict[str, Any]:
        # For PoC this function returns the payload and does not send real email.
        return {
            "channel": "email",
            "to": message.get("To", ""),
            "subject": message.get("Subject", ""),
            "status": "simulated",
        }
