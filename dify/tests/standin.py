"""A stand-in for loopling's API, in the shapes its public docs give, for tests.

One class answers requests. The unit tests reach it through httpx's MockTransport and a
fake clock; `python -I tests/standin.py --serve ...` serves it over HTTP or HTTPS for a
real Dify, with control routes under /_standin/ to set up each case.

It holds what the tests need to prove: how many submits arrived, how many clips were
started and charged, under which Idempotency-Key, and whether the key ever reached the
storage host.
"""

from __future__ import annotations

import argparse
import copy
import hashlib
import hmac
import json
import math
import re
import ssl
import sys
import threading
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from email.parser import BytesParser
from email.policy import HTTP
from email.utils import formatdate
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

API_HOST = "loopling.ai"
STORAGE_HOST = "0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com"
GOOD_KEY = "lpl_test_good_0000000000000000"
EMPTY_KEY = "lpl_test_empty_000000000000000"
FIXTURES = Path(__file__).resolve().parent / "fixtures"
# A few bytes that stand for a clip in the unit tests; the server can serve a real MP4 instead.
FAKE_MP4 = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom" + b"\x00" * 4000
_SIGNING = b"standin-signing-secret"


class Dropped(Exception):
    """The answer is lost on the way back: the connection closes without a response."""


@dataclass
class Answer:
    status: int
    body: bytes = b""
    headers: dict[str, str] = field(default_factory=dict)

    @classmethod
    def json(cls, status: int, value: Any, **headers: str) -> Answer:
        return cls(status, json.dumps(value).encode(), {"Content-Type": "application/json", **headers})


@dataclass
class Generation:
    id: str
    api_key: str
    created: float
    request: dict[str, Any]
    render_seconds: float
    seed: int
    usd: float
    fail: dict[str, Any] | None = None
    read_fail_until: float = 0.0
    charged: bool = False
    status_override: str | None = None


