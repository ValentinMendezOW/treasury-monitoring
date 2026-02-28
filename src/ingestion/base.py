from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any


class DataSource(ABC):
    name: str = "base"

    @abstractmethod
    async def fetch(self, signal: dict[str, Any]) -> float:
        raise NotImplementedError
