from __future__ import annotations

import io
import json
import logging
import subprocess
import sys
import traceback
from pathlib import Path

import PIL.Image
import pytest
import requests
from conftest import API, CLIP, DONE, FAILED, KEY, LINK, QUEUED, ROOT, RUNNING, UNCLEAR, answer, picture, refusal

from invokeai.app.services.session_processor.session_processor_common import CanceledException
from invokeai.invocation_api import ImageField

FIRST, LAST = ImageField(image_name="first.png"), ImageField(image_name="last.png")
AGAIN = "Retry it in the queue: with the same inputs the node collects this clip instead of paying for a new one."
STILL = f"The clip was asked for, so it may still be made and charged. {AGAIN}"


def kept(folder) -> list[dict]:
    file = folder / "clips.json"
    return [*json.loads(file.read_text()).values()] if file.exists() else []


@pytest.fixture
def restart(pack, folder, monkeypatch):
    """InvokeAI starts again: what the node knows is what its file says."""
    return lambda: monkeypatch.setattr(pack.loopling_video, "CLIPS", pack.clips.Clips(folder / "clips.json"))


def test_a_clip_from_words(make, api, run, folder):
    api.polls = [lambda: answer(200, RUNNING), lambda: answer(200, DONE)]
    output = make(aspect_ratio="9:16", sound=False, duration=7)

    assert api.bodies == [{
        "model": "seedance-2.5-flash", "prompt": "A lamp turns on", "resolution": "720p", "duration": 7, "aspect_ratio": "9:16",
        "generate_audio": False, "metadata": {"client": "invokeai"},
    }]
    (saved,) = run.saved
    assert (saved.bytes, saved.width, saved.height, saved.duration, saved.fps) == (CLIP, 1280, 720, 5.0, 24.0)
    assert saved.metadata.root == {"loopling_generation_id": "vgen_1"} and not saved.intermediate
    assert (output.video.video_name, output.width, output.height) == ("clip1.mp4", 1280, 720)
    assert run.progress == [("Sending to loopling", None), ("Waiting to start at loopling", None), ("Rendering at loopling", 0.4)]
    assert kept(folder) == [{"key": api.keys[0], "id": "vgen_1", "video": "clip1.mp4"}]


def test_frames_are_sent_as_pixels_and_nothing_else(make, api, run):
    run.pictures = {"first.png": picture(), "last.png": picture(color="navy")}
    make(first_frame=FIRST, last_frame=LAST)
    uploads = api.of("/files")
    assert len(uploads) == 2
    for upload, color in zip(uploads, ("teal", "navy"), strict=True):
        assert b'name="file"' in upload.body and b"private workflow" not in upload.body and b".png" not in upload.body
        sent = PIL.Image.open(io.BytesIO(upload.body[upload.body.index(b"\x89PNG"):]))
        assert sent.size == (640, 480) and sent.getpixel((0, 0)) == PIL.Image.new("RGB", (1, 1), color).getpixel((0, 0))
    (body,) = api.bodies
    assert (body["first_frame_url"], body["last_frame_url"]) == ("file_1", "file_2")
    assert "aspect_ratio" not in body  # The first frame decides.


@pytest.mark.parametrize(("fields", "sentence"), [
    ({"prompt": " "}, "Write a prompt."),
    ({"prompt": "", "model": "happywan", "first_frame": FIRST}, "HappyWan needs a prompt."),
    ({"prompt": "x" * 25_001, "model": "happywan"}, "HappyWan takes a prompt of up to 25,000 characters, not 25,001."),
    ({"model": "sora"}, 'loopling has no model "sora". It has '),
    ({"resolution": "4k"}, "Seedance 2.5 Flash renders 480p or 720p, not 4k."),
    ({"duration": 60}, "Seedance 2.5 Flash makes clips of 4 to 30 seconds, not 60."),
    ({"model": "omni-1.2-flash", "aspect_ratio": "1:1"}, "takes the aspect ratio 16:9 or 9:16, not 1:1."),
    ({"model": "magi-2", "resolution": "1080p", "first_frame": FIRST}, "takes no first or last frame, only a prompt."),
    ({"model": "pixverse-v7", "first_frame": FIRST, "last_frame": LAST}, "takes a first frame but no last frame."),
    ({"last_frame": LAST}, "A last frame needs a first frame beside it."),
    ({"model": "omni-1.2-flash", "duration": 12, "first_frame": FIRST, "last_frame": LAST},
     "makes clips of up to 10 seconds between a first and a last frame, not 12."),
    ({"model": "kling-4.5", "resolution": "1080p", "sound": False}, "has sound in every clip. Turn Sound on."),
    ({"first_frame": ImageField(image_name="small.png")}, "The first frame is 256 × 512 pixels. A frame needs 300 to 6,000 "),
    ({"first_frame": FIRST, "last_frame": ImageField(image_name="wide.png")}, "a width of 0.4 to 2.5 times its height."),
])
def test_what_a_model_does_not_take_is_refused_before_anything_is_sent(make, api, run, error, fields, sentence):
    run.pictures = {
        "first.png": picture(), "last.png": picture(), "small.png": picture((256, 512)), "wide.png": picture((1300, 500))
    }
    with pytest.raises(error) as refused:
        make(**fields)
    assert sentence in str(refused.value) and str(refused.value).endswith(" Nothing was sent.")
    assert {request.path_url for request in api.requests} == {"/v1/models"}


