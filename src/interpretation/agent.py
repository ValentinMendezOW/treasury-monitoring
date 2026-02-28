from __future__ import annotations

from pathlib import Path

from src.interpretation.contagion import map_contagion_channels
from src.interpretation.historical_crises import load_crisis_documents
from src.interpretation.prompts import build_interpretation_prompt
from src.interpretation.rag import SimpleRAG
from src.models import InterpretationResult, SignalSnapshot


class InterpretationAgent:
    def __init__(self, knowledge_base_dir: str | Path) -> None:
        self.kb_dir = Path(knowledge_base_dir)
        self.crisis_docs = load_crisis_documents(self.kb_dir / "historical_crises")
        self.rag = SimpleRAG(self.crisis_docs)

    def analyze(
        self,
        trigger: SignalSnapshot,
        snapshots: list[SignalSnapshot],
        escalation_tier: str,
    ) -> InterpretationResult:
        active = [s for s in snapshots if s.level in {"yellow", "orange", "red", "black"} and s.signal_id != trigger.signal_id]
        active_summary = "\n".join(
            [f"- {s.signal_id}: level={s.level}, value={s.value:.4f}, change={s.change:.4f}" for s in active]
        ) or "- none"

        prompt = build_interpretation_prompt(trigger, active_summary, escalation_tier)
        top_docs = self.rag.retrieve(prompt, top_k=3)
        historical = []
        citations = []
        for doc in top_docs:
            excerpt = doc.content.splitlines()[0] if doc.content else "Pattern context available in knowledge base."
            historical.append(
                {
                    "event": doc.title,
                    "analogy": excerpt,
                }
            )
            citations.append(str(doc.path))

        contagion = map_contagion_channels(trigger.name, trigger.signal_id)
        suggested_actions = [
            "Increase intraday liquidity monitoring frequency for affected currency and funding books.",
            "Pre-position collateral and validate central bank eligibility inventory.",
            "Prepare contingent term funding options and verify counterparty lines.",
            "Brief senior treasury and CFO office with scenario ranges and key assumptions.",
        ]
        monitoring_additions = [
            "Track intraday wholesale funding spread and order-book depth.",
            "Monitor peer CDS percentile rank versus 6-month history.",
            "Add jurisdiction-specific macro headlines for EM contagion watch.",
        ]

        situation = (
            f"{trigger.name} is at {trigger.level.upper()} with value {trigger.value:.4f}. "
            f"Current pattern suggests elevated funding and market-liquidity sensitivity; "
            "human review is required before any balance-sheet action."
        )

        email = (
            f"Subject: Treasury Sentinel escalation ({escalation_tier})\n\n"
            f"Signal {trigger.signal_id} breached to {trigger.level.upper()} at {trigger.value:.4f}.\n"
            f"Assessment: {situation}\n"
            "Suggested immediate actions:\n"
            + "\n".join([f"{idx + 1}. {item}" for idx, item in enumerate(suggested_actions)])
            + "\n\nUncertainty: Medium"
        )

        return InterpretationResult(
            situation_assessment=situation,
            historical_parallels=historical,
            contagion_risk_map=contagion,
            suggested_defensive_actions=suggested_actions,
            recommended_monitoring_additions=monitoring_additions,
            draft_escalation_email=email,
            uncertainty="medium",
            citations=citations,
        )
