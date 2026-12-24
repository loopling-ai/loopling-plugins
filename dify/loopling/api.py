"""The part of loopling's HTTP API this plugin uses.

The API key goes to BASE_URL and nowhere else. A finished clip is a signed
storage link: it is read without the key, and only from loopling's own hosts.
"""

from __future__ import annotations

import re
import time
from collections.abc import Callable
from datetime import datetime
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import quote, urlsplit

import httpx

BASE_URL = "https://loopling.ai/v1"  # The only address the key is sent to. Not a setting.

PLUGIN_VERSION = "0.0.1"
USER_AGENT = f"loopling-dify/{PLUGIN_VERSION}"
# Tells loopling which integration sent a clip. It says nothing about the person.
METADATA = {"client": "dify"}

FINAL = frozenset({"succeeded", "failed", "cancelled"})

# What a key can be made of: letters, digits and signs. No space, no line break, nothing outside ASCII.
_KEY = re.compile(r"[!-~]+")
# Where loopling's signed result links point: its file storage, an account host on Cloudflare R2.
_STORAGE_HOST = re.compile(r"^[a-f0-9]{32}(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com$")

# Waits before a submit with no clear answer goes out again, unchanged and under the same key.
RESEND_WAITS = (2.0, 4.0, 8.0, 15.0, 15.0, 15.0, 30.0)
POLL_SECONDS = 5.0
# These pass. A read that gets one is waited out like a lost answer, with loopling's own error body or without.
PASSING = frozenset({409, 429, 500, 502, 503, 504})
MESSAGE_LIMIT = 500

# Seams for the tests: what httpx sends through, and the clocks.
transport: httpx.BaseTransport | None = None
monotonic: Callable[[], float] = time.monotonic
wall: Callable[[], float] = time.time
sleep: Callable[[float], None] = time.sleep


class LooplingError(Exception):
    """Something that went wrong, in words a person can act on."""


class Refused(LooplingError):
    """loopling answered that it will not do this.

    A refused submit or upload was never billed, and says so. A refused read (`reading` names what it
    asked for) says nothing about billing: the clip it asked for may well be finished and billed.
    """

    def __init__(self, status: int, error: dict[str, Any], *, reading: str | None = None) -> None:
        self.status = status
        self.code = str(error.get("code") or "")
        self.error = error
        super().__init__(describe_refusal(status, error) if reading is None else describe_refused_read(status, error, reading))


class NoAnswer(LooplingError):
    """No clear answer: a lost connection, a timeout, a page that is not loopling's, or an outage that passes."""


class NotSent(NoAnswer):
    """loopling could not be reached at all, so nothing of the request left this machine."""


class BadKey(LooplingError):
    """The saved API key can't be a loopling key. It was not sent, and this never repeats it."""

    def __init__(self) -> None:
        super().__init__(
            "The loopling API key has a space, a line break or another character that no key has. "
            "Paste it again, or make a new one at https://loopling.ai/developers/keys."
        )


class Unclear(LooplingError):
    """A submit that went out and never got a clear answer: it may have been accepted."""


class TooLarge(LooplingError):
    """The clip is larger than this plugin hands to Dify as a file."""


def sentence(text: object) -> str:
    text = " ".join(str(text or "").split())[:MESSAGE_LIMIT]
    if not text:
        return ""
    return text if text.endswith((".", "!", "?")) else text + "."


def describe_refusal(status: int, error: dict[str, Any]) -> str:
    code = str(error.get("code") or "")
    message = sentence(error.get("message"))
    if status == 401:
        return _wrong_key(message)
    if status == 402 and code == "insufficient_ink":
        top_up = error.get("top_up_url")
        if isinstance(top_up, str) and top_up.startswith("https://") and top_up not in message:
            message = f"{message} Top up: {top_up}"
        return f"Your loopling balance can't pay for this clip. {message} Nothing was billed."
    where = f", {error['param']}" if isinstance(error.get("param"), str) else ""
    return f"loopling refused the request (HTTP {status} {code}{where}): {message} Nothing was billed."


