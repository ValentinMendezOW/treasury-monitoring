from __future__ import annotations

from pathlib import Path

from src.interpretation.historical_crises import load_crisis_documents


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    docs = load_crisis_documents(root / "knowledge_base" / "historical_crises")
    print(f"Loaded {len(docs)} historical crisis documents.")
    for doc in docs:
        print(f"- {doc.title}: {doc.path}")
