"""A finished clip comes back as a Dify video file and as five output variables."""

from __future__ import annotations

import pytest

import standin as stand
from loopling import answers, api
from tools.get_clip import GetClipTool
from tools.make_clip import MakeClipTool

STORAGE = "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com"


def test_a_finished_clip_is_a_video_file_and_five_variables(world):
    result = world.run(MakeClipTool, {"prompt": "a koi turns", "duration": 5})
    assert result.error is None, result.error
    (blob,) = result.blobs
    gen_id = result.variables["generation_id"]
    assert blob.message.blob == world.server.mp4
    assert blob.meta == {"mime_type": "video/mp4", "filename": f"{gen_id}.mp4"}
    assert result.variables == {
        "url": result.variables["url"],
        "generation_id": gen_id,
        "status": "succeeded",
        "seconds": 5.0,
        "usd_charged": 0.2,
    }
    assert result.variables["url"].startswith(STORAGE + "/")
    # The text gives the link and never says "attached": some Dify pages show no video file (an agent app before 1.15).
    # Words follow the link: an agent gets the text and the JSON joined with nothing between them.
    before, link, after = result.text.partition(result.variables["url"])
    assert before == "Your clip is ready: 5 s, 480p, $0.20 billed. Watch or download it: "
    assert link and after.startswith(" (the link works until 20") and after.endswith(" UTC).")
    assert result.json[0]["id"] == gen_id and result.json[0]["status"] == "succeeded"


def test_a_call_from_another_plugin_gets_the_link_and_no_file(world):
    """An Agent node calls through its strategy plugin, which loses the whole answer when a video file is in it."""
    made = world.run(MakeClipTool, {"prompt": "a koi turns"}, app_id=None)
    read = world.run(GetClipTool, {"generation_id": made.variables["generation_id"]}, app_id=None)
    for result in (made, read):
        assert result.error is None, result.error
        assert result.blobs == []
        assert {m.type.value for m in result.messages} == {"variable", "text", "json"}
        assert result.variables["status"] == "succeeded"
        assert result.text.startswith("Your clip is ready: ") and result.variables["url"] + " (" in result.text
    stats = world.server.stats()
    assert (stats["submits"], stats["downloads"]) == (1, 0)


@pytest.mark.parametrize(
    ("tool", "params", "key", "says"),
    [
        (MakeClipTool, {"prompt": "a koi turns", "resolution": "9k"}, stand.GOOD_KEY, "480p, 720p, 1080p"),
        (MakeClipTool, {"prompt": "a koi turns"}, "lpl_wrong", "loopling did not accept the API key"),
        (MakeClipTool, {"prompt": "[fail] a koi turns"}, stand.GOOD_KEY, "failed and nothing was billed"),
        (GetClipTool, {"generation_id": "vgen_doesnotexist"}, stand.GOOD_KEY, "loopling has no clip vgen_doesnotexist"),
        (GetClipTool, {"generation_id": ""}, stand.GOOD_KEY, "No clip id came in."),
    ],
)
def test_an_error_reaches_an_agent_as_plain_words_and_a_node_as_an_error(world, tool, params, key, says):
    """The plugin behind an Agent node hands its model an error as a page of stack trace, with our words at its end."""
    told = world.run(tool, params, key, app_id=None)
    assert told.error is None and says in told.text
    assert [m.type.value for m in told.messages] == ["text"]
    failed = world.run(tool, params, key)
    assert says in str(failed.error) and failed.messages == []


def test_the_request_names_this_integration_and_nothing_about_the_person(world):
    world.run(MakeClipTool, {"prompt": "a koi turns"})
    body = world.server.bodies()[0]
    assert body == {
        "model": "happywan", "prompt": "a koi turns", "resolution": "480p", "duration": 5,
        "generate_audio": True, "metadata": {"client": "dify"},
    }
    submit = next(r for r in world.loopling_requests if r.method == "POST")
    assert submit.headers["user-agent"].startswith("loopling-dify/")


@pytest.mark.parametrize("size", [30_000_001, 40 * 1024 * 1024])
def test_a_clip_over_dify_s_file_limit_comes_as_a_link_without_reading_it(world, size):
    world.server.set(report_size=size)
    result = world.run(MakeClipTool, {"prompt": "a long pan"})
    assert result.error is None
    assert result.blobs == []
    assert "It is larger than the 30 MB this plugin hands to Dify as a file, so it comes as a link." in result.text
    assert result.variables["url"] in result.text
    assert world.server.stats()["downloads"] == 0


def test_a_clip_whose_size_is_not_said_is_stopped_at_the_limit(world):
    world.server.mp4 = b"\x00" * (answers.FILE_LIMIT + 1)
    world.server.set(report_size=1000)
    result = world.run(MakeClipTool, {"prompt": "a long pan"})
    assert result.error is None
    assert result.blobs == []
    assert "It is larger than the 30 MB this plugin hands to Dify as a file, so it comes as a link." in result.text


def test_a_clip_link_on_another_host_is_never_read(world):
    world.server.set(result_host="https://files.example.net")
    result = world.run(MakeClipTool, {"prompt": "a koi turns"})
    assert result.error is None
    assert result.blobs == []
    assert "does not point to loopling's storage" in result.text
    assert world.server.stats()["downloads"] == 0


@pytest.mark.parametrize(
    ("url", "ok"),
    [
        (STORAGE + "/media/users/u1/vgen_1?X-Amz-Signature=abc", True),
        ("https://0123456789abcdef0123456789abcdef.eu.r2.cloudflarestorage.com/b/k", True),
        ("https://loopling.ai/v1/video/generations/vgen_1/content", True),
        ("http://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/b/k", False),
        ("https://other.r2.cloudflarestorage.com/b/k", False),
        ("https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com.example.com/b/k", False),
        ("https://user:pw@0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/b/k", False),
        ("https://loopling.ai:8443/v1/x", False),
        ("https://example.com/clip.mp4", False),
        (None, False),
    ],
)
def test_which_links_a_clip_is_read_from(url, ok):
    assert api.is_result_link(url) is ok


def test_a_clip_whose_file_is_gone_says_so(world):
    tool = MakeClipTool.from_credentials({})
    with api.Client("k") as client:
        messages = list(answers.ready(tool, client, {"id": "vgen_old", "status": "succeeded", "video": {}}, until=0))
    text = next(m.message.text for m in messages if m.type.value == "text")
    assert "loopling has no file to give for clip vgen_old: it was deleted, or it is an older clip" in text


def test_the_variables_before_a_clip_is_made(world):
    values = answers.outputs({"id": "vgen_1", "status": "queued", "request": {"duration": 6}, "video": None})
    assert values == {"url": "", "generation_id": "vgen_1", "status": "queued", "seconds": 6.0, "usd_charged": 0.0}
