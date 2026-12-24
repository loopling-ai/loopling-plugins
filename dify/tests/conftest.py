"""Runs the plugin's tools against the stand-in, on a clock the tests move.

Run from the plugin folder: python -m pytest tests
"""

from __future__ import annotations

import struct
import sys
import zlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx
import pytest

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))

from dify_plugin.entities.invoke_message import InvokeMessage  # noqa: E402
from dify_plugin.file.constants import DIFY_FILE_IDENTITY  # noqa: E402

import standin as stand  # noqa: E402
from loopling import api, catalog  # noqa: E402

DIFY_HOST = "dify.test"


def png(width: int, height: int) -> bytes:
    """A real, small PNG of one grey colour."""
    row = b"\x00" + b"\x80" * width
    raw = zlib.compress(row * height, 9)

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", raw) + chunk(b"IEND", b"")


def jpeg_head(width: int, height: int) -> bytes:
    """The start of a JPEG, as far as its size: what the plugin reads of one."""
    app0 = b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    sof0 = b"\xff\xc0" + struct.pack(">HBHHB", 17, 8, height, width, 3) + b"\x01\x22\x00\x02\x11\x01\x03\x11\x01"
    return b"\xff\xd8" + app0 + sof0 + b"\xff\xda" + b"\x00" * 64


@dataclass
class Result:
    messages: list[Any] = field(default_factory=list)
    error: BaseException | None = None

    def of(self, kind: InvokeMessage.MessageType) -> list[Any]:
        return [m for m in self.messages if m.type == kind]

    @property
    def variables(self) -> dict[str, Any]:
        return {m.message.variable_name: m.message.variable_value for m in self.of(InvokeMessage.MessageType.VARIABLE)}

    @property
    def text(self) -> str:
        return "\n".join(m.message.text for m in self.of(InvokeMessage.MessageType.TEXT))

    @property
    def json(self) -> list[dict[str, Any]]:
        return [m.message.json_object for m in self.of(InvokeMessage.MessageType.JSON)]

    @property
    def blobs(self) -> list[Any]:
        return self.of(InvokeMessage.MessageType.BLOB)

    def everything(self) -> str:
        """All a person or a log could see of this run."""
        return repr(self.messages) + repr(self.error) + str(self.error or "")


class World:
    def __init__(self, server: stand.StandIn, clock: stand.Clock) -> None:
        self.server = server
        self.clock = clock
        self.files: dict[str, tuple[bytes, str]] = {}
        self.dify_requests: list[httpx.Request] = []
        self.loopling_requests: list[httpx.Request] = []

    def dify_file(self, name: str, data: bytes, mime: str = "image/png", *, size: int | None = None,
                  url: str | None = "auto") -> dict[str, Any]:
        """A file as Dify hands it to a plugin: a signed address on Dify's own file server."""
        path = f"/files/tools/{len(self.files)}/{name}"
        self.files[path] = (data, mime)
        return {
            "dify_model_identity": DIFY_FILE_IDENTITY,
            "url": f"http://{DIFY_HOST}{path}?timestamp=1&nonce=n&sign=s" if url == "auto" else url,
            "mime_type": mime,
            "type": "image",
            "filename": name,
            "extension": "." + name.rsplit(".", 1)[-1],
            "size": len(data) if size is None else size,
        }

    def serve(self, request: httpx.Request) -> httpx.Response | None:
        if request.url.host == DIFY_HOST:
            self.dify_requests.append(request)
            if request.url.path == "/moved":  # the link of a file added by link, which leads elsewhere
                return httpx.Response(302, headers={"Location": f"http://{DIFY_HOST}{next(iter(self.files))}"})
            found = self.files.get(request.url.path)
            if found is None:
                return httpx.Response(404, text="not found")
            data, mime = found
            return httpx.Response(200, content=data, headers={"Content-Type": mime})
        self.loopling_requests.append(request)
        return None

    def run(self, tool_cls: type, params: dict[str, Any], key: str | None = stand.GOOD_KEY, *,
            app_id: str | None = "an-app") -> Result:
        """One call, by a workflow node or an agent app; with app_id=None by another plugin, as Dify hands it over."""
        tool = tool_cls.from_credentials({"api_key": key} if key is not None else {})
        tool.session.app_id = app_id
        result = Result()
        try:
            for message in tool.invoke(dict(params)):
                result.messages.append(message)
        except Exception as exc:  # noqa: BLE001 - a test looks at what was raised
            result.error = exc
        return result

    def later(self, seconds: float) -> None:
        self.clock.now += seconds


@pytest.fixture
def world(monkeypatch: pytest.MonkeyPatch) -> World:
    clock = stand.Clock()
    server = stand.StandIn(clock=clock)
    w = World(server, clock)
    monkeypatch.setattr(api, "transport", httpx.MockTransport(stand.httpx_handler(server, w.serve)))
    monkeypatch.setattr(api, "monotonic", clock.monotonic)
    monkeypatch.setattr(api, "wall", server.wall)
    monkeypatch.setattr(api, "sleep", clock.sleep)
    catalog.forget()
    yield w
    catalog.forget()
