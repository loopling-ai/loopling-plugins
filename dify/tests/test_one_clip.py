"""One paid submit per call, and no exception once loopling has accepted the clip.

Dify's "retry on failure" runs a failed node again. For the make tool a second run is a
second clip, so after acceptance every answer is an answer; only a clip that was refused
or failed, and so was never charged, fails the node.
"""

from __future__ import annotations

import httpx
import pytest
import standin as stand

from loopling import answers, api
from tools.get_clip import GetClipTool
from tools.make_clip import MakeClipTool


def node_with_retry(world, params, retries=3):
    """What Dify does with "retry on failure" on: run the node again while it fails."""
    runs = []
    for _ in range(1 + retries):
        runs.append(world.run(MakeClipTool, params))
        if runs[-1].error is None:
            break
    return runs


def keys_sent(world):
    return [e["idempotency_key"] for e in world.server.log if e["route"] == "submit"]


def test_each_call_sends_its_own_idempotency_key(world):
    world.run(MakeClipTool, {"prompt": "one"})
    world.run(MakeClipTool, {"prompt": "one"})
    sent = keys_sent(world)
    assert len(sent) == 2 and sent[0] != sent[1]
    assert all(k.startswith("dify-") and len(k) <= 128 for k in sent)
    assert world.server.stats()["generations"] == 2


@pytest.mark.parametrize(
    ("scenario", "sends"),
    [
        ({"lose_submit_answers": 2}, 3),     # accepted, then the answer was lost twice
        ({"submit_errors": [409, 500]}, 3),  # a submit under this key in flight; then loopling's own 500
        ({"submit_errors": [504]}, 2),       # loopling's own 504: nothing says the clip was not taken
        ({"submit_errors": [502]}, 2),       # a gateway's page, not loopling's answer
        ({"submit_errors": [0]}, 2),         # the connection closed before anything came back
        ({"submit_errors": [429]}, 2),       # too many requests, with a short Retry-After
    ],
)
def test_a_submit_without_a_clear_answer_goes_again_unchanged_under_the_same_key(world, scenario, sends):
    world.server.set(**scenario)
    result = world.run(MakeClipTool, {"prompt": "a heron lands"})
    assert result.error is None, result.error
    assert result.variables["status"] == "succeeded"
    sent = keys_sent(world)
    assert len(sent) == sends and len(set(sent)) == 1
    bodies = world.server.bodies()
    assert all(b == bodies[0] for b in bodies)
    stats = world.server.stats()
    assert stats["generations"] == 1 and stats["charged"] == 1


def test_a_submit_that_never_gets_a_clear_answer_is_answered_not_raised(world):
    world.server.set(lose_submit_answers=10_000)
    result = world.run(MakeClipTool, {"prompt": "a heron lands"})
    assert result.error is None, result.error
    assert result.variables["status"] == "unknown"
    assert "may have been accepted" in result.text
    assert "Don't make it again before you have looked at https://loopling.ai/developers/usage" in result.text
    key = keys_sent(world)[0]
    assert key in result.text
    assert len(set(keys_sent(world))) == 1
    assert world.server.stats()["generations"] == 1


@pytest.mark.parametrize("later", [[5030], [429], [503, 4290], [500, 5030, 429]])
def test_after_a_lost_answer_an_outage_says_nothing_about_the_first_send(world, later):
    """The first send was taken and its answer lost. Failing the node on what comes next would let Dify's retry buy a second clip."""
    world.server.set(submit_errors=[200, *later], lose_submit_answers=1)
    runs = node_with_retry(world, {"prompt": "a heron lands"})
    assert len(runs) == 1 and runs[0].error is None, runs[0].error
    assert runs[0].variables["status"] == "succeeded"
    assert len(keys_sent(world)) == len(later) + 2 and len(set(keys_sent(world))) == 1
    stats = world.server.stats()
    assert stats["generations"] == 1 and stats["charged"] == 1


def after_a_lost_answer(world, monkeypatch, answer):
    """The first send is taken and its answer lost; every send after that gets `answer(request)`."""
    through = stand.httpx_handler(world.server, world.serve)

    def handler(request):
        if request.url.path == "/v1/video/generations" and request.method == "POST" and world.server.generations:
            return answer(request)
        return through(request)

    world.server.set(lose_submit_answers=1)
    monkeypatch.setattr(api, "transport", httpx.MockTransport(handler))
    return node_with_retry(world, {"prompt": "a heron lands"})


@pytest.mark.parametrize(
    ("status", "type_", "code"),
    [
        (400, "invalid_request_error", "unknown_model"),
        (401, "authentication_error", "invalid_api_key"),
        (402, "insufficient_ink_error", "insufficient_ink"),
        (403, "permission_error", "tier_gated"),
        (404, "not_found_error", "external_api_disabled"),
        (413, "invalid_request_error", "payload_too_large"),
        (422, "invalid_request_error", "content_rejected"),
    ],
)
def test_a_refusal_after_a_lost_answer_is_answered_not_raised(world, monkeypatch, status, type_, code):
    """loopling refuses some requests before it looks the key up, so a refusal is no word on the send before it."""
    refusal = {"error": {"type": type_, "code": code, "message": "Not any more."}}
    runs = after_a_lost_answer(world, monkeypatch, lambda _: httpx.Response(status, json=refusal))
    assert len(runs) == 1 and runs[0].error is None, runs[0].error
    assert runs[0].variables["status"] == "unknown"
    assert f"; sent again, it answered HTTP {status} {code}: Not any more). The clip may have been accepted" in runs[0].text
    assert "Nothing was billed" not in runs[0].text
    assert world.server.stats()["generations"] == 1