def test_a_resolution_out_of_reach_right_now(make, api, error):
    listed = json.loads(api.models().content)
    row = next(row for row in listed["data"] if row["id"] == "happywan")
    row["availability"] = {"resolutions": {"480p": True, "720p": True, "1080p": False}}
    api.models = lambda: answer(200, listed)
    with pytest.raises(error, match="HappyWan renders 480p or 720p right now, not 1080p. Nothing was sent."):
        make(model="happywan", resolution="1080p")


@pytest.mark.parametrize("unread", [*UNCLEAR.values(), lambda: answer(200, {"data": []}), lambda: answer(200, [])])
def test_the_fields_work_when_the_list_cannot_be_read(pack, make, api, error, caplog, unread):
    api.models = unread
    offline = pack.models.ModelList()
    assert "seedance-2.5-flash" in offline.models() and offline.resolutions() == ["480p", "720p", "1080p", "2k", "4k"]
    assert offline.aspect_ratios()[:4] == ["auto", "16:9", "9:16", "1:1"]
    assert "could not be read" in caplog.text and KEY not in caplog.text
    with pytest.raises(error, match="renders 480p or 720p, not 4k"):
        make(resolution="4k")

    # The kept list may be old, so a model it does not have is left for loopling to judge.
    api.submits = [lambda: refusal(400, "invalid_request_error", "unknown_model", "There is no model sora.")]
    with pytest.raises(error, match="There is no model sora. Nothing was charged."):
        make(model="sora")


def test_the_list_is_read_again_after_a_while(pack, api, clock):
    models = pack.models.ModelList()
    models.models(), models.models()
    assert len(api.of("/models")) == 1
    clock.value += 301
    api.models = UNCLEAR["lost connection"]
    assert "happywan" in models.models() and len(api.of("/models")) == 2


def test_the_editor_gets_the_choices_and_the_server_takes_any_text(pack):
    fields = pack.loopling_video.LooplingVideoInvocation.model_json_schema()["properties"]
    assert fields["model"]["type"] == "string" and "happywan" in fields["model"]["enum"]
    assert fields["model"]["ui_choice_labels"]["happywan"] == "HappyWan"
    assert fields["resolution"]["enum"] == ["480p", "720p", "1080p", "2k", "4k"]
    assert fields["aspect_ratio"]["enum"][0] == fields["aspect_ratio"]["default"] == "auto"


@pytest.mark.parametrize("raw", [KEY.encode(), f"\ufeff{KEY}\r\n".encode(), f"{KEY}\n".encode("utf-16")])
def test_the_key_file(pack, make, api, folder, monkeypatch, raw):
    monkeypatch.delenv("LOOPLING_API_KEY")
    (folder / "api_key.txt").write_bytes(raw)
    make()
    assert api.of("/video/generations")[0].headers["Authorization"] == f"Bearer {KEY}"
    monkeypatch.setenv("LOOPLING_API_KEY", "from-the-environment")
    assert pack.loopling_video.read_key() == "from-the-environment"