class Clock:
    """A clock the tests move by hand: sleeping moves it."""

    def __init__(self, start: float = 1000.0) -> None:
        self.now = start
        self.slept: list[float] = []

    def monotonic(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.slept.append(seconds)
        self.now += max(0.0, seconds)


def _iso(epoch: float) -> str:
    return datetime.fromtimestamp(epoch, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


# How a read of a clip fails while it fails, each with loopling's own error body. "drop" sends no answer.
READ_FAILURES = {
    "403": ("permission_error", "tier_gated", "Video needs a paid plan or one completed top-up."),
    "500": ("server_error", "internal_error", "Something failed on loopling's side."),
    "502": ("provider_error", "provider_error", "The provider did not answer."),
    "503": ("server_error", "rate_limiter_unavailable", "Request admission is temporarily unavailable. Retry in a few seconds."),
    "504": ("server_error", "timeout", "The answer took too long."),
}


def _error(status: int, type_: str, code: str, message: str, **extra: Any) -> Answer:
    body = {"error": {"type": type_, "code": code, "message": message, **extra, "request_id": f"req_{uuid.uuid4().hex[:12]}"}}
    headers = {}
    if "retry_after_seconds" in extra:
        headers["Retry-After"] = str(extra["retry_after_seconds"])
    if status == 401:
        headers["WWW-Authenticate"] = "Bearer"
    return Answer.json(status, body, **headers)


def _bad(code: str, message: str, param: str | None = None) -> Answer:
    extra = {"param": param} if param else {}
    return _error(400, "invalid_request_error", code, message, **extra)


class StandIn:
    def __init__(self, models: list[dict[str, Any]] | None = None, clock: Any = None, *, mp4: bytes = FAKE_MP4,
                 storage_origin: str | None = None) -> None:
        self.clock = clock or time
        self.lock = threading.RLock()
        self.models = models if models is not None else json.loads((FIXTURES / "models.json").read_text())["data"]
        self.mp4 = mp4
        self.storage_origin = storage_origin or f"https://{STORAGE_HOST}"
        self.reset()

    # ── state ────────────────────────────────────────────────────────────

    def reset(self) -> None:
        with self.lock:
            self.balances = {GOOD_KEY: 50.0, EMPTY_KEY: 0.0}
            self.files: dict[str, tuple[bytes, str]] = {}
            self.generations: dict[str, Generation] = {}
            self.idempotency: dict[tuple[str, str], tuple[str, str]] = {}
            self.log: list[dict[str, Any]] = []
            self.scenario: dict[str, Any] = {
                "render_seconds": 12.0,
                "lose_submit_answers": 0,   # accept the clip, then lose the answer this many times
                "submit_errors": [],        # answer these statuses first, accepting nothing; 200 takes that one as usual
                "read_failure": None,       # how reads fail while they do: a key of READ_FAILURES, or "drop" (None is "500")
                "fail_reads_for": 0.0,      # each new clip's reads fail for this many seconds
                "fail_downloads": 0,        # this many downloads answer 403
                "report_size": None,        # size_bytes to report on a finished clip
                "models_down": False,       # /v1/models answers 503
                "files_down": False,        # /v1/files answers 503
                "result_host": None,        # put finished clips on this origin instead
            }

    def stats(self) -> dict[str, Any]:
        with self.lock:
            submits = [e for e in self.log if e["route"] == "submit"]
            return {
                "submits": len(submits),
                "generations": len(self.generations),
                "charged": sum(1 for g in self.generations.values() if g.charged),
                "charged_usd": round(sum(g.usd for g in self.generations.values() if g.charged), 2),
                "idempotency_keys": sorted({e["idempotency_key"] for e in submits if e.get("idempotency_key")}),
                "reads": sum(1 for e in self.log if e["route"] == "read"),
                "uploads": sum(1 for e in self.log if e["route"] == "upload"),
                "downloads": sum(1 for e in self.log if e["route"] == "download"),
                "storage_requests_with_authorization": sum(
                    1 for e in self.log if e["route"] == "download" and e.get("authorization")
                ),
                "model_reads": sum(1 for e in self.log if e["route"] == "models"),
                "model_reads_with_authorization": sum(
                    1 for e in self.log if e["route"] == "models" and e.get("authorization")
                ),
            }

    def set(self, **values: Any) -> None:
        with self.lock:
            unknown = set(values) - set(self.scenario)
            if unknown:
                raise KeyError(f"unknown scenario keys: {sorted(unknown)}")
            self.scenario.update(values)

    def bodies(self) -> list[dict[str, Any]]:
        return [e["body"] for e in self.log if e["route"] == "submit" and isinstance(e.get("body"), dict)]

    def now(self) -> float:
        return self.clock.monotonic() if hasattr(self.clock, "monotonic") else time.monotonic()

    def wall(self) -> float:
        # Times in answers are wall-clock times; under a fake clock they are made from it.
        return 1_766_000_000.0 + self.now() if hasattr(self.clock, "now") else time.time()

    # ── routing ──────────────────────────────────────────────────────────

    def handle(self, method: str, url: str, headers: dict[str, str], body: bytes) -> Answer:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        path = parts.path
        lower = {k.lower(): v for k, v in headers.items()}
        with self.lock:
            if host == STORAGE_HOST or (self.scenario["result_host"] and host == urlsplit(self.scenario["result_host"]).hostname):
                return self._download(path, parts.query, lower)
            if not path.startswith("/v1/"):
                return _error(404, "not_found_error", "not_found", "Unknown route.")
            route = path[len("/v1"):]
            if method == "GET" and route == "/models":
                self.log.append({"route": "models", "authorization": "authorization" in lower})
                if self.scenario["models_down"]:
                    return _error(503, "server_error", "rate_limiter_unavailable", "Try again shortly.", retry_after_seconds=5)
                return Answer.json(200, {"object": "list", "data": copy.deepcopy(self.models)})
            key = self._key(lower)
            if key is None:
                return _error(401, "authentication_error", "invalid_api_key", "The API key is invalid, revoked or expired.")
            if method == "GET" and route == "/me":
                return Answer.json(200, self._me(key))
            if method == "POST" and route == "/files":
                return self._upload(key, lower, body)
            if method == "POST" and route == "/video/generations":
                return self._submit(key, lower, body)
            match = re.fullmatch(r"/video/generations/([^/]+)", route)
            if method == "GET" and match:
                return self._read(key, match.group(1))
            return _error(404, "not_found_error", "not_found", "Unknown route.")

    def _key(self, headers: dict[str, str]) -> str | None:
        auth = headers.get("authorization", "")
        if not auth.startswith("Bearer "):
            return None
        key = auth[len("Bearer "):].strip()
        return key if key in self.balances else None

    def _me(self, key: str) -> dict[str, Any]:
        balance = self.balances[key]
        return {
            "object": "account",
            "user_id": "user_standin",
            "key": {"id": "key_standin", "prefix": key[:8], "name": "stand-in", "ink_limit": None, "ink_charged": 0, "ink_reserved": 0},
            "ink": {"balance": round(balance * 100), "period_grant_remaining": 0, "payg_balance": round(balance * 100),
                    "usd_payg_equivalent": balance},
            "volume_tier": None,
            "studio_credit": None,
        }

    # ── files ────────────────────────────────────────────────────────────

    def _upload(self, key: str, headers: dict[str, str], body: bytes) -> Answer:
        self.log.append({"route": "upload"})
        if self.scenario["files_down"]:
            return _error(503, "provider_error", "provider_unavailable", "Uploads are paused for a moment.", retry_after_seconds=5)
        content_type = headers.get("content-type", "")
        if not content_type.startswith("multipart/form-data"):
            return _bad("invalid_multipart", "Send the file as multipart/form-data in the field file.")
        message = BytesParser(policy=HTTP).parsebytes(f"Content-Type: {content_type}\r\n\r\n".encode() + body)
        parts = [p for p in message.iter_parts() if p.get_param("name", header="content-disposition") == "file"]
        if len(parts) != 1:
            return _bad("missing_file", "Send one file in the field file.", "file")
        data = parts[0].get_payload(decode=True) or b""
        if not data:
            return _bad("empty_file", "The file is empty.", "file")
        mime = parts[0].get_content_type()
        if mime not in ("image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"):
            return _bad("unsupported_file", "That file type is not taken.", "file")
        digest = hashlib.sha256(key.encode() + data).hexdigest()
        file_id = f"file_{digest[:32]}"
        self.files[file_id] = (data, mime)
        now = self.wall()
        return Answer.json(201, {
            "id": file_id, "object": "file", "kind": "image", "content_type": mime, "bytes": len(data),
            "filename": parts[0].get_filename(), "sha256": hashlib.sha256(data).hexdigest(),
            "created_at": _iso(now), "expires_at": _iso(now + 7 * 86400),
        })

    # ── clips ────────────────────────────────────────────────────────────

    def _model(self, model_id: str) -> dict[str, Any] | None:
        return next((m for m in self.models if m.get("id") == model_id), None)

    def _validate(self, body: dict[str, Any]) -> tuple[dict[str, Any] | None, Answer | None]:
        model = self._model(str(body.get("model")))
        if model is None:
            return None, _bad("unknown_model", "model isn't a listed ID.", "model")
        c = model.get("constraints", {})
        resolution = body.get("resolution", "720p")
        if resolution not in c.get("resolutions", []):
            return None, _bad("unsupported_resolution", "The model doesn't offer that resolution.", "resolution")
        duration = body.get("duration", 5)
        span = c.get("duration_seconds", {})
        if not isinstance(duration, int) or not span.get("min", 0) <= duration <= span.get("max", 10**6):
            return None, _bad("invalid_duration", "duration isn't a whole number in the model's range.", "duration")
        if "first_frame_url" in body and "reference_image_urls" in body:
            return None, _bad("conflicting_references", "Start from frames or from references, not both.", "reference_image_urls")
        for name, value in [("first_frame_url", body.get("first_frame_url"))] + [
            (f"reference_image_urls[{i}]", v) for i, v in enumerate(body.get("reference_image_urls") or [])
        ]:
            if value is None:
                continue
            if isinstance(value, str) and value.startswith("file_"):
                if value not in self.files:
                    return None, _bad("file_not_found", "No file of this account has that id.", name)
            elif not (isinstance(value, str) and value.startswith(("http://", "https://"))):
                return None, _bad("invalid_url", "A URL isn't http:// or https://.", name)
            elif "unreachable" in value:
                return None, _bad("reference_unreachable", f"{name} couldn't be downloaded: its host answered 404.", name)
        return model, None

    def _price(self, model: dict[str, Any], body: dict[str, Any]) -> float:
        per_second = model["pricing"]["usd_payg_per_second"][body.get("resolution", "720p")]
        return math.ceil(round(per_second * body.get("duration", 5) * 100, 6)) / 100

    def _submit(self, key: str, headers: dict[str, str], raw: bytes) -> Answer:
        idem = headers.get("idempotency-key")
        try:
            body = json.loads(raw or b"null")
        except ValueError:
            body = None
        self.log.append({"route": "submit", "idempotency_key": idem, "body": body})
        status = self.scenario["submit_errors"].pop(0) if self.scenario["submit_errors"] else 200
        if status != 200:
            if status in (500, 504):
                return _error(status, *READ_FAILURES[str(status)])
            if status == 401:  # answered before the key is looked up, as for one revoked meanwhile
                return _error(401, "authentication_error", "invalid_api_key", "The API key is invalid, revoked or expired.")
            if status == 409:
                return _error(409, "invalid_request_error", "idempotency_conflict", "A submit under this key can't be read yet.")
            if status == 429:
                return _error(429, "rate_limit_error", "rate_limit_exceeded", "Too many requests.", retry_after_seconds=3)
            if status == 4290:
                return _error(429, "rate_limit_error", "concurrency_limit", "Too many clips at once.", retry_after_seconds=120)
            if status == 503:
                return _error(503, "provider_error", "provider_unavailable", "The model is busy right now; retry in a moment.",
                              reason="capacity", retryable=True, retry_after_seconds=30)
            if status == 5030:  # answered before the key is looked up, so also for a key that has a clip
                return _error(503, *READ_FAILURES["503"], retry_after_seconds=5)
            if status == 502:
                return Answer(502, b"<html><body>Bad gateway</body></html>", {"Content-Type": "text/html"})
            raise Dropped()
        if not isinstance(body, dict):
            return _bad("invalid_json", "The body isn't valid JSON.")
        if idem is not None and not re.fullmatch(r"[A-Za-z0-9._:-]{1,128}", idem):
            return _bad("invalid_idempotency_key", "Idempotency-Key must be 1-128 letters, digits, '.', '_', ':' or '-'.")
        fingerprint = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()
        if idem and (key, idem) in self.idempotency:
            gen_id, seen = self.idempotency[(key, idem)]
            if seen != fingerprint:
                return _error(409, "invalid_request_error", "idempotency_conflict", "This Idempotency-Key belongs to a different request.")
            return self._maybe_lose(Answer.json(202, self._view(self.generations[gen_id]), **{"Idempotent-Replayed": "true"}))
        model, refusal = self._validate(body)
        if refusal:
            return refusal
        usd = self._price(model, body)
        prompt = str(body.get("prompt") or "")
        if self.balances[key] < usd:
            available = max(0.0, self.balances[key])
            return _error(
                402, "insufficient_ink_error", "insufficient_ink",
                f"This request needs ${usd:.2f} but only ${available:.2f} is available. "
                "Add funds at https://loopling.ai/developers/billing and retry.",
                needed_usd=usd, available_usd=available, top_up_url="https://loopling.ai/developers/billing?add=30",
            )
        render = float(self.scenario["render_seconds"])
        if "[slow]" in prompt:
            render = 300.0
        fail = None
        if "[fail]" in prompt:
            fail = {"code": "generation_failed", "message": "The render did not finish. Nothing was charged; retry with a new Idempotency-Key.",
                    "reason": "render_failed", "retryable": True, "retry_after_seconds": 0}
        generation = Generation(
            id=f"vgen_{uuid.uuid4().hex[:24]}", api_key=key, created=self.now(),
            request={**body, "aspect_ratio": body.get("aspect_ratio") or ("adaptive" if "first_frame_url" in body else "16:9")},
            render_seconds=render, seed=int(fingerprint[:7], 16), usd=usd, fail=fail,
            read_fail_until=self.now() + float(self.scenario["fail_reads_for"]) + (120.0 if "[readfail]" in prompt else 0.0),
        )
        if "[reject]" in prompt:
            generation.fail = {"code": "content_rejected", "message": "The content check rejected the prompt.",
                               "param": "prompt", "reason": "content_policy", "retryable": False}
            generation.status_override = "failed"
        self.generations[generation.id] = generation
        if idem:
            self.idempotency[(key, idem)] = (generation.id, fingerprint)
        # loopling holds the price now and settles it when the clip ends; the stand-in only settles.
        if generation.status_override == "failed":
            return _error(422, "invalid_request_error", "content_rejected", generation.fail["message"],
                          param="prompt", reason="content_policy", retryable=False)
        return self._maybe_lose(Answer.json(202, self._view(generation)))

    def _maybe_lose(self, answer: Answer) -> Answer:
        if self.scenario["lose_submit_answers"] > 0:
            self.scenario["lose_submit_answers"] -= 1
            raise Dropped()
        return answer

    def _status(self, g: Generation) -> str:
        if g.status_override:
            return g.status_override
        age = self.now() - g.created
        if age < 2:
            return "queued"
        if age < g.render_seconds:
            return "running"
        return "failed" if g.fail else "succeeded"

    def _view(self, g: Generation) -> dict[str, Any]:
        status = self._status(g)
        created = self.wall() - (self.now() - g.created)
        view: dict[str, Any] = {
            "id": g.id, "object": "video.generation", "status": status, "model": g.request.get("model"),
            "created_at": _iso(created), "seed": g.seed,
            "ink_reserved": round(g.usd * 100), "usd_payg_reserved": g.usd, "request": g.request,
        }
        if status in ("queued", "running"):
            view.update({
                "estimated_seconds": round(g.render_seconds), "estimated_seconds_p90": round(g.render_seconds * 1.5),
                "estimated_completion_at": _iso(created + g.render_seconds),
                "deadline_at": _iso(created + 3600), "running_late": False,
            })
            if status == "running":
                view["progress"] = min(99, int(100 * (self.now() - g.created) / max(g.render_seconds, 1)))
            return view
        view["completed_at"] = _iso(created + g.render_seconds)
        if status == "failed":
            view.update({"ink_charged": 0, "usd_payg_charged": 0, "error": g.fail})
            return view
        if not g.charged:
            g.charged = True
            self.balances[g.api_key] -= g.usd
        expires = self.wall() + 7 * 86400
        origin = self.scenario["result_host"] or self.storage_origin
        path = f"/media/users/u1/{g.id}"
        signature = hmac.new(_SIGNING, path.encode(), hashlib.sha256).hexdigest()
        view.update({
            "ink_charged": round(g.usd * 100), "usd_payg_charged": g.usd,
            "video": {
                "url": f"{origin}{path}?X-Amz-Expires=604800&X-Amz-Signature={signature}",
                "expires_at": _iso(expires), "content_type": "video/mp4",
                "duration_seconds": g.request.get("duration"), "input_video_seconds": 0,
                "billed_seconds": g.request.get("duration"), "resolution": g.request.get("resolution"),
                "aspect_ratio": g.request.get("aspect_ratio"),
                "size_bytes": self.scenario["report_size"] or len(self.mp4),
            },
        })
        return view

    def _read(self, key: str, gen_id: str) -> Answer:
        self.log.append({"route": "read"})
        g = self.generations.get(gen_id)
        if g is None or g.api_key != key:
            return _error(404, "not_found_error", "generation_not_found", "No generation with that ID on your account.")
        if self.now() < g.read_fail_until:
            kind = self.scenario["read_failure"] or "500"
            if kind == "drop":
                raise Dropped()
            return _error(int(kind), *READ_FAILURES[kind])
        return Answer.json(200, self._view(g))

    def _download(self, path: str, query: str, headers: dict[str, str]) -> Answer:
        self.log.append({"route": "download", "authorization": "authorization" in headers})
        if self.scenario["fail_downloads"] > 0:
            self.scenario["fail_downloads"] -= 1
            return Answer(403, b"<Error><Code>AccessDenied</Code></Error>", {"Content-Type": "application/xml"})
        signature = (parse_qs(query).get("X-Amz-Signature") or [""])[0]
        expected = hmac.new(_SIGNING, path.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(signature, expected):
            return Answer(403, b"<Error><Code>SignatureDoesNotMatch</Code></Error>", {"Content-Type": "application/xml"})
        return Answer(200, self.mp4, {"Content-Type": "video/mp4", "Content-Length": str(len(self.mp4))})

    # ── control (served under /_standin/) ────────────────────────────────

    def control(self, method: str, path: str, body: bytes) -> Answer:
        if method == "GET" and path == "/_standin/stats":
            return Answer.json(200, self.stats())
        if method == "GET" and path == "/_standin/bodies":
            return Answer.json(200, self.bodies())
        if method == "POST" and path == "/_standin/reset":
            self.reset()
            return Answer.json(200, {"ok": True})
        if method == "POST" and path == "/_standin/scenario":
            try:
                self.set(**json.loads(body or b"{}"))
            except (KeyError, ValueError, TypeError) as exc:
                return Answer.json(400, {"error": str(exc)})
            return Answer.json(200, self.scenario)
        if method == "POST" and path == "/_standin/balance":
            values = json.loads(body or b"{}")
            self.balances.update({k: float(v) for k, v in values.items()})
            return Answer.json(200, {"ok": True})
        return Answer.json(404, {"error": "unknown control route"})


# ── httpx, for the unit tests ────────────────────────────────────────────

def httpx_handler(standin: StandIn, extra: Any = None):
    """A MockTransport handler. `extra(request)` may answer other hosts (a Dify file server)."""
    import httpx

    def handler(request: httpx.Request) -> httpx.Response:
        if extra is not None:
            answer = extra(request)
            if answer is not None:
                return answer
        try:
            answer = standin.handle(request.method, str(request.url), dict(request.headers), request.read())
        except Dropped:
            raise httpx.ReadError("connection closed without an answer", request=request) from None
        return httpx.Response(answer.status, content=answer.body,
                              headers={"Date": formatdate(standin.wall(), usegmt=True)} | answer.headers)

    return handler


# ── a real server, for a real Dify ───────────────────────────────────────

def serve(standin: StandIn, host: str, port: int, cert: str | None, key: str | None) -> None:
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def _go(self) -> None:
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length) if length else b""
            path = urlsplit(self.path).path
            if path.startswith("/_standin/"):
                answer = standin.control(self.command, path, body)
            else:
                host_header = (self.headers.get("Host") or API_HOST).split(":")[0]
                url = f"https://{host_header}{self.path}"
                try:
                    answer = standin.handle(self.command, url, dict(self.headers.items()), body)
                except Dropped:
                    self.close_connection = True
                    self.connection.shutdown(2)
                    return
            self.send_response(answer.status)
            for name, value in answer.headers.items():
                self.send_header(name, value)
            if "Content-Length" not in answer.headers:
                self.send_header("Content-Length", str(len(answer.body)))
            self.end_headers()
            self.wfile.write(answer.body)

        do_GET = do_POST = do_DELETE = _go

        def log_message(self, fmt: str, *args: Any) -> None:
            sys.stderr.write(f"{datetime.now(timezone.utc):%H:%M:%S} {self.command} {self.headers.get('Host')}{self.path.split('?')[0]} {args[1] if len(args) > 1 else ''}\n")

    server = ThreadingHTTPServer((host, port), Handler)
    if cert and key:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cert, key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
    print(f"stand-in on {'https' if cert else 'http'}://{host}:{port}", flush=True)
    server.serve_forever()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serve", default="127.0.0.1:8792", help="host:port to listen on")
    parser.add_argument("--cert", help="TLS certificate (PEM) for loopling.ai and the storage host")
    parser.add_argument("--key", help="TLS private key (PEM)")
    parser.add_argument("--models", help="a /v1/models JSON file to serve instead of the fixture")
    parser.add_argument("--mp4", help="a real MP4 to serve as every finished clip")
    parser.add_argument("--storage-origin", help="origin for result links, e.g. https://<32 hex>.r2.cloudflarestorage.com")
    args = parser.parse_args()
    models = json.loads(Path(args.models).read_text())["data"] if args.models else None
    mp4 = Path(args.mp4).read_bytes() if args.mp4 else FAKE_MP4
    host, _, port = args.serve.rpartition(":")
    serve(StandIn(models, mp4=mp4, storage_origin=args.storage_origin), host or "127.0.0.1", int(port), args.cert, args.key)


if __name__ == "__main__":
    main()