def describe_refused_read(status: int, error: dict[str, Any], reading: str) -> str:
    message = sentence(error.get("message"))
    if status == 401:
        return _wrong_key(message)
    code = f" {error['code']}" if isinstance(error.get("code"), str) and error["code"] else ""
    return f"loopling did not show {reading} (HTTP {status}{code}): {message}"


def _wrong_key(message: str) -> str:
    return (
        f"loopling did not accept the API key: {message} Check the key in this plugin's "
        "settings. Keys are made at https://loopling.ai/developers/keys."
    )


def api_error(data: dict[str, Any] | None) -> dict[str, Any] | None:
    """loopling's own error body, or None for anything else (a proxy's page, an empty answer)."""
    error = (data or {}).get("error")
    if isinstance(error, dict) and isinstance(error.get("type"), str) and isinstance(error.get("message"), str):
        return error
    return None


def retry_after(headers: httpx.Headers, error: dict[str, Any] | None) -> float | None:
    for value in (headers.get("retry-after"), (error or {}).get("retry_after_seconds")):
        try:
            seconds = float(value)  # type: ignore[arg-type]
        except (TypeError, ValueError, OverflowError):
            continue
        if seconds >= 0:
            return seconds
    return None


def _origin(url: str) -> tuple[str, str, int | None]:
    parts = urlsplit(url)
    return parts.scheme, (parts.hostname or "").lower(), parts.port


def is_result_link(url: object) -> bool:
    """A link this plugin may read a clip from: loopling's storage, or loopling's own address."""
    if not isinstance(url, str) or len(url) > 4096:
        return False
    try:
        parts = urlsplit(url)
        origin = _origin(url)
    except ValueError:  # no address at all, such as https://[link] or a port over 65535
        return False
    if parts.username or parts.password:
        return False
    if origin == _origin(BASE_URL):
        return True
    return origin[0] == "https" and origin[2] in (None, 443) and bool(_STORAGE_HOST.match(origin[1]))


def generation_path(generation_id: str) -> str:
    return "/video/generations/" + quote(generation_id, safe="")


def budget(until: float, longest: float) -> httpx.Timeout:
    """A timeout for one request that ends with the call's own budget: 15 s at least, `longest` at most."""
    return httpx.Timeout(min(longest, max(15.0, until - monotonic())), connect=10.0)


