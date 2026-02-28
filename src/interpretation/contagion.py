from __future__ import annotations


def map_contagion_channels(signal_name: str, signal_id: str) -> list[dict[str, str]]:
    text = f"{signal_name} {signal_id}".lower()
    channels: list[dict[str, str]] = []

    if "cds" in text or "spread" in text:
        channels.append(
            {
                "exposure": "Wholesale funding desk",
                "rationale": "Wider credit spreads can increase term funding costs and tighten market depth.",
            }
        )
    if "fx" in text or "cad" in text:
        channels.append(
            {
                "exposure": "Treasury FX and cross-currency funding",
                "rationale": "CAD volatility can raise hedge carry costs and impact liquidity transfer pricing.",
            }
        )
    if "sentiment" in text:
        channels.append(
            {
                "exposure": "Investor relations and wholesale counterparties",
                "rationale": "Negative news tone can reduce risk appetite and shorten liability tenors.",
            }
        )
    if "sofr" in text or "sonia" in text or "overnight" in text:
        channels.append(
            {
                "exposure": "Cash management and collateral pools",
                "rationale": "Benchmark rate shocks can alter collateral costs and short-term liquidity usage.",
            }
        )

    if not channels:
        channels.append(
            {
                "exposure": "Treasury balance sheet",
                "rationale": "Elevated signal requires monitoring of liquidity buffer and funding composition.",
            }
        )
    return channels