def test_without_a_usable_key_nothing_leaves(make, api, folder, error, monkeypatch):
    monkeypatch.delenv("LOOPLING_API_KEY")
    with pytest.raises(error, match="No loopling API key. Create one at https://loopling.ai/developers/keys, then set LOOPLING_API_KEY"):
        make()
    for text in (f"key: {KEY}", f"{KEY}\n{KEY}", "ключ"):
        (folder / "api_key.txt").write_text(text, encoding="utf-8")
        with pytest.raises(error, match="It must be the key alone, on one line.") as refused:
            make()
        assert text not in str(refused.value)
    assert api.requests == []


def test_the_key_goes_to_loopling_and_nowhere_else(pack, make, api, run, folder, error, caplog, monkeypatch):
    caplog.set_level(logging.DEBUG)
    (folder / "netrc").write_text("default login someone password secret")
    monkeypatch.setenv("NETRC", str(folder / "netrc"))
    run.pictures = {"first.png": picture()}
    api.submits = [UNCLEAR["lost connection"]]
    with pytest.raises(error) as failed:
        make(first_frame=FIRST)
    api.submits = [lambda: answer(202, QUEUED)]
    make(first_frame=FIRST)
    seen = [caplog.text, *traceback.format_exception(failed.value), (folder / "clips.json").read_text(),
            run.node.model_dump_json(), json.dumps(type(run.node).model_json_schema()),
            run.saved[0].metadata.model_dump_json(), str(run.progress), *map(str, api.bodies)]
    assert KEY not in "".join(seen) and "sig=abc" not in "".join(seen)
    for request in api.requests:
        public = request.url in (LINK, f"{API}/models")
        assert request.headers.get("Authorization") == (None if public else f"Bearer {KEY}")


def test_refusals_say_what_to_do(make, api, folder, error):
    api.submits = [lambda: refusal(401, "authentication_error", "invalid_api_key", "This key was revoked")]
    with pytest.raises(error, match="This key was revoked. Nothing was charged. Check LOOPLING_API_KEY or .* at https://loopling.ai/developers/keys$"):
        make()
    ours = "https://loopling.ai/developers/billing?add=10"
    for url, end in ((ours, f"Nothing was charged. Add money at {ours}"), ("https://loopling.ai.example/billing", "Nothing was charged.")):
        api.submits = [lambda url=url: refusal(402, "insufficient_ink_error", "insufficient_ink", "It needs $0.59", top_up_url=url)]
        with pytest.raises(error) as refused:
            make()
        assert str(refused.value) == f"loopling refused the request: It needs $0.59. {end}"
    assert len(set(api.keys)) == 3 and kept(folder) == []  # Each refusal is final, so each run asks afresh.


@pytest.mark.parametrize(("problem", "words"), [
    (UNCLEAR["lost connection"], "loopling gave no clear answer (ConnectionError)."),
    (lambda: refusal(413, "invalid_request_error", "file_too_large", "The file is too large."), "loopling refused the request: The file is too large."),
])
def test_a_frame_that_cannot_be_sent_asks_for_no_clip(make, api, run, folder, error, problem, words):
    run.pictures, api.uploads = {"first.png": picture()}, [problem]
    with pytest.raises(error) as failed:
        make(first_frame=FIRST)
    assert str(failed.value) == f"{words} Nothing was charged."
    assert api.keys == [] and kept(folder) == []

    # The same after an earlier run whose request may have been accepted.
    api.uploads, api.submits = [lambda: answer(201, {"id": "file_1"})], [UNCLEAR["lost connection"]]
    with pytest.raises(error):
        make(first_frame=FIRST)
    api.uploads = [problem]
    with pytest.raises(error) as failed:
        make(first_frame=FIRST)
    assert str(failed.value) == f"{words} {STILL}" and len(kept(folder)) == 1


@pytest.mark.parametrize("name", UNCLEAR)
def test_an_unclear_answer_is_repeated_under_the_same_key(make, api, run, name):
    api.submits = [UNCLEAR[name], UNCLEAR[name], lambda: answer(202, QUEUED)]
    make()
    assert len(api.keys) == 3 and len(set(api.keys)) == 1 and api.bodies[0] == api.bodies[1] == api.bodies[2]
    assert len(run.saved) == 1


def test_the_key_outlives_the_run_and_a_restart(make, api, folder, error, restart):
    api.submits = [UNCLEAR["gateway page"]]
    with pytest.raises(error) as failed:
        make()
    assert str(failed.value) == f"loopling gave no clear answer (HTTP 502). {STILL}"

    restart()
    # A refusal of this attempt says nothing about the first one.
    api.submits = [lambda: refusal(429, "rate_limit_error", "rate_limit_exceeded", "Slow down.")]
    with pytest.raises(error) as failed:
        make()
    assert str(failed.value) == f"loopling refused the request: Slow down. {STILL}"

    api.submits = [lambda: answer(202, QUEUED)]
    make()
    assert len(api.keys) == 5 and len(set(api.keys)) == 1


