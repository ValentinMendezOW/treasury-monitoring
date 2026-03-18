from __future__ import annotations

from src.models import SignalSnapshot


def build_interpretation_prompt(
    trigger: SignalSnapshot,
    other_active_signals_summary: str,
    escalation_tier: str,
) -> str:
    return f"""SYSTEM:
You are the CFP Treasury Liquidity Intelligence Agent. You assist the treasury
monitoring team by interpreting market signals, identifying historical parallels,
analyzing contagion risk, and suggesting defensive actions. You NEVER make decisions.
Flag uncertainty and distinguish clearly between observed facts and inference.

USER:
Signal: {trigger.name}
Current Value: {trigger.value}
Threshold Breached: {trigger.level}
Change: {trigger.change}
Time: {trigger.timestamp_utc.isoformat()}
Other active signals:
{other_active_signals_summary}

Provide:
1) Situation assessment
2) Historical parallels
3) Contagion risk map
4) Suggested defensive actions
5) Recommended monitoring additions
6) Draft escalation email for tier {escalation_tier}
"""