def test_an_answer_that_cannot_be_read_goes_again_under_the_same_key(world, monkeypatch):
    through = stand.httpx_handler(world.server, world.serve)
    answers_left = [b"[" * 200_000, b"\xff\xfe", b'{"id": 7}', b'{"id": ""}', b"null"]

    def handler(request):
        answer = through(request)
        if request.url.path == "/v1/video/generations" and answers_left:
            return httpx.Response(202, content=answers_left.pop(0), headers={"Content-Type": "application/json"})
        return answer

    monkeypatch.setattr(api, "transport", httpx.MockTransport(handler))
    runs = node_with_retry(world, {"prompt": "a heron lands"})
    assert len(runs) == 1 and runs[0].variables["status"] == "succeeded"
    assert len(keys_sent(world)) == 6 and len(set(keys_sent(world))) == 1
    assert world.server.stats()["generations"] == 1


def test_a_break_nobody_foresaw_on_a_submit_s_answer_is_answered_not_raised(world, monkeypatch):
    def broken(*_):
        raise RuntimeError("something nobody foresaw")

    monkeypatch.setattr(api, "retry_after", broken)
    limited = {"error": {"type": "rate_limit_error", "code": "rate_limit_exceeded", "message": "Too many requests."}}
    runs = after_a_lost_answer(world, monkeypatch, lambda _: httpx.Response(429, json=limited))
    assert len(runs) == 1 and runs[0].error is None, runs[0].error
    assert runs[0].variables["status"] == "unknown" and "RuntimeError" in runs[0].text
    assert keys_sent(world)[0] in runs[0].text
    assert world.server.stats()["generations"] == 1


@pytest.mark.parametrize("wait", ["240", "0"])
@pytest.mark.parametrize("later", [5030, 429, 4290])
def test_an_outage_that_lasts_after_a_lost_answer_is_answered_not_raised(world, later, wait):
    world.server.set(submit_errors=[200, *[later] * 50], lose_submit_answers=1)
    runs = node_with_retry(world, {"prompt": "a heron lands", "wait": wait})
    assert len(runs) == 1 and runs[0].error is None, runs[0].error
    assert runs[0].variables["status"] == "unknown"
    assert "may have been accepted and may be billed" in runs[0].text and "Nothing was billed" not in runs[0].text
    assert len(set(keys_sent(world))) == 1
    assert world.server.stats()["generations"] == 1


@pytest.mark.parametrize("kind", [httpx.ConnectError, httpx.ConnectTimeout, httpx.ProxyError])
def test_a_loopling_that_is_never_reached_fails_the_node_and_says_nothing_was_sent(world, monkeypatch, kind):
    def nobody(request):
        raise kind("connection refused", request=request)

    monkeypatch.setattr(api, "transport", httpx.MockTransport(nobody))
    result = world.run(MakeClipTool, {"prompt": "a heron lands"})
    assert isinstance(result.error, api.NoAnswer) and result.messages == []
    assert str(result.error) == (
        f"loopling could not be reached ({kind.__name__}: connection refused). Nothing was sent, so nothing was billed."
    )


def test_a_loopling_that_is_out_of_reach_only_after_a_lost_answer_is_answered_not_raised(world, monkeypatch):
    def gone(request):
        raise httpx.ConnectError("connection refused", request=request)

    runs = after_a_lost_answer(world, monkeypatch, gone)
    assert len(runs) == 1 and runs[0].error is None, runs[0].error
    assert runs[0].variables["status"] == "unknown"
    assert "may have been accepted" in runs[0].text and "Nothing was sent" not in runs[0].text
    assert world.server.stats()["generations"] == 1


@pytest.mark.parametrize(
    ("scenario", "prompt", "words"),
    [
        ({"submit_errors": [4290]}, "a kite", "HTTP 429 concurrency_limit"),
        ({"submit_errors": [503]}, "a kite", "HTTP 503 provider_unavailable"),
        ({"submit_errors": [5030]}, "a kite", "HTTP 503 rate_limiter_unavailable"),
        ({}, "[reject] a kite", "HTTP 422 content_rejected, prompt"),
    ],
)
def test_a_refused_submit_raises_and_is_never_charged(world, scenario, prompt, words):
    world.server.set(**scenario)
    result = world.run(MakeClipTool, {"prompt": prompt})
    assert isinstance(result.error, api.Refused)
    assert words in str(result.error) and "Nothing was billed." in str(result.error)
    assert world.server.stats()["charged"] == 0