def test_the_same_inputs_buy_one_clip(make, api, run, restart):
    first = make()
    assert make() == first and make(board={"board_id": "another"}) == first
    restart()
    assert make() == first and len(api.keys) == len(run.saved) == 1
    assert make(prompt="Another") != first and len(set(api.keys)) == 2

    del run.gallery["clip1.mp4"]
    assert make() != first and len(set(api.keys)) == 3


def test_each_person_has_their_own_clips(make, api, run):
    """InvokeAI's multi-user mode."""
    first = make()
    run._data.queue_item.user_id = "somebody else"
    second = make()
    assert second != first and make() == second
    run._data.queue_item.user_id = "system"
    assert make() == first and len(set(api.keys)) == 2


def test_the_pictures_count_and_not_their_names(make, api, run):
    run.pictures = {"first.png": picture(), "last.png": picture(), "other.png": picture(color="navy")}
    first = make(first_frame=FIRST)
    assert make(first_frame=LAST) == first and len(api.keys) == 1
    assert make(first_frame=ImageField(image_name="other.png")) != first and len(set(api.keys)) == 2


@pytest.mark.parametrize("problem", [
    UNCLEAR["lost connection"], UNCLEAR["gateway page"], UNCLEAR["gateway json"], UNCLEAR["server error"],
    lambda: refusal(429, "rate_limit_error", "rate_limit_exceeded", "Slow down."),
])
def test_a_failed_poll_is_asked_again(make, api, problem):
    api.polls = [problem, lambda: answer(200, RUNNING), problem, lambda: answer(200, DONE)]
    make()
    assert len(api.keys) == 1


def close(api, model: str) -> None:
    """loopling stops rendering with this model, for now."""
    listed = json.loads(api.models().content)
    next(row for row in listed["data"] if row["id"] == model)["available"] = False
    api.models = lambda: answer(200, listed)


def test_an_accepted_clip_is_collected_after_a_restart(make, api, run, folder, clock, error, restart):
    began = clock.value
    api.polls = [UNCLEAR["lost connection"]]
    with pytest.raises(error, match="no result after 31 minutes") as failed:
        make()
    assert str(failed.value).endswith(f"minutes). {STILL}") and clock.value - began > 30 * 60
    assert kept(folder) == [{"key": api.keys[0], "id": "vgen_1", "video": None}]

    restart()
    close(api, "seedance-2.5-flash")  # Which is no reason to leave a clip behind.
    api.polls = [lambda: answer(200, DONE)]
    make()
    assert len(api.keys) == 1 and len(run.saved) == 1
    with pytest.raises(error, match="Seedance 2.5 Flash is not available right now. .* Nothing was sent."):
        make(prompt="Another")


def test_an_unanswered_request_is_repeated_though_the_model_closed(make, api, run, clock, error):
    api.submits = [UNCLEAR["lost connection"]]
    with pytest.raises(error):
        make()
    close(api, "seedance-2.5-flash")
    clock.value += 301
    api.submits = [lambda: answer(202, QUEUED)]
    make()
    assert len(set(api.keys)) == 1 and len(run.saved) == 1


def test_a_new_key_of_the_account_collects_the_clip(make, api, run, error, monkeypatch):
    api.polls = [lambda: refusal(401, "authentication_error", "invalid_api_key", "This key was revoked.")]
    with pytest.raises(error, match="This key was revoked. The clip was asked for, so it may still .* Check LOOPLING_API_KEY"):
        make()
    monkeypatch.setenv("LOOPLING_API_KEY", "a-new-key")
    api.polls = [lambda: answer(200, DONE)]
    make()
    assert len(api.keys) == 1 and len(run.saved) == 1


GONE = {**DONE, "video": None, "result_expired": True}


