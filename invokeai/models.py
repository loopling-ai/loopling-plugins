"""The models the node offers and what each one takes, from loopling's public list."""

from __future__ import annotations

import json
import logging
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .client import NoAnswer, Refused, call

LIST_IN_THE_PACK = Path(__file__).with_name("models.json")  # Stands in when the live list cannot be read.
READ_AGAIN_AFTER = 300.0
AUTO = "auto"
RESOLUTION_ORDER = ("480p", "720p", "1080p", "2k", "4k")
RATIO_ORDER = ("16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9")

# Limits the list does not carry. https://loopling.ai/developers/docs/create-video-generation states them.
PROMPT_ALWAYS = {"pixverse-v7", "omni-1.2-flash", "magi-2.5", "magi-2", "kling-4.5", "kling-4.0", "happywan", "wan-3.0", "muse-video-2"}
BOTH_FRAMES_MAX_SECONDS = {"omni-1.2-flash": 10}
FRAME_PIXELS = (300, 6000)
FRAME_SHAPE = (0.4, 2.5)


def either(options: tuple[str, ...]) -> str:
    return options[0] if len(options) == 1 else f"{', '.join(options[:-1])} or {options[-1]}"


@dataclass(frozen=True)
class Model:
    id: str
    label: str
    resolutions: tuple[str, ...]
    closed: tuple[str, ...]
    """Resolutions loopling cannot render right now."""
    aspect_ratios: tuple[str, ...]
    min_seconds: int
    max_seconds: int
    first_frame: bool
    last_frame: bool
    silent: bool
    """A clip without sound is possible."""
    max_prompt: int | None

    @classmethod
    def read(cls, row: dict[str, Any]) -> Model | None:
        """One video model, or None for anything else."""
        try:
            if row["type"] != "video":
                return None
            limits, seconds = row["constraints"], row["constraints"]["duration_seconds"]
            resolutions, on_sale = tuple(limits["resolutions"]), (row.get("availability") or {}).get("resolutions") or {}
            return cls(
                id=row["id"], label=row.get("label") or row["id"], resolutions=resolutions,
                closed=tuple(name for name in resolutions if row.get("available") is False or on_sale.get(name) is False),
                # "adaptive" is what leaving the ratio out already means when there is a first frame.
                aspect_ratios=tuple(name for name in limits["aspect_ratios"] if name != "adaptive"),
                min_seconds=int(seconds["min"]), max_seconds=int(seconds["max"]),
                first_frame=limits.get("frames") is not False, last_frame=limits.get("last_frame") is not False,
                silent=limits.get("sound_always") is not True, max_prompt=limits.get("max_prompt_chars"),
            )
        except (AttributeError, KeyError, TypeError, ValueError):
            return None

    def refusal(
        self, *, prompt: str, resolution: str, duration: int, aspect_ratio: str, first_frame: tuple[int, int] | None,
        last_frame: tuple[int, int] | None, sound: bool,
    ) -> str | None:
        """What this model does not take, and what it takes instead. None when it takes the request.

        A frame is given as its width and height.
        """
        open_now = tuple(name for name in self.resolutions if name not in self.closed)
        if not open_now:
            return f"{self.label} is not available right now. Pick another model, or try again later."
        if resolution not in open_now:
            now = " right now" if resolution in self.closed else ""
            return f"{self.label} renders {either(open_now)}{now}, not {resolution}."
        if not self.min_seconds <= duration <= self.max_seconds:
            return f"{self.label} makes clips of {self.min_seconds} to {self.max_seconds} seconds, not {duration}."
        if aspect_ratio != AUTO and aspect_ratio not in self.aspect_ratios:
            return f"{self.label} takes the aspect ratio {either(self.aspect_ratios)}, not {aspect_ratio}."
        if (first_frame or last_frame) and not self.first_frame:
            return f"{self.label} takes no first or last frame, only a prompt."
        if last_frame and not self.last_frame:
            return f"{self.label} takes a first frame but no last frame."
        if last_frame and not first_frame:
            return "A last frame needs a first frame beside it."
        for name, size in (("first", first_frame), ("last", last_frame)):
            if size is None:
                continue
            (least, most), (narrowest, widest) = FRAME_PIXELS, FRAME_SHAPE
            if min(size) < least or max(size) > most or not narrowest <= size[0] / size[1] <= widest:
                return (
                    f"The {name} frame is {size[0]} × {size[1]} pixels. A frame needs {least:,} to {most:,} on each side, "
                    f"and a width of {narrowest} to {widest} times its height."
                )
        both = BOTH_FRAMES_MAX_SECONDS.get(self.id)
        if both and last_frame and duration > both:
            return f"{self.label} makes clips of up to {both} seconds between a first and a last frame, not {duration}."
        if not sound and not self.silent:
            return f"{self.label} has sound in every clip. Turn Sound on."
        if not prompt.strip() and (self.id in PROMPT_ALWAYS or not first_frame):
            return f"{self.label} needs a prompt." if first_frame else "Write a prompt."
        if self.max_prompt and len(prompt) > self.max_prompt:
            return f"{self.label} takes a prompt of up to {self.max_prompt:,} characters, not {len(prompt):,}."
        return None


class ModelList:
    """loopling's list is public, so it is read without the API key."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._models: dict[str, Model] = {}
        self._live = False
        self._read_again = 0.0

    def models(self) -> dict[str, Model]:
        with self._lock:
            if time.monotonic() >= self._read_again:
                self._read_again = time.monotonic() + READ_AGAIN_AFTER
                self._read()
            return self._models

    def _read(self) -> None:
        try:
            found = self._parse(call("GET", "/models", timeout=4.0))
            if not found:
                raise NoAnswer("no video model in the list")
            self._models, self._live = found, True
        except (NoAnswer, Refused) as exc:
            if not self._models:
                self._models = self._parse(json.loads(LIST_IN_THE_PACK.read_text(encoding="utf-8")))
            logging.getLogger("InvokeAI").warning(
                f"loopling's list of models could not be read ({exc}). Using the last one known."
            )

    @staticmethod
    def _parse(answer: dict[str, Any]) -> dict[str, Model]:
        rows = answer.get("data")
        found = filter(None, map(Model.read, rows if isinstance(rows, list) else []))
        return {model.id: model for model in found}

    def refusal(self, model_id: str, **request: Any) -> str | None:
        """Why this request cannot be sent, or None. A model missing from an old list is left for loopling to judge."""
        models = self.models()
        if model_id in models:
            return models[model_id].refusal(**request)
        return f'loopling has no model "{model_id}". It has {either(tuple(models))}.' if self._live else None

    def resolutions(self) -> list[str]:
        return _merged([model.resolutions for model in self.models().values()], RESOLUTION_ORDER)

    def aspect_ratios(self) -> list[str]:
        return [AUTO, *_merged([model.aspect_ratios for model in self.models().values()], RATIO_ORDER)]


def _merged(lists: list[tuple[str, ...]], order: tuple[str, ...]) -> list[str]:
    seen = dict.fromkeys(name for names in lists for name in names)
    return [name for name in order if name in seen] + [name for name in seen if name not in order]
