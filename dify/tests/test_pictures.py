"""A first frame or reference pictures: Dify files go up through /v1/files, links go as they are."""

from __future__ import annotations

import struct

import pytest
from conftest import jpeg_head, png

from loopling import api, pictures
from loopling.catalog import Invalid
from tools.make_clip import MakeClipTool


def test_a_first_frame_from_dify_is_uploaded_and_named_by_its_file_id(world):
    frame = world.dify_file("street.png", png(640, 360))
    result = world.run(MakeClipTool, {"prompt": "the street wakes up", "first_frame": frame})
    assert result.error is None, result.error
    body = world.server.bodies()[0]
    assert body["first_frame_url"].startswith("file_")
    assert "reference_image_urls" not in body and "aspect_ratio" not in body
    assert world.server.files[body["first_frame_url"]][1] == "image/png"
    # Dify's file was read without the loopling key.
    (read,) = world.dify_requests
    assert "authorization" not in read.headers


def test_reference_pictures_from_dify_and_links_go_together(world):
    a = world.dify_file("hero.jpg", jpeg_head(1024, 1024), "image/jpeg")
    b = world.dify_file("place.png", png(800, 600))
    result = world.run(MakeClipTool, {
        "prompt": "the hero walks in",
        "reference_pictures": [a, b],
        "reference_picture_urls": "https://pics.example.com/one.png,\nhttps://pics.example.com/two.webp",
    })
    assert result.error is None, result.error
    refs = world.server.bodies()[0]["reference_image_urls"]
    assert refs[0].startswith("file_") and refs[1].startswith("file_") and refs[0] != refs[1]
    assert refs[2:] == ["https://pics.example.com/one.png", "https://pics.example.com/two.webp"]
    assert world.server.stats()["uploads"] == 2


def test_a_first_frame_link_goes_as_it_is(world):
    result = world.run(MakeClipTool, {"prompt": "a gate opens", "first_frame_url": " https://pics.example.com/gate.png "})
    assert result.error is None, result.error
    assert world.server.bodies()[0]["first_frame_url"] == "https://pics.example.com/gate.png"
    assert world.server.stats()["uploads"] == 0


def bmp() -> bytes:
    return b"BM" + struct.pack("<IHHI", 1078, 0, 0, 54) + b"\x00" * 1024


@pytest.mark.parametrize(
    ("name", "data", "words"),
    [
        ("scan.bmp", bmp(), "The picture scan.bmp is not a JPEG, PNG, WebP, GIF or HEIC picture, so loopling can't use it."),
        ("notes.txt", b"just words", "is not a JPEG, PNG, WebP, GIF or HEIC picture"),
        ("tiny.png", png(200, 200), "The picture tiny.png is 200×200 px. loopling takes pictures of 300 to 6,000 px a side, "
                                    "with width ÷ height between 0.4 and 2.5."),
        ("banner.png", png(1500, 320), "The picture banner.png is 1500×320 px."),
        ("thin.jpg", jpeg_head(320, 1200), "The picture thin.jpg is 320×1200 px."),
        ("empty.png", b"", "The picture empty.png is empty."),
    ],
)
def test_a_picture_loopling_does_not_take_is_refused_plainly_before_anything_is_sent(world, name, data, words):
    frame = world.dify_file(name, data, "image/png")
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame": frame})
    assert isinstance(result.error, Invalid), result.error
    assert words in str(result.error)
    stats = world.server.stats()
    assert stats["uploads"] == 0 and stats["submits"] == 0


def test_a_picture_over_20_mb_is_refused_before_it_is_read(world):
    frame = world.dify_file("huge.png", png(640, 360), size=25_000_000)
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame": frame})
    assert "The picture huge.png is 25.0 MB; loopling takes pictures up to 20 MB." == str(result.error)
    assert world.dify_requests == []


def test_a_picture_over_20_mb_is_stopped_while_it_is_read(world):
    frame = world.dify_file("huge.png", png(640, 360) + b"\x00" * (21 * 1024 * 1024), size=10)
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame": frame})
    assert "The picture huge.png is over 20 MB; loopling takes pictures up to 20 MB." == str(result.error)


def test_a_dify_file_without_an_address_names_the_setting_to_fix(world):
    frame = world.dify_file("a.png", png(640, 360), url="/files/tools/a.png")
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame": frame})
    assert isinstance(result.error, Invalid)
    assert "set FILES_URL (or INTERNAL_FILES_URL)" in str(result.error)


