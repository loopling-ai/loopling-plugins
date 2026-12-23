from __future__ import annotations

import base64
import threading

import pytest
from conftest import DONE, FAILED, KEY, LINK, QUEUED, RUNNING, UNCLEAR, answer, lost, refusal

PNG = b"\x89PNG\r\n\x1a\nnot really"
INLINE = "data:image/png;base64," + base64.b64encode(PNG).decode()
ASK = {"prompt": "A lamp turns on", "model": "seedance-2.5-flash", "duration": 5, "resolution": "720p"}


def test_text_to_video(start, api, state):
    api.polls = [answer(200, RUNNING), answer(200, DONE)]
    result = start().generate(**ASK, aspect_ratio="9:16", audio=False, seed=7)

    (submit,) = api.of("/video/generations")
    assert submit.json == {
        "model": "seedance-2.5-flash", "prompt": "A lamp turns on", "duration": 5, "resolution": "720p", "aspect_ratio": "9:16",
        "generate_audio": False, "seed": 7, "metadata": {"client": "hermes-agent"},
    }
    assert result == {
        "success": True, "video": "/cache/clip.mp4", "model": "seedance-2.5-flash", "prompt": "A lamp turns on",
        "modality": "text", "aspect_ratio": "16:9", "duration": 5, "provider": "loopling",
        "job_id": "vgen_1", "seed": 1830472915, "cost_usd": 0.59, "resolution": "720p",
    }
    assert api.downloaded == [LINK]
    assert state._values == {}


def test_images_are_uploaded_one_by_one_and_web_addresses_are_passed_on(start, api):
    result = start().generate(**ASK, image_url=INLINE, end_image_url="https://example.com/end.png")
    (upload,) = api.of("/files")
    assert upload.headers["Content-Type"].startswith("multipart/form-data; boundary=")
    assert b'name="file"' in upload.content and PNG in upload.content
    body = api.of("/video/generations")[0].json
    assert (body["first_frame_url"], body["last_frame_url"]) == ("file_1", "https://example.com/end.png")
    assert "aspect_ratio" not in body  # The first frame decides.
    assert result["modality"] == "image"

    start().generate(**ASK, reference_image_urls=[INLINE, INLINE])
    assert api.of("/video/generations")[1].json["reference_image_urls"] == ["file_2", "file_3"]


def test_an_unreadable_image_costs_nothing(start, api):
    result = start().generate(**ASK, image_url="data:image/png;base64,%%%")
    assert result["error_type"] == "invalid_request" and api.requests == []


@pytest.mark.parametrize(("status", "kind"), [
    (400, "invalid_request_error"), (401, "authentication_error"), (402, "insufficient_ink_error"),
    (422, "invalid_request_error"), (429, "rate_limit_error"), (502, "provider_error"), (503, "provider_error"),
])
def test_a_refusal_is_final_and_shown_in_looplings_words(start, api, state, status, kind):
    api.submits = [refusal(status, kind, "some_code", "Because of this. " + "x" * 900), answer(202, QUEUED)]
    provider = start()
    result = provider.generate(**ASK)
    assert not result["success"] and result["error_type"] == "api_error" and "cost_usd" not in result
    assert f"(HTTP {status}): Because of this." in result["error"] and len(result["error"]) < 600
    assert len(api.keys) == 1 and state._values == {}

    assert provider.generate(**ASK)["success"]
    assert api.keys[0] != api.keys[1]


@pytest.mark.parametrize("name", UNCLEAR)
def test_an_unclear_answer_is_repeated_under_the_same_key(start, api, name):
    api.submits = [UNCLEAR[name], answer(202, QUEUED)]
    assert start().generate(**ASK)["success"]
    first, second = api.of("/video/generations")
    assert api.keys[0] == api.keys[1] and first.json == second.json


def test_the_key_outlives_the_call_and_a_restart(start, api, state):
    api.submits = [lost()]
    result = start().generate(**ASK)
    assert "may still be made" in result["error"] and "cost_usd" not in result
    assert KEY not in repr(state._values)

    # A refusal of the next attempt says nothing about the first one.
    api.submits = [refusal(429, "rate_limit_error", "rate_limit_exceeded", "Slow down.")]
    assert "Slow down. An earlier attempt at this video got no answer" in start().generate(**ASK)["error"]

    api.submits = [answer(202, QUEUED)]
    assert start().generate(**ASK)["success"]
    assert len(api.keys) == 5 and len(set(api.keys)) == 1

    assert start().generate(**{**ASK, "prompt": "Another"})["success"]
    assert api.keys[-1] != api.keys[0]


