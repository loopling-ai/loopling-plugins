"""Pictures for a clip: a first frame or reference pictures, as Dify files or public https links.

A Dify file is read from the address Dify gives for it (its own, or the link of a file that was added
by link), checked, and uploaded to the account's loopling files; the clip then names it by its
`file_…` id, so it needs no public link anywhere. A picture link is passed on as it is: loopling
reads it when the clip is submitted, before anything is held.
"""

from __future__ import annotations

import re
import struct
from typing import Any
from urllib.parse import urlsplit

from loopling import api
from loopling.catalog import Invalid

MAX_PICTURE_BYTES = 20 * 1024 * 1024  # what loopling's file upload takes for a picture
MIN_SIDE, MAX_SIDE = 300, 6000
MIN_RATIO, MAX_RATIO = 0.4, 2.5
MAX_LINK_CHARS = 2048
FORMATS = "JPEG, PNG, WebP, GIF or HEIC"
_CONTENT_TYPES = {
    "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp",
    "gif": "image/gif", "heic": "image/heic", "heif": "image/heif",
}
_HEIC_BRANDS = {b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis", b"hevm", b"hevs"}
_HEIF_BRANDS = {b"mif1", b"mif2", b"msf1", b"miaf"}


def sniff(data: bytes) -> str | None:
    """The picture's format, judged by its bytes the way loopling judges it."""
    if data[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    if data[4:8] == b"ftyp":
        brand = data[8:12]
        if brand in _HEIC_BRANDS:
            return "heic"
        if brand in _HEIF_BRANDS:
            return "heif"
    return None


def dimensions(data: bytes, kind: str) -> tuple[int, int] | None:
    """Width and height for the formats whose header says them plainly; None when unsure."""
    try:
        if kind == "png" and data[12:16] == b"IHDR":
            return struct.unpack(">II", data[16:24])
        if kind == "gif":
            return struct.unpack("<HH", data[6:10])
        if kind == "webp":
            chunk = data[12:16]
            if chunk == b"VP8X":
                width = 1 + int.from_bytes(data[24:27], "little")
                height = 1 + int.from_bytes(data[27:30], "little")
                return width, height
            if chunk == b"VP8L" and data[20] == 0x2F:
                bits = int.from_bytes(data[21:25], "little")
                return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
            if chunk == b"VP8 " and data[23:26] == b"\x9d\x01\x2a":
                width, height = struct.unpack("<HH", data[26:30])
                return width & 0x3FFF, height & 0x3FFF
        if kind == "jpeg":
            return _jpeg_size(data)
    except (struct.error, IndexError):
        return None
    return None


def _jpeg_size(data: bytes) -> tuple[int, int] | None:
    i = 2
    while i + 9 < len(data):
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7 or marker == 0xFF:
            i += 1 if marker == 0xFF else 2
            continue
        length = struct.unpack(">H", data[i + 2:i + 4])[0]
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            height, width = struct.unpack(">HH", data[i + 5:i + 9])
            return width, height
        if marker == 0xDA:
            return None
        i += 2 + length
    return None


def check_picture(data: bytes, label: str) -> str:
    """Refuse plainly what loopling would refuse; returns the picture's content type."""
    if not data:
        raise Invalid(f"{label} is empty.")
    if len(data) > MAX_PICTURE_BYTES:
        raise Invalid(f"{label} is {len(data) / 1e6:.1f} MB; loopling takes pictures up to 20 MB.")
    kind = sniff(data)
    if kind is None:
        raise Invalid(f"{label} is not a {FORMATS} picture, so loopling can't use it. Save it as JPEG or PNG and try again.")
    size = dimensions(data, kind)
    if size:
        width, height = size
        if not (MIN_SIDE <= width <= MAX_SIDE and MIN_SIDE <= height <= MAX_SIDE) or not (
            height and MIN_RATIO <= width / height <= MAX_RATIO
        ):
            raise Invalid(
                f"{label} is {width}×{height} px. loopling takes pictures of 300 to 6,000 px a side, "
                "with width ÷ height between 0.4 and 2.5."
            )
    return _CONTENT_TYPES[kind]


def check_link(value: str, label: str) -> str:
    link = value.strip()
    try:
        parts = urlsplit(link)
    except ValueError:  # no address at all, such as a model's https://[link]
        parts = urlsplit("")
    if parts.scheme != "https" or not parts.hostname:
        raise Invalid(f"{label} must be a public https:// link to the picture itself; got {link[:80]!r}.")
    if parts.username or parts.password:
        raise Invalid(f"{label} has a user name or password in it; send a public link without one.")
    if len(link) > MAX_LINK_CHARS:
        raise Invalid(f"{label} is {len(link):,} characters long; loopling takes links up to 2,048.")
    return link


def split_links(value: object) -> list[str]:
    if not isinstance(value, str):
        return []
    return [part for part in re.split(r"[\s,]+", value) if part]


def as_files(value: object) -> list[Any]:
    if value is None or value == "":
        return []
    if isinstance(value, (list, tuple)):
        return [item for item in value if item is not None]
    return [value]


def file_label(file: Any, fallback: str) -> str:
    name = getattr(file, "filename", None)
    return f"The picture {name}" if isinstance(name, str) and name else fallback


def upload_file(client: api.Client, file: Any, label: str, *, until: float) -> str:
    """Read one Dify file, check it, and upload it to loopling. Returns its `file_…` id."""
    url = getattr(file, "url", None)
    if not isinstance(url, str) or not url.startswith(("http://", "https://")):
        raise Invalid(
            f"{label} has no address this plugin can read it from. On a self-hosted Dify, set FILES_URL "
            "(or INTERNAL_FILES_URL) so plugins can reach uploaded files."
        )
    size = getattr(file, "size", None)
    if isinstance(size, int) and size > MAX_PICTURE_BYTES:
        raise Invalid(f"{label} is {size / 1e6:.1f} MB; loopling takes pictures up to 20 MB.")
    try:
        data = client.fetch_dify_file(url, max_bytes=MAX_PICTURE_BYTES, until=until)
    except api.TooLarge:
        raise Invalid(f"{label} is over 20 MB; loopling takes pictures up to 20 MB.") from None
    except api.LooplingError as exc:
        raise api.NoAnswer(f"{label} could not be read from the address Dify gave for it: {exc}") from None
    content_type = check_picture(data, label)
    filename = getattr(file, "filename", None) or "picture"
    return client.upload(data, str(filename)[:120], content_type, until=until)