@pytest.mark.parametrize("ended", [
    lambda: answer(200, FAILED), lambda: answer(200, GONE),
    lambda: refusal(404, "not_found_error", "generation_not_found", "No such generation."),
])
def test_an_earlier_clip_that_is_gone_gives_way_to_a_new_one(make, api, run, error, ended):
    api.polls = [lambda: refusal(401, "authentication_error", "invalid_api_key", "This key was revoked.")]
    with pytest.raises(error):
        make()
    api.polls = [ended, lambda: answer(200, DONE)]
    make()
    assert len(set(api.keys)) == 2 and len(run.saved) == 1


@pytest.mark.parametrize("ended", [FAILED, GONE])
def test_an_unanswered_request_whose_clip_is_gone_gives_way_to_a_new_one(make, api, run, error, ended):
    api.submits = [UNCLEAR["lost connection"]]
    with pytest.raises(error):
        make()
    api.submits = [lambda: answer(202, ended), lambda: answer(202, QUEUED)]
    make()
    assert len(set(api.keys)) == 2 and len(run.saved) == 1


def test_a_failed_clip_costs_nothing(make, api, folder, error):
    api.polls = [lambda: answer(200, FAILED)]
    with pytest.raises(error) as failed:
        make()
    assert str(failed.value) == "loopling did not deliver the clip. The provider didn't finish the render. Nothing was charged."
    assert kept(folder) == []


@pytest.mark.parametrize("problem", [
    lambda: requests.ConnectionError(LINK), lambda: answer(403, "expired"), lambda: answer(200, b"")
])
def test_a_clip_that_cannot_be_downloaded_is_collected_later(make, api, run, error, problem):
    api.downloads = [problem]
    with pytest.raises(error, match="The clip is made and paid for, but could not be saved .the download failed: ") as failed:
        make()
    assert str(failed.value).endswith(AGAIN) and LINK not in str(failed.value)
    assert sum(request.url == LINK for request in api.requests) == 3
    api.downloads = [lambda: answer(200, CLIP)]
    make()
    assert len(api.keys) == 1 and len(run.saved) == 1


def test_a_clip_that_cannot_be_saved_is_collected_later(pack, make, api, run, error, monkeypatch):
    def full(path: Path) -> None:
        raise OSError(28, "No space left on device")

    with monkeypatch.context() as patch:
        patch.setattr(pack.loopling_video, "probe_video", full)
        with pytest.raises(error) as failed:
            make()
    assert str(failed.value).startswith("The clip is made and paid for, but could not be saved ([Errno 28] No space left on device")
    assert str(failed.value).endswith(AGAIN)
    api.polls = [lambda: answer(200, {**DONE, "video": None}), lambda: answer(200, DONE)]
    with pytest.raises(error, match="could not be saved .loopling gave no link to it."):
        make()
    make()
    assert len(api.keys) == 1 and len(run.saved) == 1


def test_a_run_canceled_before_it_asks_buys_nothing(make, api, run, folder):
    run.pictures = {"first.png": picture()}
    run.canceled = True
    with pytest.raises(CanceledException):
        make(first_frame=FIRST)
    assert api.keys == [] and kept(folder) == []


def too_late() -> requests.Response:
    return refusal(409, "invalid_request_error", "not_cancellable", "The generation has been sent to the provider.")


def dropped() -> requests.Response:
    return answer(200, {**QUEUED, "status": "cancelled", "ink_charged": 0})


@pytest.mark.parametrize(("cancels", "words", "submits"), [
    ([dropped], "vgen_1: canceled before it was rendered. Nothing is charged.", 2),
    ([UNCLEAR["lost connection"], dropped], "vgen_1: canceled before it was rendered. Nothing is charged.", 2),
    ([too_late, dropped], "vgen_1: canceled before it was rendered. Nothing is charged.", 2),
    ([too_late], f"vgen_1: too late to cancel. It is made to its end, and charged if it succeeds. {AGAIN}", 1),
    ([UNCLEAR["lost connection"]], f"vgen_1: loopling did not confirm the cancel. {STILL}", 1),
])
def test_cancel(make, api, run, caplog, cancels, words, submits):
    caplog.set_level(logging.INFO)

    def canceled_now() -> requests.Response:
        run.canceled = True
        return answer(200, RUNNING)

    api.polls, api.cancels = [canceled_now], [*cancels]
    with pytest.raises(CanceledException):
        make()
    assert words in caplog.text and run.saved == []

    run.canceled, api.polls = False, [lambda: answer(200, DONE)]
    make()  # Collects the clip that could not be canceled, or asks for a new one.
    assert len(api.keys) == submits and len(run.saved) == 1


