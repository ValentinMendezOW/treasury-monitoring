from pathlib import Path

from src.interpretation.agent import InterpretationAgent
from src.models import SignalSnapshot


def test_interpretation_agent_returns_structured_payload() -> None:
    root = Path(__file__).resolve().parents[2]
    agent = InterpretationAgent(root / "knowledge_base")
    trigger = SignalSnapshot(
        signal_id="CIBC_CDS_5Y",
        name="CIBC 5Y CDS Spread",
        value=220.0,
        level="red",
        action="alert_treasury_head_and_cfo",
        source="test",
    )
    result = agent.analyze(trigger, [trigger], "level_2_HEIGHTENED")
    assert result.situation_assessment
    assert result.draft_escalation_email
    assert result.citations