def test_a_dify_file_that_cannot_be_read_fails_before_the_clip_is_sent(world):
    frame = world.dify_file("a.png", png(640, 360))
    frame["url"] = "http://dify.test/files/tools/missing.png"
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame": frame})
    assert isinstance(result.error, api.NoAnswer)
    assert "The picture a.png could not be read from the address Dify gave for it: reading the file answered HTTP 404" in str(result.error)
    assert world.server.stats()["submits"] == 0


def test_a_file_added_by_a_link_that_redirects_is_not_followed_and_says_so(world):
    frame = world.dify_file("a.png", png(640, 360))
    frame["url"] = "https://dify.test/moved"
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame": frame})
    assert isinstance(result.error, api.NoAnswer)
    assert str(result.error).endswith("reading the file answered HTTP 302, a redirect, which this plugin does not follow")
    assert len(world.dify_requests) == 1 and world.server.stats()["submits"] == 0


def test_an_upload_loopling_cannot_take_now_fails_before_the_clip_is_sent(world):
    world.server.set(files_down=True)
    frame = world.dify_file("a.png", png(640, 360))
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame": frame})
    assert isinstance(result.error, api.NoAnswer)
    assert "could not be uploaded to loopling" in str(result.error)
    assert world.server.stats()["uploads"] == 3 and world.server.stats()["submits"] == 0


@pytest.mark.parametrize(
    ("params", "words"),
    [
        ({"first_frame_url": "http://pics.example.com/a.png"},
         "The first frame link must be a public https:// link to the picture itself"),
        ({"first_frame_url": "https://me:secret@pics.example.com/a.png"},
         "The first frame link has a user name or password in it"),
        ({"reference_picture_urls": "https://pics.example.com/" + "a" * 2100},
         "Reference link 1 is 2,125 characters long; loopling takes links up to 2,048."),
        ({"reference_picture_urls": "https://pics.example.com/a.png ftp://pics.example.com/b.png"},
         "Reference link 2 must be a public https:// link"),
    ],
)
def test_a_link_loopling_cannot_read_is_refused_before_anything_is_sent(world, params, words):
    result = world.run(MakeClipTool, {"prompt": "x", **params})
    assert isinstance(result.error, Invalid)
    assert words in str(result.error)
    assert world.server.stats()["submits"] == 0


@pytest.mark.parametrize("link", ["https://[link]", "https://[your picture]/a.png", "https://[::1"])
def test_a_link_that_is_no_address_is_refused_in_our_words(world, link):
    """An agent's model may write a placeholder. Python's own error for it says nothing to a person."""
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame_url": link})
    assert isinstance(result.error, Invalid)
    assert "The first frame link must be a public https:// link" in str(result.error)
    told = world.run(MakeClipTool, {"prompt": "x", "first_frame_url": link}, app_id=None)
    assert told.error is None and "The first frame link must be a public https:// link" in told.text
    assert world.server.stats()["submits"] == 0


@pytest.mark.parametrize("url", ["https://[dify]/files/a.png", "https://dify.test:99999/files/a.png"])
def test_a_file_whose_address_is_none_is_refused_in_our_words(world, url):
    frame = world.dify_file("a.png", png(640, 360))
    frame["url"] = url
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame": frame})
    assert isinstance(result.error, api.NoAnswer)
    assert "could not be read from the address Dify gave for it" in str(result.error)
    assert world.server.stats()["submits"] == 0


def test_a_first_frame_and_reference_pictures_together_are_refused(world):
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame_url": "https://pics.example.com/a.png",
                                      "reference_picture_urls": "https://pics.example.com/b.png"})
    assert str(result.error) == "Send a first frame or reference pictures, not both: loopling takes one or the other in a clip."


def test_two_first_frames_are_refused(world):
    frame = world.dify_file("a.png", png(640, 360))
    result = world.run(MakeClipTool, {"prompt": "x", "first_frame": frame, "first_frame_url": "https://pics.example.com/a.png"})
    assert str(result.error) == "Give one first frame: a file or a link, not both."


@pytest.mark.parametrize(
    ("data", "kind", "size"),
    [
        (png(640, 360), "png", (640, 360)),
        (jpeg_head(1920, 1080), "jpeg", (1920, 1080)),
        (b"GIF89a" + struct.pack("<HH", 500, 400) + b"\x00" * 16, "gif", (500, 400)),
        (b"RIFF" + struct.pack("<I", 30) + b"WEBPVP8X" + struct.pack("<I", 10) + b"\x00" * 4
         + (799).to_bytes(3, "little") + (449).to_bytes(3, "little"), "webp", (800, 450)),
        (b"\x00\x00\x00\x18ftypheic" + b"\x00" * 16, "heic", None),
    ],
)
def test_formats_and_sizes_are_read_from_the_bytes(data, kind, size):
    assert pictures.sniff(data) == kind
    assert pictures.dimensions(data, kind) == size
