from src.models import SignalSnapshot
from src.thresholds.escalation_level import EscalationEngine


def _snapshot(signal_id: str, level: str) -> SignalSnapshot:
    return SignalSnapshot(
        signal_id=signal_id,
        name=signal_id,
        value=1.0,
        level=level,
        action="none",
        source="test",
    )


def test_escalation_level_crisis_on_black_signal() -> None:
    engine = EscalationEngine(
        {
            "level_0_BAU": {"actions": ["standard_daily_report"]},
            "level_1_ELEVATED": {"actions": ["email_liquidity_desk"]},
            "level_2_HEIGHTENED": {"actions": ["trigger_interpretation_agent"]},
            "level_3_CRISIS": {"actions": ["activate_crisis_team_distribution_list"]},
        }
    )

    level, actions, counts = engine.compute([_snapshot("A", "black"), _snapshot("B", "green")])
    assert level == "level_3_CRISIS"
    assert "activate_crisis_team_distribution_list" in actions
    assert counts["black"] == 1
