"""The API key: checked with GET /v1/me, sent to loopling.ai only, never in an answer, an error or a log."""

from __future__ import annotations

import logging

import pytest
import standin as stand
from conftest import png
from dify_plugin.errors.tool import ToolProviderCredentialValidationError

from loopling import api
from provider.loopling import LooplingProvider
from tools.get_clip import GetClipTool
from tools.make_clip import MakeClipTool

WRONG_KEY = "lpl_wrong_9f8e7d6c5b4a39281706"


def check(key):
    LooplingProvider()._validate_credentials({"api_key": key})


def test_a_good_key_is_checked_with_me(world):
    check(stand.GOOD_KEY)
    me = [r for r in world.loopling_requests if r.url.path == "/v1/me"]
    assert len(me) == 1 and me[0].headers["authorization"] == f"Bearer {stand.GOOD_KEY}"


def test_a_wrong_key_is_refused_with_loopling_s_words_and_without_the_key(world):
    with pytest.raises(ToolProviderCredentialValidationError) as refused:
        check(WRONG_KEY)
    message = str(refused.value)
    assert message.startswith("loopling did not accept the API key: The API key is invalid, revoked or expired.")
    assert "https://loopling.ai/developers/keys" in message
    assert WRONG_KEY not in message


def test_an_empty_key_asks_for_one(world):
    with pytest.raises(ToolProviderCredentialValidationError) as refused:
        check("  ")
    assert "Paste your loopling API key" in str(refused.value)


def test_a_key_that_cannot_be_checked_says_so(world, monkeypatch):
    def nothing(request):
        raise api.httpx.ConnectError("connection refused", request=request)

    monkeypatch.setattr(api, "transport", api.httpx.MockTransport(nothing))
    with pytest.raises(ToolProviderCredentialValidationError) as refused:
        check(stand.GOOD_KEY)
    assert str(refused.value) == "The key could not be checked: loopling could not be reached (ConnectError: connection refused)"


@pytest.mark.parametrize("key", ["lpl_SECRET1234\nSECRET5678", "lpl_SECRET1234\u200b", "lpl_SECRET\x001234", "Bearer lpl_SECRET1234", "lpl_SECRET…"])
def test_a_key_with_a_character_no_key_has_is_not_sent_and_not_shown(world, key):
    says = (
        "The loopling API key has a space, a line break or another character that no key has. "
        "Paste it again, or make a new one at https://loopling.ai/developers/keys."
    )
    with pytest.raises(ToolProviderCredentialValidationError) as refused:
        check(key)
    assert str(refused.value) == says
    made = world.run(MakeClipTool, {"prompt": "a koi"}, key=key)
    got = world.run(GetClipTool, {"generation_id": "vgen_abc"}, key=key)
    for run in (made, got):
        assert isinstance(run.error, api.BadKey) and "SECRET" not in run.everything()
    assert all(r.url.path == "/v1/models" for r in world.loopling_requests)


def test_a_wrong_key_fails_the_make_node_before_anything_is_charged(world):
    result = world.run(MakeClipTool, {"prompt": "a koi"}, key=WRONG_KEY)
    assert isinstance(result.error, api.Refused) and result.error.status == 401
    assert "loopling did not accept the API key" in str(result.error)
    assert WRONG_KEY not in result.everything()
    assert world.server.stats()["generations"] == 0


def test_an_empty_balance_answers_with_loopling_s_message_and_top_up_link(world):
    result = world.run(MakeClipTool, {"prompt": "a koi"}, key=stand.EMPTY_KEY)
    assert isinstance(result.error, api.Refused) and result.error.status == 402
    assert str(result.error) == (
        "Your loopling balance can't pay for this clip. This request needs $0.20 but only $0.00 is available. "
        "Add funds at https://loopling.ai/developers/billing and retry. "
        "Top up: https://loopling.ai/developers/billing?add=30 Nothing was billed."
    )
    assert world.server.stats()["generations"] == 0


def test_the_key_goes_to_loopling_ai_only_and_never_into_an_answer_or_a_log(world, caplog):
    caplog.set_level(logging.DEBUG)
    frame = world.dify_file("a.png", png(640, 360))
    made = world.run(MakeClipTool, {"prompt": "[slow] a koi", "first_frame": frame})
    world.later(400)
    got = world.run(GetClipTool, {"generation_id": made.variables["generation_id"]})
    assert got.blobs, got.error

    sent_with_key = [r for r in world.loopling_requests if "authorization" in r.headers]
    assert sent_with_key and all(
        r.url.scheme == "https" and r.url.host == "loopling.ai" and r.url.path.startswith("/v1/") for r in sent_with_key
    )
    assert {r.url.path for r in sent_with_key} >= {"/v1/files", "/v1/video/generations"}
    assert all("authorization" not in r.headers for r in world.dify_requests)
    stats = world.server.stats()
    assert stats["downloads"] == 1 and stats["storage_requests_with_authorization"] == 0
    assert stats["model_reads_with_authorization"] == 0
    for run in (made, got):
        assert stand.GOOD_KEY not in run.everything()
    assert stand.GOOD_KEY not in caplog.text


def test_get_with_a_wrong_key_says_so(world):
    result = world.run(GetClipTool, {"generation_id": "vgen_abc"}, key=WRONG_KEY)
    assert isinstance(result.error, api.Refused) and result.error.status == 401
    assert WRONG_KEY not in str(result.error)


@pytest.mark.parametrize(
    ("status", "type_", "code", "message", "says"),
    [
        (503, "server_error", "rate_limiter_unavailable", "Request admission is temporarily unavailable. Retry in a few seconds.",
         "The key could not be checked: loopling answered HTTP 503: Request admission is temporarily unavailable. Retry in a few seconds."),
        (403, "permission_error", "account_access_ended", "You are not in this account (any more).",
         "loopling did not show your account (HTTP 403 account_access_ended): You are not in this account (any more)."),
    ],
)
def test_a_key_check_that_fails_says_nothing_about_billing(world, monkeypatch, status, type_, code, message, says):
    body = {"error": {"type": type_, "code": code, "message": message}}
    monkeypatch.setattr(api, "transport", api.httpx.MockTransport(lambda _: api.httpx.Response(status, json=body)))
    with pytest.raises(ToolProviderCredentialValidationError) as refused:
        check(stand.GOOD_KEY)
    assert str(refused.value) == says