def test_another_account_does_not_reuse_the_key(start, api):
    api.submits = [lost()]
    start().generate(**ASK)
    api.api_key, api.submits = "another-test-key", [answer(202, QUEUED)]
    assert start(key="another-test-key").generate(**ASK)["success"]
    assert api.keys[-1] != api.keys[0]


@pytest.mark.parametrize("problem", [*UNCLEAR.values(), refusal(429, "rate_limit_error", "rate_limit_exceeded", "Slow down.")])
def test_a_failed_poll_is_asked_again(start, api, problem):
    api.polls = [problem, answer(200, RUNNING), problem, answer(200, DONE)]
    assert start().generate(**ASK)["success"]
    assert len(api.keys) == 1


def test_a_key_revoked_while_rendering_keeps_the_generation(start, api):
    api.polls = [refusal(401, "authentication_error", "invalid_api_key", "This key was revoked.")]
    result = start().generate(**ASK)
    assert "This key was revoked." in result["error"] and result["job_id"] == "vgen_1"
    api.polls = [answer(200, DONE)]
    assert start().generate(**ASK)["success"] and len(api.keys) == 1


def test_waits_as_long_as_loopling_does(start, api, clock):
    began = clock.value
    api.polls = [answer(200, {**RUNNING, "deadline_at": "2026-12-23T10:00:00.000Z"})] * 400 + [answer(200, DONE)]
    assert start().generate(**ASK)["success"]
    assert clock.value - began > 3600


def test_gives_up_a_minute_after_the_deadline_and_collects_later(start, api, clock):
    began = clock.value
    api.polls = [lost()]
    result = start().generate(**ASK)
    assert result["error_type"] == "timeout" and "cost_usd" not in result
    assert 31 * 60 <= clock.value - began < 32 * 60
    api.polls = [answer(200, DONE)]
    assert start().generate(**ASK)["success"] and len(api.keys) == 1


def test_a_stopped_call_is_collected_by_the_next_one(start, api, clock, state):
    api.polls = [answer(200, RUNNING)]
    api.on_poll = lambda: setattr(clock, "stop", True)
    result = start().generate(**ASK)
    assert result["error_type"] == "interrupted" and result["job_id"] == "vgen_1"

    api.polls = [answer(200, DONE)]
    clock.stop, api.on_poll = False, lambda: None
    assert start().generate(**ASK)["success"] and len(api.keys) == 1 and state._values == {}


def test_a_result_nobody_waited_for_is_still_there(start, api, clock, state):
    """Hermes gave up on the call while the file was being saved."""
    api.on_poll = lambda: setattr(clock, "stop", True)
    start().generate(**ASK)
    assert state._values != {}


def test_a_failed_download_gives_the_link_and_is_collected_again_free_of_charge(start, api, state):
    api.downloads = [OSError("disk full"), "/cache/clip.mp4"]
    result = start().generate(**ASK)
    assert result["success"] and result["video"] == LINK and "2026-12-30" in result["note"] and result["cost_usd"] == 0.59
    result = start().generate(**ASK)
    assert result["video"] == "/cache/clip.mp4" and "note" not in result
    assert len(api.keys) == 1 and state._values == {}


def test_a_failed_generation_says_why_and_the_next_try_is_a_new_one(start, api):
    api.polls = [answer(200, FAILED), answer(200, DONE)]
    result = start().generate(**ASK)
    assert result["error"] == "loopling did not deliver the video: The provider didn't finish the render."
    assert result["error_type"] == "job_failed" and result["cost_usd"] == 0
    assert start().generate(**ASK)["success"] and len(set(api.keys)) == 2


def test_no_cost_is_stated_when_loopling_states_none(start, api):
    api.polls = [answer(200, {name: value for name, value in DONE.items() if name != "usd_payg_charged"})]
    assert "cost_usd" not in start().generate(**ASK)


def test_two_equal_calls_at_once_are_two_generations(start, api):
    provider, both = start(), threading.Barrier(2, timeout=10)
    api.on_poll = both.wait  # Neither finishes before the other has been accepted.
    calls = [threading.Thread(target=provider.generate, kwargs=ASK) for _ in range(2)]
    for thread in calls:
        thread.start()
    for thread in calls:
        thread.join(20)
    assert len(set(api.keys)) == 2


def test_nothing_is_sent_without_a_key(start, api):
    provider = start(key="")
    assert not provider.is_available()
    assert provider.generate(**ASK)["error_type"] == "auth_required" and api.requests == []
