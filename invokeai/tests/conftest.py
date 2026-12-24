"""An in-memory loopling API for the node, with answers in the shape the real one gives, and InvokeAI's side of a run."""

from __future__ import annotations

import importlib.util
import io
import json
import logging
import sys
from pathlib import Path
from types import SimpleNamespace

import PIL.Image
import PIL.PngImagePlugin
import pytest
import requests

import invokeai.app.invocations.baseinvocation  # noqa: F401  The pack loads its node only where InvokeAI is running.
from invokeai.app.services.video_records.video_records_common import VideoRecordNotFoundException

ROOT = Path(__file__).resolve().parents[2]
API = "https://loopling.ai/v1"
KEY = "test-key-not-real"
LINK = "https://media.loopling.example/clip.mp4?sig=abc"
CLIP = b"\x00\x00\x00\x18ftypmp42 not really"

QUEUED = {
    "id": "vgen_1", "object": "video.generation", "status": "queued", "model": "seedance-2.5-flash",
    "created_at": "2026-12-24T08:00:00.000Z", "ink_reserved": 59, "usd_payg_reserved": 0.59, "seed": 1830472915,
    "estimated_seconds": 138, "deadline_at": "2026-12-24T08:30:00.000Z", "running_late": False,
}
RUNNING = {**QUEUED, "status": "running", "progress": 40}
DONE = {
    **{name: value for name, value in QUEUED.items() if name not in ("deadline_at", "running_late")},
    "status": "succeeded", "completed_at": "2026-12-24T08:02:18.000Z", "ink_charged": 59, "usd_payg_charged": 0.59,
    "video": {
        "url": LINK, "expires_at": "2026-12-31T08:02:18.000Z", "content_type": "video/mp4", "duration_seconds": 5,
        "input_video_seconds": 0, "billed_seconds": 5, "resolution": "720p", "aspect_ratio": "16:9",
    },
}
FAILED = {
    **QUEUED, "status": "failed", "ink_charged": 0, "usd_payg_charged": 0,
    "error": {"code": "provider_failed", "message": "The provider didn't finish the render", "retryable": True},
}


def answer(status: int, body: object) -> requests.Response:
    made = requests.Response()
    made.status_code = status
    made.raw = io.BytesIO(body if isinstance(body, bytes) else body.encode() if isinstance(body, str) else json.dumps(body).encode())
    return made


def elsewhere() -> requests.Response:
    made = answer(302, "")
    made.headers["Location"] = "https://elsewhere.example/v1"
    return made


def refusal(status: int, kind: str, code: str, message: str, **more: object) -> requests.Response:
    return answer(status, {"error": {"type": kind, "code": code, "message": message, "request_id": "req_1", **more}})


UNCLEAR = {
    "lost connection": lambda: requests.ConnectionError(f"no answer to a request with {KEY}"),
    "gateway page": lambda: answer(502, "<html>502 Bad Gateway</html>"),
    "gateway json": lambda: answer(503, {"error": {"code": 503, "message": "Service Unavailable"}}),
    "redirect": elsewhere,
    "server error": lambda: refusal(500, "server_error", "internal_error", "Something went wrong"),
    "same key in flight": lambda: refusal(409, "invalid_request_error", "idempotency_conflict", "Retry it in a moment."),
}


class Loopling:
    """Plays queued answers and records every request as it would leave the machine. The last answer of a queue repeats."""

    def __init__(self) -> None:
        self.models = lambda: answer(200, json.loads((ROOT / "invokeai" / "models.json").read_text()))
        self.uploads = [lambda: answer(201, {"id": f"file_{len(self.of('/files'))}", "object": "file", "kind": "image"})]
        self.submits = [lambda: answer(202, QUEUED)]
        self.polls = [lambda: answer(200, DONE)]
        self.cancels = [lambda: answer(200, {**QUEUED, "status": "cancelled", "ink_charged": 0})]
        self.downloads = [lambda: answer(200, CLIP)]
        self.requests: list[requests.PreparedRequest] = []
        self.record: Path | None = None
        """The node's record of its clips. Every request for a clip must find itself in it."""

    def send(self, adapter: object, request: requests.PreparedRequest, **options: object) -> requests.Response:
        self.requests.append(request)
        if request.url == LINK:
            queue = self.downloads
        else:
            assert request.url.startswith(API + "/")
            path = request.url.removeprefix(API)
            if path == "/models":
                assert "Authorization" not in request.headers
                queue = [self.models]
            elif path == "/files":
                queue = self.uploads
            else:
                if path == "/video/generations" and self.record:
                    assert request.headers["Idempotency-Key"] in self.record.read_text()
                queue = {
                    "POST /video/generations": self.submits,
                    "GET /video/generations/vgen_1": self.polls,
                    "POST /video/generations/vgen_1/cancel": self.cancels,
                }[f"{request.method} {path}"]
        made = (queue.pop(0) if len(queue) > 1 else queue[0])()
        if isinstance(made, Exception):
            raise made
        made.request, made.url = request, request.url
        return made

    def of(self, path: str) -> list[requests.PreparedRequest]:
        return [request for request in self.requests if request.url == API + path]

    @property
    def bodies(self) -> list[dict]:
        return [json.loads(request.body) for request in self.of("/video/generations")]

    @property
    def keys(self) -> list[str]:
        return [request.headers["Idempotency-Key"] for request in self.of("/video/generations")]


