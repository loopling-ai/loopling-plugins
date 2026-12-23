"""The part of loopling's HTTP API this plugin uses, sent through Hermes's own HTTP service."""

from __future__ import annotations

import base64
import logging
import time
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote

from hermes_sdk import HttpError, Services
from hermes_sdk.providers import interrupted

logger = logging.getLogger(__name__)

BASE_URL = "https://loopling.ai/v1"  # Not a setting: the API key is never sent anywhere else.
FINAL = {"succeeded", "failed", "cancelled"}
POLL_SECONDS = 5.0
RESEND_AFTER = (2.0, 5.0)  # Waits before a request with no clear answer is repeated under the same key.
MESSAGE_LIMIT = 500


class Refused(Exception):
    """loopling's own refusal. The request was not accepted and is not charged."""

    def __init__(self, status: int, error: dict[str, Any]) -> None:
        super().__init__(f"loopling refused the request (HTTP {status}): {sentence(error['message'])}")
        self.status = status
        self.code = error.get("code")
        self.settled = True  # False when an earlier attempt under the same key may have been accepted.


class NoAnswer(Exception):
    """No final answer: a lost connection, a gateway's page, or a 409 or 500. The request may have been accepted."""


class Stopped(Exception):
    """The user, or Hermes's time limit for one tool call, ended the wait."""


def sentence(message: str) -> str:
    message = message.strip()[:MESSAGE_LIMIT]
    return message if message.endswith((".", "!", "?")) else message + "."


def pause(seconds: float) -> None:
    end = time.monotonic() + seconds
    while not interrupted():
        left = end - time.monotonic()
        if left <= 0:
            return
        time.sleep(min(1.0, left))
    raise Stopped


def call(services: Services, method: str, path: str, *, timeout: float = 30.0, **request: Any) -> dict[str, Any]:
    try:
        answer = services.http.request(method, BASE_URL + path, timeout=timeout, **request)
    except HttpError as exc:
        raise NoAnswer(str(exc)) from exc
    try:
        data = answer.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise NoAnswer(f"HTTP {answer.status}")
    if 200 <= answer.status < 300:
        return data
    error = data.get("error")
    if not (isinstance(error, dict) and isinstance(error.get("type"), str) and isinstance(error.get("message"), str)):
        raise NoAnswer(f"HTTP {answer.status}")
    if answer.status in (409, 500):
        raise NoAnswer(f"HTTP {answer.status}: {sentence(error['message'])}")
    raise Refused(answer.status, error)


class Client:
    def __init__(self, services: Services, api_key: str) -> None:
        self._services = services
        self._auth = {"Authorization": f"Bearer {api_key}"}

    def upload(self, image: str) -> str:
        """What the API takes for an image: its web address, or the id of the uploaded file."""
        if image.startswith(("http://", "https://")):
            return image
        if image.startswith("data:"):  # How Hermes hands over the user's local images.
            data = base64.b64decode(image.partition(",")[2], validate=True)
        else:
            refusal = self._services.policy.check_read(image)
            if refusal:
                raise ValueError(refusal)
            data = Path(image).read_bytes()
        boundary = uuid.uuid4().hex
        head = (
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="file"; filename="image"\r\n'
            "Content-Type: application/octet-stream\r\n\r\n"
        )
        file = call(
            self._services, "POST", "/files", timeout=120.0,
            headers={**self._auth, "Content-Type": f"multipart/form-data; boundary={boundary}"},
            content=head.encode() + data + f"\r\n--{boundary}--\r\n".encode(),
        )
        if not isinstance(file.get("id"), str):
            raise NoAnswer("no file id in the answer")
        return file["id"]

    def submit(self, body: dict[str, Any], key: str, *, repeated: bool) -> dict[str, Any]:
        """Send one generation. Only a request with no clear answer is sent again, unchanged and under the same key."""
        for delay in (*RESEND_AFTER, None):
            try:
                job = call(
                    self._services, "POST", "/video/generations", timeout=120.0,
                    headers={**self._auth, "Idempotency-Key": key}, json=body,
                )
                if isinstance(job.get("id"), str):
                    return job
                raise NoAnswer("no generation id in the answer")
            except Refused as exc:
                exc.settled = not repeated
                raise
            except NoAnswer as exc:
                logger.info("loopling submit without a clear answer: %s", exc)
                if delay is None:
                    raise
            repeated = True
            pause(delay)
        raise AssertionError("unreachable")

    def wait(self, job_id: str, job: dict[str, Any] | None = None) -> dict[str, Any]:
        """Follow a generation to its end, for as long as loopling itself allows it."""
        started, allowed, every = time.monotonic(), 3600.0, POLL_SECONDS
        while True:
            job = job or self._look(job_id)
            if job:
                if job.get("status") in FINAL:
                    return job
                logger.info("loopling %s: %s %s", job_id, job.get("status"), job.get("progress", ""))
                allowed = _allowance(job)
                every = max(POLL_SECONDS, float(job.get("estimated_seconds") or 0) / 10)
            if time.monotonic() - started > allowed:
                raise NoAnswer(f"no result after {allowed / 60:.0f} minutes")
            pause(every)
            job = None

    def _look(self, job_id: str) -> dict[str, Any] | None:
        """The generation as it is now. None when the poll failed, which says nothing about the generation."""
        try:
            return call(self._services, "GET", f"/video/generations/{quote(job_id, safe='')}", headers=self._auth)
        except NoAnswer as exc:
            problem: Exception = exc
        except Refused as exc:
            if exc.status != 429 and exc.status < 500:
                raise
            problem = exc
        logger.info("loopling %s: poll failed, asking again: %s", job_id, problem)
        return None


def _allowance(job: dict[str, Any]) -> float:
    """Seconds from acceptance to the latest moment loopling ends this generation, and a minute more."""
    try:
        accepted, deadline = (datetime.fromisoformat(job[name]) for name in ("created_at", "deadline_at"))
        return (deadline - accepted).total_seconds() + 60
    except (KeyError, TypeError, ValueError):
        return 3600.0
