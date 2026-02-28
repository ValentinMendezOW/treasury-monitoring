from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path

from src.app_service import TreasurySentinelService
from src.historical.replay import HistoricalReplayBuilder


async def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch free historical market data dump for replay demos.")
    parser.add_argument("--days", type=int, default=260, help="Number of trailing days to request.")
    parser.add_argument(
        "--output",
        type=str,
        default="data/historical_market_dump.json",
        help="Output path for JSON dump.",
    )
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[1]
    service = TreasurySentinelService(root=root)
    builder = HistoricalReplayBuilder(
        root=root,
        signals=service.signals,
        evaluator=service.evaluator,
        escalation_engine=service.escalation_engine,
    )
    dump = await builder.fetch_market_dump(days=max(30, args.days))

    output_path = Path(args.output)
    if not output_path.is_absolute():
        output_path = root / output_path
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as f:
        json.dump(dump, f, ensure_ascii=True, indent=2)

    coverage = dump.get("metadata", {}).get("coverage", {})
    print(f"Historical dump saved: {output_path}")
    print(f"Coverage: {coverage}")


if __name__ == "__main__":
    asyncio.run(main())