def use(monkeypatch: pytest.MonkeyPatch, api: Loopling) -> None:
    monkeypatch.setattr(requests.adapters.HTTPAdapter, "send", lambda adapter, request, **options: api.send(adapter, request, **options))


@pytest.fixture(scope="session")
def pack():
    """The pack, loaded the way InvokeAI loads one: by its folder's name, from its top level __init__.py."""
    with pytest.MonkeyPatch.context() as patch:
        use(patch, Loopling())
        spec = importlib.util.spec_from_file_location("loopling-plugins", ROOT / "__init__.py")
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
    return SimpleNamespace(**{
        name: sys.modules[f"loopling-plugins.invokeai.{name}"] for name in ("client", "clips", "models", "loopling_video")
    })


@pytest.fixture
def api(pack, monkeypatch) -> Loopling:
    made = Loopling()
    use(monkeypatch, made)
    monkeypatch.setattr(pack.loopling_video, "MODELS", pack.models.ModelList())
    return made


@pytest.fixture
def clock(pack, monkeypatch):
    """Time that passes only when the node waits."""
    now = SimpleNamespace(value=1000.0)

    def sleep(seconds: float) -> None:
        now.value += seconds

    fake = SimpleNamespace(monotonic=lambda: now.value, sleep=sleep)
    monkeypatch.setattr(pack.client, "time", fake)
    monkeypatch.setattr(pack.models, "time", fake)
    return now


class Run:
    """What InvokeAI hands to a node, and what the node did with it."""

    def __init__(self) -> None:
        self.canceled = False
        self.pictures: dict[str, PIL.Image.Image] = {}
        self.progress: list[tuple[str, float | None]] = []
        self.saved: list[SimpleNamespace] = []
        self.gallery: dict[str, SimpleNamespace] = {}
        self.images = SimpleNamespace(get_pil=lambda name, mode: self.pictures[name].convert(mode))
        self.videos = SimpleNamespace(save=self._save, get_dto=self._get_dto)
        self.util = SimpleNamespace(
            is_canceled=lambda: self.canceled, signal_progress=lambda message, percentage=None: self.progress.append((message, percentage))
        )
        self.logger = logging.getLogger("InvokeAI")
        self._data = SimpleNamespace(queue_item=SimpleNamespace(user_id="system"))

    def _save(self, source_path: Path, **details: object) -> SimpleNamespace:
        self.saved.append(SimpleNamespace(bytes=source_path.read_bytes(), intermediate=self.node.is_intermediate, **details))
        details.pop("metadata")
        name = f"clip{len(self.saved)}.mp4"
        self.gallery[name] = SimpleNamespace(video_name=name, **details)
        return self.gallery[name]

    def _get_dto(self, name: str) -> SimpleNamespace:
        if name not in self.gallery:
            raise VideoRecordNotFoundException
        return self.gallery[name]


@pytest.fixture
def run() -> Run:
    return Run()


@pytest.fixture
def folder(pack, api, tmp_path, monkeypatch) -> Path:
    """Stands in for the pack's folder, where the key file and the record of clips are."""
    monkeypatch.setattr(pack.loopling_video, "KEY_FILE", tmp_path / "api_key.txt")
    monkeypatch.setattr(pack.loopling_video, "CLIPS", pack.clips.Clips(tmp_path / "clips.json"))
    monkeypatch.setenv("LOOPLING_API_KEY", KEY)
    api.record = tmp_path / "clips.json"
    return tmp_path


@pytest.fixture
def make(pack, api, clock, folder, run, monkeypatch):
    """Run the node once, with these fields, marked the way the editor marks a node."""
    monkeypatch.setattr(pack.loopling_video, "probe_video", lambda path: (1280, 720, 5.0, 24.0))

    def made(**fields: object):
        fields = {"id": "node", "is_intermediate": True, "prompt": "A lamp turns on", **fields}
        run.node = pack.loopling_video.LooplingVideoInvocation(**fields)
        return run.node.invoke(run)

    return made


@pytest.fixture
def error(pack) -> type[Exception]:
    return pack.loopling_video.LooplingError


def picture(size: tuple[int, int] = (640, 480), color: str = "teal") -> PIL.Image.Image:
    """A picture as InvokeAI keeps one: with the workflow that made it inside."""
    text = PIL.PngImagePlugin.PngInfo()
    text.add_text("invokeai_workflow", "a private workflow")
    file = io.BytesIO()
    PIL.Image.new("RGB", size, color).save(file, "PNG", pnginfo=text)
    return PIL.Image.open(file)