def test_an_unreachable_reference_link_is_refused_by_loopling_and_raises(world):
    result = world.run(MakeClipTool, {"prompt": "a kite", "reference_picture_urls": "https://pics.example.com/unreachable.png"})
    assert isinstance(result.error, api.Refused)
    assert "reference_unreachable" in str(result.error)
    assert world.server.stats()["charged"] == 0


def test_with_retry_on_failure_reads_that_fail_buy_one_clip_only(world):
    world.server.set(fail_reads_for=10_000, read_failure="500")
    runs = node_with_retry(world, {"prompt": "a lighthouse at dusk"})
    assert len(runs) == 1 and runs[0].error is None
    made = runs[0]
    assert made.variables["status"] == "queued"
    assert "loopling could not be read while the clip was being made" in made.text
    gen_id = made.variables["generation_id"]
    assert gen_id in made.text
    assert world.server.stats()["submits"] == 1 and world.server.stats()["generations"] == 1

    world.server.generations[gen_id].read_fail_until = 0  # loopling can be read again
    got = world.run(GetClipTool, {"generation_id": gen_id})
    assert got.variables["status"] == "succeeded" and len(got.blobs) == 1
    stats = world.server.stats()
    assert stats["generations"] == 1 and stats["charged"] == 1


def test_with_retry_on_failure_dropped_reads_buy_one_clip_only(world):
    world.server.set(fail_reads_for=10_000, read_failure="drop")
    runs = node_with_retry(world, {"prompt": "a lighthouse at dusk"})
    assert len(runs) == 1 and runs[0].error is None
    assert world.server.stats()["generations"] == 1


def test_with_retry_on_failure_a_failed_download_buys_one_clip_only(world):
    world.server.set(fail_downloads=1)
    runs = node_with_retry(world, {"prompt": "a lighthouse at dusk"})
    assert len(runs) == 1 and runs[0].error is None
    made = runs[0]
    assert made.blobs == []
    assert made.variables["status"] == "succeeded" and made.variables["url"].startswith("https://")
    assert "could not be copied into Dify" in made.text
    assert f'"Get a video clip" with id {made.variables["generation_id"]} tries again at no cost' in made.text
    got = world.run(GetClipTool, {"generation_id": made.variables["generation_id"]})
    assert len(got.blobs) == 1
    assert world.server.stats()["charged"] == 1


def test_any_error_after_acceptance_is_answered_with_the_id(world, monkeypatch):
    def broken(*args, **kwargs):
        raise RuntimeError("something nobody foresaw")
        yield  # pragma: no cover

    monkeypatch.setattr(answers, "ready", broken)
    runs = node_with_retry(world, {"prompt": "a lighthouse at dusk"})
    assert len(runs) == 1 and runs[0].error is None
    made = runs[0]
    assert made.variables["generation_id"].startswith("vgen_")
    assert "loopling accepted the clip as" in made.text and "RuntimeError" in made.text
    assert world.server.stats()["generations"] == 1


def test_a_failed_clip_raises_is_never_charged_and_a_retry_makes_a_new_one(world):
    runs = node_with_retry(world, {"prompt": "[fail] a lighthouse"}, retries=1)
    assert len(runs) == 2
    for run in runs:
        assert isinstance(run.error, answers.ClipFailed)
        assert "failed and nothing was billed" in str(run.error)
        assert "Making it again may work." in str(run.error)
    stats = world.server.stats()
    assert stats["generations"] == 2 and stats["charged"] == 0
    assert len(set(keys_sent(world))) == 2  # a new run is a new request, so a new key


def test_a_failed_clip_read_by_the_get_tool_raises_too(world):
    made = world.run(MakeClipTool, {"prompt": "[fail] a lighthouse", "wait": "0"})
    world.later(60)
    got = world.run(GetClipTool, {"generation_id": made.variables["generation_id"]})
    assert isinstance(got.error, answers.ClipFailed)


def test_a_clip_that_ended_with_a_charge_is_answered_not_raised(world):
    tool = MakeClipTool.from_credentials({})
    generation = {"id": "vgen_x", "status": "failed", "usd_payg_charged": 0.5, "error": {"message": "odd"}}
    messages = list(answers.ended(tool, generation))
    text = next(m.message.text for m in messages if m.type.value == "text")
    assert "loopling reports $0.50 billed" in text and "hello@loopling.ai" in text


def test_a_number_too_large_to_read_does_not_fail_an_accepted_clip(world):
    generation = {"id": "vgen_x", "status": "queued", "usd_payg_reserved": 10**400, "usd_payg_charged": 10**400}
    values = answers.outputs(generation)
    assert values["usd_charged"] == 0.0 and values["generation_id"] == "vgen_x"
    tool = MakeClipTool.from_credentials({})
    assert any("vgen_x" in str(m.message) for m in answers.accepted_anyway(tool, generation, "OverflowError"))


def test_a_cancelled_clip_says_so(world):
    error = answers.failed({"id": "vgen_x", "status": "cancelled"})
    assert str(error) == "The clip vgen_x was cancelled before it was made. Nothing was billed."
