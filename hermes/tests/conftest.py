"""An in-memory loopling API for the plugin, with answers in the shape the real one gives."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from hermes_sdk import HttpError, HttpResponse
from hermes_sdk.testing import FakeSecrets, FakeServices, FakeState

ROOT = Path(__file__).resolve().parent.parent
API = "https://loopling.ai/v1"
KEY = "test-key-not-real"
LINK = "https://media.loopling.example/clip.mp4?sig=abc"

QUEUED = {
    "id": "vgen_1", "object": "video.generation", "status": "queued", "model": "seedance-2.5-flash",
    "created_at": "2026-12-23T08:00:00.000Z", "ink_reserved": 59, "usd_payg_reserved": 0.59, "seed": 1830472915,
    "estimated_seconds": 138, "deadline_at": "2026-12-23T08:30:00.000Z", "running_late": False,
}
RUNNING = {**QUEUED, "status": "running", "progress": 40}
DONE = {
    **{name: value for name, value in QUEUED.items() if name not in ("deadline_at", "running_late")},
    "status": "succeeded", "completed_at": "2026-12-23T08:02:18.000Z", "ink_charged": 59, "usd_payg_charged": 0.59,
    "video": {
        "url": LINK, "expires_at": "2026-12-30T08:02:18.000Z", "content_type": "video/mp4", "duration_seconds": 5,
        "input_video_seconds": 0, "billed_seconds": 5, "resolution": "720p", "aspect_ratio": "16:9",
    },
}
FAILED = {
    **QUEUED, "status": "failed", "ink_charged": 0, "usd_payg_charged": 0,
    "error": {"code": "provider_failed", "message": "The provider didn't finish the render.", "retryable": True},
}


def answer(status: int, body: object) -> HttpResponse:
    raw = body.encode() if isinstance(body, str) else json.dumps(body).encode()
    return HttpResponse(status, {}, raw)


def refusal(status: int, kind: str, code: str, message: str) -> HttpResponse:
    return answer(status, {"error": {"type": kind, "code": code, "message": message, "request_id": "req_1"}})


def lost() -> HttpError:
    return HttpError("The request failed (ReadTimeout)", "failed")


UNCLEAR = {
    "lost connection": lost(),
    "gateway page": answer(502, "<html>502 Bad Gateway</html>"),
    "gateway json": answer(503, {"error": {"code": 503, "message": "Service Unavailable"}}),
    "server error": refusal(500, "server_error", "internal_error", "Something went wrong"),
    "same key in flight": refusal(409, "invalid_request_error", "idempotency_conflict", "Retry it in a moment."),
}


class Loopling:
    """Plays queued answers for submits, polls and downloads, and records every request."""

    def __init__(self) -> None:
        self.models: object = {"object": "list", "data": []}
        self.uploads: list[object] = []  # Answers to give instead of an id, one for each of the next uploads.
        self.submits: list[object] = [answer(202, QUEUED)]
        self.polls: list[object] = [answer(200, DONE)]
        self.downloads: list[object] = ["/cache/clip.mp4"]
        self.requests: list[SimpleNamespace] = []
        self.downloaded: list[str] = []
        self.on_upload = self.on_submit = self.on_poll = lambda: None
        self.api_key = KEY

    @staticmethod
    def _next(queue: list[object]) -> object:
        item = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(item, Exception):
            raise item
        return item

    def request(self, method, url, *, headers=None, json=None, content=None, auth=None, timeout=30.0):
        assert url.startswith(API + "/") and auth is None
        seen = SimpleNamespace(method=method, path=url.removeprefix(API), headers=dict(headers or {}), json=json, content=content)
        self.requests.append(seen)
        if seen.path == "/models":
            return self.models if isinstance(self.models, HttpResponse) else answer(200, self.models)
        assert seen.headers["Authorization"] == f"Bearer {self.api_key}"
        if seen.path == "/files":
            self.on_upload()
            if self.uploads:
                return self._next([self.uploads.pop(0)])
            # A new id each time, also for the same image: the plugin must know an image by what is in it.
            return answer(201, {"id": f"file_{len(self.of('/files'))}", "object": "file", "kind": "image"})
        if seen.path == "/video/generations":
            self.on_submit()
            return self._next(self.submits)
        assert (method, seen.path) == ("GET", "/video/generations/vgen_1")
        self.on_poll()
        return self._next(self.polls)

    def cache(self, kind: str, url: str) -> str:
        assert kind == "video"
        self.downloaded.append(url)
        return self._next(self.downloads)

    def of(self, path: str) -> list[SimpleNamespace]:
        return [request for request in self.requests if request.path == path]

    @property
    def keys(self) -> list[str]:
        return [request.headers["Idempotency-Key"] for request in self.of("/video/generations")]


@pytest.fixture(scope="session")
def package():
    spec = importlib.util.spec_from_file_location("hermes_loopling", ROOT / "__init__.py", submodule_search_locations=[str(ROOT)])
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def clock(package, monkeypatch):
    """Time that passes only when the plugin sleeps."""
    now = SimpleNamespace(value=1000.0, stop=False)

    def sleep(seconds: float) -> None:
        now.value += seconds

    fake = SimpleNamespace(monotonic=lambda: now.value, sleep=sleep)
    monkeypatch.setattr(sys.modules["hermes_loopling.client"], "time", fake)
    monkeypatch.setattr(sys.modules["hermes_loopling.catalog"], "time", fake)
    for module in ("client", "provider"):
        monkeypatch.setattr(sys.modules[f"hermes_loopling.{module}"], "interrupted", lambda: now.stop)
    return now


@pytest.fixture
def api() -> Loopling:
    return Loopling()


@pytest.fixture
def state() -> FakeState:
    return FakeState()


@pytest.fixture
def start(package, api, state, clock):
    """Build the provider as Hermes does. Calling it again is a restart with the same stored state."""
    held = []

    def build(key: str = KEY):
        secrets = FakeSecrets({"LOOPLING_API_KEY": key} if key else {}, declared={"LOOPLING_API_KEY"})
        services = FakeServices(http=api, media=api, state=state, secrets=secrets)
        held.append(services)
        (factory,) = package.plugin.provider_factories
        return factory(services.to_services())

    return build