class Client:
    def __init__(self, api_key: str | None) -> None:
        self._key = (api_key or "").strip()
        self._date: str | None = None  # the Date of loopling's last answer
        self._http = httpx.Client(
            transport=transport,
            timeout=httpx.Timeout(30.0, connect=10.0),
            follow_redirects=False,
            headers={"User-Agent": USER_AGENT},
        )

    def __enter__(self) -> Client:
        return self

    def __exit__(self, *_: object) -> None:
        self._http.close()

    # ── one request ──────────────────────────────────────────────────────

    def _call(
        self, method: str, path: str, *, auth: bool = True, timeout: httpx.Timeout | None = None, **request: Any
    ) -> tuple[int, dict[str, Any] | None, httpx.Headers]:
        headers = dict(request.pop("headers", {}))
        if auth:
            if not _KEY.fullmatch(self._key):
                raise BadKey  # Not left to httpx: its error repeats the header it can't send, key and all.
            headers["Authorization"] = f"Bearer {self._key}"
        try:
            answer = self._http.request(
                method, BASE_URL + path, headers=headers,
                timeout=timeout if timeout is not None else httpx.USE_CLIENT_DEFAULT, **request,
            )
        except (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout, httpx.ProxyError) as exc:
            raise NotSent(f"loopling could not be reached ({_why(exc)})") from None
        except httpx.HTTPError as exc:
            raise NoAnswer(f"no answer from loopling ({_why(exc)})") from None
        self._date = answer.headers.get("date")
        try:
            data = answer.json()
        except (ValueError, RecursionError):
            data = None
        return answer.status_code, data if isinstance(data, dict) else None, answer.headers

    def _read(self, path: str, reading: str, *, auth: bool = True) -> dict[str, Any]:
        """A GET whose 2xx body is the answer. `reading` names what it asks for, for the words of a refusal.

        An outage that passes is NoAnswer, also when it comes with loopling's own error body: a reader
        waits it out as it waits out a lost answer. Any other refusal is Refused.
        """
        status, data, _ = self._call("GET", path, auth=auth)
        if 200 <= status < 300 and data is not None:
            return data
        error = api_error(data)
        if error is None or status in PASSING:
            raise NoAnswer(f"loopling answered HTTP {status}" + (f": {sentence(error['message'])}" if error else ""))
        raise Refused(status, error, reading=reading)

    # ── the account and the models ───────────────────────────────────────

    def me(self) -> dict[str, Any]:
        return self._read("/me", "your account")

    def models(self) -> list[dict[str, Any]]:
        """The public model list. It needs no key, so none is sent."""
        data = self._read("/models", "its model list", auth=False)
        models = data.get("data")
        named = [m for m in models if isinstance(m, dict) and isinstance(m.get("id"), str)] if isinstance(models, list) else []
        if not named:
            raise NoAnswer("loopling's model list had no models in it")
        return named

    # ── pictures ─────────────────────────────────────────────────────────

    def upload(self, data: bytes, filename: str, content_type: str, *, until: float) -> str:
        """Put a picture in the account's files; the answer is its `file_…` id.

        An upload is free, and the same bytes give the same id, so a lost answer is simply sent again.
        """
        problem = ""
        for wait in (2.0, 5.0, None):
            try:
                status, body, headers = self._call(
                    "POST", "/files", files={"file": (filename, data, content_type)}, timeout=budget(until, 120.0),
                )
            except NoAnswer as exc:
                problem = str(exc)
            else:
                if 200 <= status < 300 and body and isinstance(body.get("id"), str):
                    return body["id"]
                error = api_error(body)
                if error is not None and status not in (409, 429, 500, 502, 503, 504):
                    raise Refused(status, error)
                problem = f"loopling answered HTTP {status}" + (f": {sentence(error['message'])}" if error else "")
                after = retry_after(headers, error)
                if wait is not None and after is not None:
                    wait = max(wait, min(after, 30.0))
            if wait is None or monotonic() + wait > until:
                break
            sleep(wait)
        raise NoAnswer(f"the picture {filename} could not be uploaded to loopling: {problem}")

    def fetch_dify_file(self, url: str, *, max_bytes: int, until: float) -> bytes:
        """A file the person gave Dify, read from the address Dify gives for it. No key goes with it."""
        return self._get_bytes(url, max_bytes=max_bytes, until=until, what="the file")

    # ── clips ────────────────────────────────────────────────────────────

    def submit(self, body: dict[str, Any], idempotency_key: str, *, until: float) -> dict[str, Any]:
        """Send one clip. Returns the accepted generation.

        Raises Refused when loopling answered that it will not make it, or NoAnswer when it was
        never reached: neither is ever billed. Every resend is the same body under the same
        Idempotency-Key, so loopling answers with the first clip instead of making a second one.

        Raises Unclear when a send got no clear answer and no clip came later: it may have been
        accepted. A refusal that follows is no word on it, because loopling refuses some requests
        before it looks the key up (an API key revoked meanwhile, a model just closed).
        """
        unclear = False
        problem = ""
        # loopling may take 60 s to read a picture's link before it answers. A send that hangs longer than
        # that leaves time for another.
        longest = min(120.0, max(70.0, (until - monotonic()) / 2))
        for wait in (*RESEND_WAITS, None):
            try:
                status, data, headers = self._call(
                    "POST", "/video/generations", json=body,
                    headers={"Idempotency-Key": idempotency_key}, timeout=budget(until, longest),
                )
            except NotSent as exc:
                if not unclear:
                    problem = f"{exc}. Nothing was sent, so nothing was billed."
            except NoAnswer as exc:
                unclear, problem = True, str(exc)
            else:
                if 200 <= status < 300 and data is not None and isinstance(data.get("id"), str) and data["id"]:
                    return data
                error = api_error(data)
                if error is None:
                    unclear, problem = True, f"loopling answered HTTP {status} without its own answer"
                elif status == 409 or (status >= 500 and status not in (502, 503)):
                    unclear, problem = True, f"loopling answered HTTP {status}: {sentence(error['message'])}"
                elif status == 429 or (unclear and status in PASSING):
                    # The same key goes again: a 429 stores nothing. A first one that asks for a long
                    # wait is a plain refusal; after an unclear send neither it nor an outage is one.
                    after = retry_after(headers, error)
                    if not unclear:
                        problem = describe_refusal(status, error)
                        if after is None or after > 30.0:
                            raise Refused(status, error)
                    if wait is not None:
                        wait = max(wait, min(after if after is not None else 5.0, 60.0))
                elif unclear:
                    problem = f"{problem.rstrip('.')}; sent again, it answered HTTP {status} {error.get('code')}: {sentence(error['message'])}"
                    break
                else:
                    raise Refused(status, error)
            if wait is None or monotonic() + wait > until:
                break
            sleep(wait)
        if unclear:
            raise Unclear(problem)
        raise NoAnswer(problem)

    def generation(self, generation_id: str) -> dict[str, Any]:
        data = self._read(generation_path(generation_id), "this clip")
        if not isinstance(data.get("status"), str):
            raise NoAnswer("loopling's answer had no status in it")
        return data

    def age(self, generation: dict[str, Any]) -> float:
        """How many seconds ago loopling accepted the clip it just answered with; 0 when it does not say.

        Both times are loopling's own: a Dify server's clock can be minutes off.
        """
        try:
            accepted = datetime.fromisoformat(generation["created_at"]).timestamp()
        except (KeyError, TypeError, ValueError, OverflowError, OSError):
            return 0.0
        try:
            now = parsedate_to_datetime(self._date or "").timestamp()
        except (TypeError, ValueError, OverflowError, OSError):
            now = wall()
        return max(0.0, now - accepted)

    def follow(self, generation: dict[str, Any], *, until: float) -> tuple[dict[str, Any], str | None]:
        """Read a generation until it ends or `until` passes. Never raises.

        Returns the last state read, and why the last read failed (None if it worked).
        """
        problem: str | None = None
        while generation.get("status") not in FINAL:
            left = until - monotonic()
            if left <= 0:
                break
            try:
                estimate = float(generation.get("estimated_seconds") or 0)
            except (TypeError, ValueError):
                estimate = 0.0
            sleep(min(max(POLL_SECONDS, estimate / 10), left))
            try:
                generation = self.generation(str(generation["id"]))
                problem = None
            except LooplingError as exc:
                problem = str(exc)
        return generation, problem

    def download(self, url: str, *, max_bytes: int, until: float) -> bytes:
        """The finished clip from its signed link. Refuses any host that is not loopling's."""
        if not is_result_link(url):
            raise NoAnswer("the clip's link does not point to loopling's storage, so it was not read")
        return self._get_bytes(url, max_bytes=max_bytes, until=until, what="the clip")

    def _get_bytes(self, url: str, *, max_bytes: int, until: float, what: str) -> bytes:
        left = until - monotonic()
        if left < 3:
            raise NoAnswer(f"no time was left in this call to read {what}")
        chunks: list[bytes] = []
        total = 0
        try:
            # No Authorization header: a signed link needs none, and the key never leaves loopling.ai.
            with self._http.stream("GET", url, timeout=httpx.Timeout(min(15.0, left), connect=min(10.0, left))) as answer:
                if answer.status_code != 200:
                    moved = ", a redirect, which this plugin does not follow" if answer.is_redirect else ""
                    raise NoAnswer(f"reading {what} answered HTTP {answer.status_code}{moved}")
                length = answer.headers.get("content-length")
                if length and length.isdigit() and int(length) > max_bytes:
                    raise TooLarge(f"{what} is {int(length) / 1e6:.1f} MB")
                for chunk in answer.iter_bytes():
                    total += len(chunk)
                    if total > max_bytes:
                        raise TooLarge(f"{what} is over {max_bytes / 1e6:.0f} MB")
                    if monotonic() > until:
                        raise NoAnswer(f"reading {what} took longer than this call may last")
                    chunks.append(chunk)
        except (httpx.HTTPError, httpx.InvalidURL) as exc:
            raise NoAnswer(f"reading {what} failed ({_why(exc)})") from None
        return b"".join(chunks)


def _why(exc: Exception) -> str:
    detail = " ".join(str(exc).split())[:160]
    return f"{type(exc).__name__}: {detail}" if detail else type(exc).__name__
