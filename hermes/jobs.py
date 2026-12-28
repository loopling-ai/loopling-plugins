"""Generations not yet delivered, kept in the plugin's state so that asking again never pays twice."""

from __future__ import annotations

import hashlib
import json
import threading
import uuid
from collections.abc import Callable, Generator
from contextlib import contextmanager
from typing import Any

from hermes_sdk import Services

from .client import pause


def fingerprint(image: bytes) -> str:
    return "sha256:" + hashlib.sha256(image).hexdigest()


def fill(request: Any, name: Callable[[bytes], str]) -> Any:
    """The request with every local image in it, which is there as bytes, replaced by what `name` calls it."""
    if isinstance(request, bytes):
        return name(request)
    if isinstance(request, dict):
        return {field: fill(value, name) for field, value in request.items()}
    if isinstance(request, list):
        return [fill(value, name) for value in request]
    return request


class Job:
    """One generation, from the first call that asks for it until its video is delivered.

    Every call with the same request shares it, also one that comes before an earlier call has ended.
    """

    def __init__(self, jobs: Jobs, slot: str, kept: dict[str, Any]) -> None:
        self._jobs, self._slot = jobs, slot
        self._turn = threading.Lock()
        self.calls = 0
        self.key: str = kept.get("key") or str(uuid.uuid4())
        """The Idempotency-Key of this one generation."""
        self.sent = bool(kept)
        """The request has left under this key, so loopling may have accepted it."""
        self.id: str | None = kept.get("id")
        self.files: dict[str, str] = kept.get("files") or {}
        """loopling's id of each local image that was uploaded, by the image's fingerprint."""

    @contextmanager
    def turn(self) -> Generator[None]:
        """One call at a time asks for the video. Another one waits here, and then finds it accepted."""
        while not self._turn.acquire(blocking=False):
            pause(1.0)
        try:
            yield
        finally:
            self._turn.release()

    def file_id(self, image: bytes, upload: Callable[[bytes], str]) -> str:
        name = fingerprint(image)
        if name not in self.files:
            self.files[name] = upload(image)
        return self.files[name]

    def keep(self, job_id: str | None = None) -> None:
        self.sent, self.id = True, job_id
        self._jobs.write(self._slot, {"key": self.key, "id": job_id, "files": self.files})

    def forget(self) -> None:
        self._jobs.remove(self._slot, self.key)


class Jobs:
    """For each distinct request, the one generation of it that is not delivered yet."""

    def __init__(self, services: Services) -> None:
        self._services = services
        self._lock = threading.Lock()
        self._followed: dict[str, Job] = {}

    @contextmanager
    def follow(self, api_key: str, request: dict[str, Any]) -> Generator[Job]:
        """The generation this request stands for: the one an earlier call asked for, or a new one.

        Local images count by their content, so the request is recognised before anything is uploaded.
        """
        # Keys belong to the API key that sent them, so another account starts afresh. Only the digest is stored.
        asked = json.dumps([api_key, fill(request, fingerprint)], sort_keys=True)
        slot = "video:" + hashlib.sha256(asked.encode()).hexdigest()
        with self._lock:
            if slot not in self._followed:
                self._followed[slot] = Job(self, slot, self._read(slot))
            job = self._followed[slot]
            job.calls += 1
        try:
            yield job
        finally:
            with self._lock:
                job.calls -= 1
                if not job.calls:
                    del self._followed[slot]

    def write(self, slot: str, kept: dict[str, Any]) -> None:
        self._services.state.set(slot, kept)

    def remove(self, slot: str, key: str) -> None:
        if self._read(slot).get("key") == key:  # Another Hermes process may have put its own there.
            self._services.state.delete(slot)

    def _read(self, slot: str) -> dict[str, Any]:
        kept = self._services.state.get(slot)
        return dict(kept) if isinstance(kept, dict) else {}
