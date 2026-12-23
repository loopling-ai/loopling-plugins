"""Generations not yet delivered, kept in the plugin's state so that asking again never pays twice."""

from __future__ import annotations

import hashlib
import json
import threading
import uuid
from collections.abc import Generator
from contextlib import contextmanager
from typing import Any

from hermes_sdk import Services


class Job:
    def __init__(self, jobs: Jobs, slot: str, key: str, known: bool, job_id: str | None) -> None:
        self._jobs, self._slot = jobs, slot
        self.key = key
        """The Idempotency-Key of this one generation."""
        self.known = known
        """An earlier call already sent it and did not see how it ended."""
        self.id = job_id

    def keep(self, job_id: str | None = None) -> None:
        self.id = job_id
        self._jobs.write(self._slot, self.key, job_id)

    def forget(self) -> None:
        self._jobs.write(self._slot, self.key, None, remove=True)


class Jobs:
    """For each distinct request, the keys and generation ids of the attempts that are still open."""

    def __init__(self, services: Services) -> None:
        self._services = services
        self._lock = threading.Lock()
        self._in_use: set[str] = set()

    @contextmanager
    def claim(self, api_key: str, body: dict[str, Any]) -> Generator[Job]:
        """The open attempt at this request that no other call is following, or a new one.

        Two calls with the same request at the same time are two generations: each gets its own key.
        """
        # Keys belong to the API key that sent them, so another account starts afresh. Only the digest is stored.
        slot = "job:" + hashlib.sha256(json.dumps([api_key, body], sort_keys=True).encode()).hexdigest()
        with self._lock:
            kept = self._read(slot)
            key = next((key for key in kept if key not in self._in_use), None) or str(uuid.uuid4())
            self._in_use.add(key)
        try:
            yield Job(self, slot, key, key in kept, kept.get(key))
        finally:
            with self._lock:
                self._in_use.discard(key)

    def write(self, slot: str, key: str, job_id: str | None, *, remove: bool = False) -> None:
        with self._lock:
            kept = self._read(slot)
            kept.pop(key, None) if remove else kept.update({key: job_id})
            if kept:
                self._services.state.set(slot, kept)
            else:
                self._services.state.delete(slot)

    def _read(self, slot: str) -> dict[str, str | None]:
        kept = self._services.state.get(slot)
        return dict(kept) if isinstance(kept, dict) else {}
