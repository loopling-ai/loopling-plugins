"""The clips this node asked for, kept in a file beside it, so that the same inputs never pay for a second one."""

from __future__ import annotations

import hashlib
import json
import logging
import os
import threading
import uuid
from collections.abc import Callable, Generator
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .client import LooplingError

REMEMBERED = 2000  # Clips in the gallery. One that is not there yet is never dropped.


@dataclass
class Clip:
    """The one clip of a request."""

    request: str
    """A digest of what was asked for."""
    key: str = field(default_factory=lambda: str(uuid.uuid4()))
    """Its Idempotency-Key."""
    id: str | None = None
    """loopling's id for it, once it is accepted."""
    video: str | None = None
    """Its name in the gallery, once it is there."""
    asked: bool = False
    """A request for it may have reached loopling."""


class Clips:
    def __init__(self, path: Path) -> None:
        self._path = path
        self._lock = threading.Lock()
        self._in_use: set[str] = set()
        self._kept: dict[str, dict[str, str | None]] | None = None  # Read once, at the first claim.

    @contextmanager
    def claim(self, request: dict[str, Any], wait: Callable[[], None]) -> Generator[Clip]:
        """The clip of this request, for one run at a time. `wait` is called for as long as another run has it."""
        digest = hashlib.sha256(json.dumps(request, sort_keys=True).encode()).hexdigest()
        while not (clip := self._take(digest)):
            wait()
        try:
            yield clip
        finally:
            with self._lock:
                self._in_use.discard(digest)

    def keep(self, clip: Clip) -> None:
        clip.asked = True
        with self._lock:
            self._kept[clip.request] = {"key": clip.key, "id": clip.id, "video": clip.video}
            self._write()

    def forget(self, clip: Clip) -> None:
        """The next request for it is a new clip."""
        clip.key, clip.id, clip.video, clip.asked = str(uuid.uuid4()), None, None, False
        with self._lock:
            self._kept.pop(clip.request, None)
            self._write()

    def _take(self, digest: str) -> Clip | None:
        with self._lock:
            if digest in self._in_use:
                return None
            if self._kept is None:
                self._kept = self._read()
            self._in_use.add(digest)
            kept = self._kept.get(digest)
            return Clip(digest, **kept, asked=True) if kept else Clip(digest)

    def _read(self) -> dict[str, dict[str, str | None]]:
        try:
            clips = json.loads(self._path.read_text(encoding="utf-8"))
            return {digest: {name: kept[name] for name in ("key", "id", "video")} for digest, kept in clips.items()}
        except FileNotFoundError:
            return {}
        except OSError as exc:
            raise LooplingError(
                f"{self._path} cannot be read ({exc.strerror}). It says which clips were asked for, so nothing was sent."
            ) from exc
        except (AttributeError, KeyError, TypeError, ValueError):
            logging.getLogger("InvokeAI").warning(f"{self._path} is damaged and is started afresh.")
            return {}

    def _write(self) -> None:
        delivered = [digest for digest, kept in self._kept.items() if kept["video"]]
        for digest in delivered[:-REMEMBERED]:
            del self._kept[digest]
        try:
            fresh = self._path.with_suffix(".new")
            fresh.write_text(json.dumps(self._kept, indent=1), encoding="utf-8")
            os.replace(fresh, self._path)
        except OSError as exc:
            logging.getLogger("InvokeAI").warning(
                f"{self._path} cannot be written ({exc.strerror}). "
                "After a restart the node will not know its latest clips, and the same inputs buy them again."
            )
