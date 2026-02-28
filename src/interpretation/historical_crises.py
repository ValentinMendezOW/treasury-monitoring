from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


@dataclass
class CrisisDocument:
    title: str
    path: Path
    content: str


def load_crisis_documents(directory: str | Path) -> list[CrisisDocument]:
    docs: list[CrisisDocument] = []
    base = Path(directory)
    if not base.exists():
        return docs
    for path in sorted(base.glob("*.md")):
        content = path.read_text(encoding="utf-8")
        docs.append(CrisisDocument(title=path.stem.replace("_", " "), path=path, content=content))
    return docs