def test_canceled_while_the_answer_is_unclear(make, api, run, folder, caplog):
    def canceled_now() -> Exception:
        run.canceled = True
        return requests.ReadTimeout()

    api.submits = [canceled_now]
    with pytest.raises(CanceledException):
        make()
    assert len(api.keys) == len(kept(folder)) == 1 and f"loopling did not confirm the cancel. {STILL}" in caplog.text


def test_two_equal_runs_at_once_share_one_clip(pack, make, api, run):
    def meanwhile() -> requests.Response:
        """While the first run waits for its clip, a second one starts, and is canceled."""
        run.canceled = True
        with pytest.raises(CanceledException):
            make()
        run.canceled = False
        return answer(200, DONE)

    api.polls = [meanwhile]
    make()
    assert len(api.keys) == 1 and ("Another run is making this clip", None) in run.progress

    def busy() -> None:
        raise BlockingIOError

    clips = pack.loopling_video.CLIPS
    with clips.claim({"prompt": "one"}, busy) as one, clips.claim({"prompt": "two"}, busy):
        clips.keep(one)
        with pytest.raises(BlockingIOError), clips.claim({"prompt": "one"}, busy):
            pass
    with clips.claim({"prompt": "one"}, busy) as again:
        assert again == one


def test_a_record_that_cannot_be_written(pack, make, api, run, folder, error, caplog, monkeypatch):
    monkeypatch.setattr(pack.loopling_video, "CLIPS", pack.clips.Clips(folder / "missing" / "clips.json"))
    api.record, api.submits = None, [UNCLEAR["lost connection"]]
    with pytest.raises(error):
        make()
    assert "After a restart the node will not know its latest clips" in caplog.text
    api.submits = [lambda: answer(202, QUEUED)]
    make()
    assert len(set(api.keys)) == 1


def test_a_record_that_cannot_be_read(make, api, folder, error, monkeypatch):
    def busy(path: Path, **options: object) -> str:
        raise OSError(24, "Too many open files")

    with monkeypatch.context() as patch:
        patch.setattr(Path, "read_text", busy)
        with pytest.raises(error, match="clips.json cannot be read .Too many open files.. It says .* so nothing was sent."):
            make()
    assert api.requests == []
    (folder / "clips.json").write_text('{"half a rec')
    make()
    assert len(kept(folder)) == 1


def test_the_record_does_not_grow_for_ever(pack, folder, monkeypatch):
    monkeypatch.setattr(pack.clips, "REMEMBERED", 2)
    clips = pack.loopling_video.CLIPS
    for prompt, video in (("a", "a.mp4"), ("b", None), ("c", "c.mp4"), ("d", "d.mp4"), ("e", "e.mp4")):
        with clips.claim({"prompt": prompt}, lambda: None) as clip:
            clip.video = video
            clips.keep(clip)
    assert [clip["video"] for clip in kept(folder)] == [None, "d.mp4", "e.mp4"]


def test_a_picture_too_heavy_for_a_png(pack, monkeypatch):
    monkeypatch.setattr(pack.loopling_video, "PICTURE_LIMIT", 4000)
    noise = PIL.Image.effect_noise((300, 300), 90).convert("RGB")
    noise.info["comment"] = "a private note"  # Pillow would write this into a JPEG by itself.
    heavy = pack.loopling_video.pixels_only(noise)
    assert heavy.startswith(b"\xff\xd8") and b"private" not in heavy
    assert pack.loopling_video.pixels_only(picture()).startswith(b"\x89PNG")


def test_the_repository_does_nothing_outside_invokeai(tmp_path):
    """ComfyUI loads a pack like this, and any program could import it."""
    code = (
        "import importlib.util, sys\n"
        "before = set(sys.modules)\n"
        f"spec = importlib.util.spec_from_file_location('loopling-plugins', {str(ROOT / '__init__.py')!r})\n"
        "module = importlib.util.module_from_spec(spec)\n"
        "sys.modules[spec.name] = module\n"
        "spec.loader.exec_module(module)\n"
        "print(sorted(set(sys.modules) - before), [name for name in vars(module) if not name.startswith('__')])\n"
    )
    said = subprocess.run([sys.executable, "-I", "-c", code], cwd=tmp_path, capture_output=True, text=True, check=True)
    assert said.stdout.strip() == "['loopling-plugins'] ['sys']"
