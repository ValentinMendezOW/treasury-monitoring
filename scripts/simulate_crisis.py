from __future__ import annotations

import asyncio
from pathlib import Path

from src.app_service import TreasurySentinelService


async def main() -> None:
    root = Path(__file__).resolve().parents[1]
    service = TreasurySentinelService(root=root)

    overrides = {
        "CIBC_CDS_5Y": 380.0,
        "EQUITY_VOL_VIX": 58.0,
        "USDCAD_FX": 1.46,
        "FACTIVA_SENTIMENT_CIBC": -0.75,
        "SOFR_RATE": 6.1,
    }

    result = await service.run_cycle(overrides=overrides, route_notifications=False)
    print(f"Escalation Level: {result.escalation_level}")
    print("Non-green signals:")
    for snapshot in result.snapshots:
        if snapshot.level != "green":
            print(
                f"- {snapshot.signal_id}: {snapshot.level} | value={snapshot.value:.4f} | action={snapshot.action}"
            )

    interpretation = service.interpret()
    print("\nInterpretation Summary:")
    print(interpretation.situation_assessment)
    print("\nDraft Escalation Email:")
    print(interpretation.draft_escalation_email)


if __name__ == "__main__":
    asyncio.run(main())
