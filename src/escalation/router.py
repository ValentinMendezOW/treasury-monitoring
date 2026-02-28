from __future__ import annotations

from typing import Any

from src.escalation.audit import AuditLogger
from src.escalation.email import EmailNotifier
from src.escalation.teams import TeamsNotifier
from src.models import SignalSnapshot


class EscalationRouter:
    def __init__(self, audit_logger: AuditLogger) -> None:
        self.audit = audit_logger
        self.email = EmailNotifier()
        self.teams = TeamsNotifier()
        self.recipients = {
            "level_0_BAU": ["liquidity.desk@cibc.com"],
            "level_1_ELEVATED": ["liquidity.desk@cibc.com"],
            "level_2_HEIGHTENED": [
                "liquidity.desk@cibc.com",
                "senior.treasury@cibc.com",
                "cfo.office@cibc.com",
            ],
            "level_3_CRISIS": [
                "liquidity.desk@cibc.com",
                "senior.treasury@cibc.com",
                "cfo.office@cibc.com",
                "management.committee@cibc.com",
            ],
        }

    async def route(
        self,
        escalation_level: str,
        actions: list[str],
        snapshots: list[SignalSnapshot],
        interpretation_summary: str | None = None,
    ) -> list[dict[str, Any]]:
        recipients = self.recipients.get(escalation_level, ["liquidity.desk@cibc.com"])
        message = self.email.build_email(
            recipients=recipients,
            escalation_level=escalation_level,
            snapshots=snapshots,
            interpretation_summary=interpretation_summary,
        )
        notifications = [await self.email.send(message)]

        if escalation_level in {"level_2_HEIGHTENED", "level_3_CRISIS"}:
            teams_summary = "\n".join(
                [f"{s.signal_id} -> {s.level} ({s.value:.4f})" for s in snapshots if s.level != "green"]
            )
            notifications.append(await self.teams.send(escalation_level, teams_summary or "No active signals."))

        self.audit.log(
            "escalation_routed",
            {
                "level": escalation_level,
                "actions": actions,
                "notifications": notifications,
            },
        )
        return notifications
