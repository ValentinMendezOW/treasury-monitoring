from __future__ import annotations

import asyncio

from src.ingestion.yfinance_fallback import YahooFinanceFallback


async def main() -> None:
    fallback = YahooFinanceFallback()
    tickers = ["CM CN Equity", "RY CN Equity", "TD CN Equity", "BNS CN Equity", "BMO CN Equity", "NA CN Equity"]

    print("Live market snapshot (Yahoo fallback):")
    for ticker in tickers:
        latest = await fallback.latest_price(ticker)
        day_chg = await fallback.pct_change(ticker, periods=1)
        print(f"{ticker:15s} price={latest:8.3f}  day_change={day_chg:7.3f}%")


if __name__ == "__main__":
    asyncio.run(main())
