"""The part of loopling's HTTP API this node uses."""

from __future__ import annotations

import time
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote

import requests

BASE_URL = "https://loopling.ai/v1"  # Not a setting: the API key is never sent anywhere else.
FINAL = {"succeeded", "failed", "cancelled"}
POLL_SECONDS = 5.0
SEND_AGAIN_AFTER = (2.0, 5.0)  # Waits before a request with no clear answer, or a failed download, is repeated.
MESSAGE_LIMIT = 500


class LooplingError(Exception):
    """What the person reads: what went wrong, what it means for the charge, and what to do."""


class Refused(Exception):
    """loopling's own refusal. This request was not accepted and is not charged."""

    def __init__(self, status: int, error: dict[str, Any]) -> None:
        super().__init__(sentence(error["message"]))
        self.status = status
        self.code = error.get("code")
        self.top_up_url = str(error.get("top_up_url") or "")
        self.settled = False  # True when it answers the only request ever made for the clip.


class NoAnswer(Exception):
    """No final answer: a lost connection, a gateway's page or a server error. The request may have been accepted."""


class NotDownloaded(Exception):
    """The clip is made and charged, and could not be fetched."""


class Stopped(Exception):
    """The person canceled the run."""


def sentence(message: str) -> str:
    message = message.strip()[:MESSAGE_LIMIT]
    return message if message.endswith((".", "!", "?")) else message + "."


def as_it_is(request: requests.PreparedRequest) -> requests.PreparedRequest:
    """Without an auth of its own, a request gets the login a ~/.netrc has for the host, in the place of the API key."""
    return request


def call(method: str, path: str, api_key: str = "", *, timeout: float = 30.0, **request: Any) -> dict[str, Any]:
    headers = {**({"Authorization": f"Bearer {api_key}"} if api_key else {}), **request.pop("headers", {})}
    try:
        answer = requests.request(
            method, BASE_URL + path, headers=headers, auth=as_it_is, timeout=(min(10.0, timeout), timeout),
            allow_redirects=False, **request
        )
    except requests.RequestException as exc:
        raise NoAnswer(type(exc).__name__) from None
    try:
        data = answer.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise NoAnswer(f"HTTP {answer.status_code}")
    if 200 <= answer.status_code < 300:
        return data
    error = data.get("error")
    if not (isinstance(error, dict) and isinstance(error.get("type"), str) and isinstance(error.get("message"), str)):
        raise NoAnswer(f"HTTP {answer.status_code}")
    if answer.status_code == 500:
        raise NoAnswer(f"HTTP 500: {sentence(error['message'])}")
    raise Refused(answer.status_code, error)


class Client:
    def __init__(self, api_key: str, stopped: Callable[[], bool], log: Callable[[str], None]) -> None:
        self._api_key, self._stopped, self._log = api_key, stopped, log

    def pause(self, seconds: float) -> None:
        end = time.monotonic() + seconds
        while not self._stopped():
            left = end - time.monotonic()
            if left <= 0:
                return
            time.sleep(min(1.0, left))
        raise Stopped

    def upload(self, picture: bytes) -> str:
        """The id of the uploaded picture. The same bytes always get the same id."""
        part = {"file": ("picture", picture, "application/octet-stream")}  # loopling reads the kind from the bytes.
        file = call("POST", "/files", self._api_key, timeout=120.0, files=part)
        if not isinstance(file.get("id"), str):
            raise NoAnswer("no file id in the answer")
        return file["id"]

    def submit(self, body: dict[str, Any], key: str, *, repeated: bool) -> dict[str, Any]:
        """Ask for one clip. Only a request with no clear answer is sent again, unchanged and under the same key."""
        for delay in (*SEND_AGAIN_AFTER, None):
            try:
                headers = {"Idempotency-Key": key}
                job = call("POST", "/video/generations", self._api_key, timeout=120.0, headers=headers, json=body)
                if isinstance(job.get("id"), str):
                    return job
                raise NoAnswer("no generation id in the answer")
            except Refused as exc:
                if exc.status != 409:  # 409: an earlier request under this key is still being read.
                    exc.settled = not repeated
                    raise
                problem: Exception = NoAnswer(f"HTTP 409: {exc}")
            except NoAnswer as exc:
                problem = exc
            self._log(f"loopling gave no clear answer to the request: {problem}")
            if delay is None:
                raise problem
            repeated = True
            self.pause(delay)

    def wait(self, job_id: str, tell: Callable[[dict[str, Any]], None], job: dict[str, Any] | None = None) -> dict[str, Any]:
        """Follow a generation to its end, for as long as loopling itself allows it."""
        started, allowed, every = time.monotonic(), 3600.0, POLL_SECONDS
        while True:
            job = job or self._look(job_id)
            if job:
                if job.get("status") in FINAL:
                    return job
                tell(job)
                allowed = _allowance(job)
                every = max(POLL_SECONDS, float(job.get("estimated_seconds") or 0) / 10)
            if time.monotonic() - started > allowed:
                raise NoAnswer(f"no result after {allowed / 60:.0f} minutes")
            self.pause(every)
            job = None

    def _look(self, job_id: str) -> dict[str, Any] | None:
        """The generation as it is now. None when the question failed, which says nothing about the generation."""
        try:
            return call("GET", f"/video/generations/{quote(job_id, safe='')}", self._api_key)
        except NoAnswer as exc:
            problem: Exception = exc
        except Refused as exc:
            if exc.status != 429 and exc.status < 500:
                raise
            problem = exc
        self._log(f"loopling {job_id}: could not ask how it is doing, asking again: {problem}")
        return None

    def cancel(self, job_id: str) -> bool | None:
        """True when loopling dropped it, which then costs nothing. False when it is too late. None when it did not say."""
        too_late = False
        for delay in (*SEND_AGAIN_AFTER, None):
            try:
                path = f"/video/generations/{quote(job_id, safe='')}/cancel"
                return call("POST", path, self._api_key, timeout=15.0).get("status") == "cancelled"
            except (NoAnswer, Refused) as exc:
                self._log(f"loopling {job_id}: not canceled: {exc}")
                if isinstance(exc, Refused) and exc.status == 409:
                    if too_late:
                        return False
                    too_late = True  # Asked once more: this is also the answer while the request is still being submitted.
            if delay is not None:
                time.sleep(delay)
        return None

    def download(self, url: str | None, path: Path) -> None:
        """Save the finished clip. Its link needs no key, so the key is not sent."""
        if not url:
            raise NotDownloaded("loopling gave no link to it")
        for delay in (*SEND_AGAIN_AFTER, None):
            try:
                with requests.get(url, auth=as_it_is, stream=True, timeout=(10.0, 60.0)) as answer:
                    answer.raise_for_status()
                    with path.open("wb") as file:
                        for part in answer.iter_content(1024 * 1024):
                            file.write(part)
                if path.stat().st_size:
                    return
                problem = "an empty file"
            except requests.RequestException as exc:
                problem = type(exc).__name__  # Not its text, which holds the whole signed link.
            self._log(f"The clip could not be downloaded: {problem}")
            if delay is None:
                raise NotDownloaded(f"the download failed: {problem}")
            time.sleep(delay)  # Not cut short by a cancel: the clip is paid for.


def _allowance(job: dict[str, Any]) -> float:
    """Seconds from acceptance to the latest moment loopling ends this generation, and a minute more."""
    try:
        accepted, deadline = (datetime.fromisoformat(job[name]) for name in ("created_at", "deadline_at"))
        return (deadline - accepted).total_seconds() + 60
    except (KeyError, TypeError, ValueError):
        return 3600.0
