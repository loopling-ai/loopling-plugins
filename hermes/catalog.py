"""loopling's public model list, as rows for Hermes's model picker and tool schema."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from typing import Any

from hermes_sdk import Services

from .client import NoAnswer, Refused, call

logger = logging.getLogger(__name__)

KEEP_SECONDS = 3600.0
RETRY_SECONDS = 60.0


@dataclass(frozen=True)
class Model:
    id: str
    label: str
    resolutions: tuple[str, ...]
    aspect_ratios: tuple[str, ...]
    min_seconds: int
    max_seconds: int
    first_frame: bool
    silent: bool
    images: int
    usd_per_second: tuple[float, ...]

    @classmethod
    def read(cls, row: dict[str, Any]) -> Model | None:
        """One model on sale, or None for anything else."""
        try:
            if row["type"] != "video" or row.get("available") is False:
                return None
            limits, on_sale = row["constraints"], (row.get("availability") or {}).get("resolutions") or {}
            resolutions = tuple(name for name in limits["resolutions"] if on_sale.get(name) is not False)
            seconds, rates = limits["duration_seconds"], (row.get("pricing") or {}).get("usd_payg_per_second") or {}
            if not resolutions:
                return None
            return cls(
                id=row["id"], label=row.get("label") or row["id"], resolutions=resolutions,
                # "adaptive" is what an omitted ratio already means when a first frame is given.
                aspect_ratios=tuple(name for name in limits["aspect_ratios"] if name != "adaptive"),
                min_seconds=int(seconds["min"]), max_seconds=int(seconds["max"]),
                first_frame=limits.get("frames") is not False, silent=limits.get("sound_always") is not True,
                images=int(limits["references"]["images"]),
                usd_per_second=tuple(sorted(float(rates[name]) for name in resolutions if name in rates)),
            )
        except (AttributeError, KeyError, TypeError, ValueError):
            logger.debug("Skipping a loopling model row this plugin cannot read", exc_info=True)
            return None

    def picker_row(self) -> dict[str, Any]:
        notes = [
            f"{self.min_seconds}-{self.max_seconds}s", "/".join(self.resolutions),
            "image-to-video" if self.first_frame else "text-to-video only",
            f"{self.images} reference images" if self.images else "", "" if self.silent else "always with sound",
        ]
        rates = [f"{rate:.4f}".rstrip("0") for rate in self.usd_per_second[:1] + self.usd_per_second[1:][-1:]]
        return {
            "id": self.id, "display": self.label, "strengths": ", ".join(note for note in notes if note),
            "price": f"${'-'.join(rates)}/s" if rates else "",
            "modalities": ["text", "image"] if self.first_frame else ["text"],
            "min_duration": self.min_seconds, "max_duration": self.max_seconds,
        }


class Catalog:
    """The list is public, so it is read without the API key, and kept in memory for an hour."""

    def __init__(self, services: Services) -> None:
        self._services = services
        self._models: tuple[Model, ...] = ()
        self._read_again = 0.0

    def models(self) -> tuple[Model, ...]:
        if time.monotonic() >= self._read_again:
            try:
                rows = call(self._services, "GET", "/models", timeout=10.0).get("data")
                found = tuple(filter(None, map(Model.read, rows if isinstance(rows, list) else [])))
            except (NoAnswer, Refused) as exc:
                logger.info("loopling's model list is not available: %s", exc)
                found = ()
            self._models = found or self._models
            self._read_again = time.monotonic() + (KEEP_SECONDS if found else RETRY_SECONDS)
        return self._models
