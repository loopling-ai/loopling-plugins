"""A clip takes minutes: the make tool waits inside one plugin call, then hands over to the get tool."""

from __future__ import annotations

import httpx
import pytest

import standin as stand
from loopling import api
from loopling.catalog import Invalid
from tools.get_clip import GetClipTool
from tools.make_clip import MakeClipTool

# What one call may last at most: Dify's default for a self-hosted plugin call is 600 s
# (PLUGIN_MAX_EXECUTION_TIMEOUT); a serverless call's own idle limit is 300 s by default.
LIMITS = {"240": 300, "480": 600, "0": 300}


def test_a_quick_clip_comes_back_in_the_same_call(world):
    start = world.clock.now
    result = world.run(MakeClipTool, {"prompt": "a red umbrella opens"})
    assert result.error is None, result.error
    assert result.variables["status"] == "succeeded"
    assert len(result.blobs) == 1
    assert world.clock.now - start < 30
    # It read no faster than loopling asks: every 5 s at least.
    assert all(s >= api.POLL_SECONDS for s in world.clock.slept)


def test_a_slow_clip_answers_still_being_made_and_the_get_tool_picks_it_up(world):
    start = world.clock.now
    made = world.run(MakeClipTool, {"prompt": "[slow] a glacier calves"})
    assert made.error is None, made.error
    assert world.clock.now - start <= 240
    gen_id = made.variables["generation_id"]
    assert gen_id.startswith("vgen_")
    assert made.variables["status"] == "running"
    assert made.variables["url"] == "" and made.variables["usd_charged"] == 0
    assert made.blobs == []
    assert f"The clip is still being made (running, " in made.text
    assert f"loopling's id for it is {gen_id}" in made.text
    assert '"Get a video clip" with this id returns it once it is ready, at no extra cost.' in made.text
    assert "$0.20 is held for it and billed only if it is made." in made.text

    early = world.run(GetClipTool, {"generation_id": gen_id, "wait": "0"})
    assert early.error is None and early.variables["status"] == "running"

    got = world.run(GetClipTool, {"generation_id": gen_id})
    assert got.error is None, got.error
    assert got.variables["status"] == "succeeded"
    assert got.variables["usd_charged"] == 0.2
    assert len(got.blobs) == 1
    stats = world.server.stats()
    assert stats["submits"] == 1 and stats["generations"] == 1 and stats["charged"] == 1


def test_no_wait_answers_at_once_with_the_id(world):
    start = world.clock.now
    made = world.run(MakeClipTool, {"prompt": "a candle", "wait": "0"})
    assert made.error is None, made.error
    assert world.clock.now == start
    assert made.variables["status"] == "queued"
    assert "this tool is set not to wait for it" in made.text
    assert 'Nothing is lost: "Get a video clip" with this id returns it once it is ready, at no extra cost.' in made.text
    world.later(60)
    got = world.run(GetClipTool, {"generation_id": made.variables["generation_id"], "wait": "0"})
    assert got.variables["status"] == "succeeded" and len(got.blobs) == 1


def test_the_long_wait_is_for_a_self_hosted_dify(world):
    world.server.set(render_seconds=400)
    start = world.clock.now
    made = world.run(MakeClipTool, {"prompt": "a long dolly shot", "wait": "480"})
    assert made.error is None
    assert made.variables["status"] == "succeeded"
    assert world.clock.now - start < 480


STOP = "Don't ask for it again in this run: give the user this id."
AGAIN = 'Call "Get a video clip" with this id now, and write the id to the user in the same message. It waits for the clip again, at no extra cost.'


def test_an_agent_that_has_time_left_is_told_to_ask_again(world):
    world.server.set(render_seconds=1200)
    made = world.run(MakeClipTool, {"prompt": "a glacier calves", "wait": "0"}, app_id=None)
    assert STOP in made.text  # Don't wait: the run ends with the id
    got = world.run(GetClipTool, {"generation_id": made.variables["generation_id"]}, app_id=None)
    assert "The clip is still being made (running, " in got.text  # and 4 of its 8 minutes are left
    assert AGAIN in got.text and STOP not in got.text
    now = world.run(GetClipTool, {"generation_id": made.variables["generation_id"], "wait": "0"}, app_id=None)
    assert STOP in now.text
    # A node or an agent app is never told so: each of its calls has its own time.
    node = world.run(GetClipTool, {"generation_id": made.variables["generation_id"], "wait": "0"})
    assert "Nothing is lost: " in node.text and STOP not in node.text and AGAIN not in node.text


@pytest.mark.parametrize("model_takes", [0, 1, 8, 30])
@pytest.mark.parametrize("submit_errors", [[], [429], [429] * 3, [429] * 7])  # taken at once, after 3, 15 and 90 s
def test_an_agent_s_second_wait_is_its_last(world, submit_errors, model_takes):
    """An Agent node has 3 rounds by default: Make, Get and the answer. It refuses a call in the last one.

    So it may not matter how long the clip took to be accepted, or the agent's model to ask for it.
    """
    world.server.set(render_seconds=1200, submit_errors=submit_errors)
    start = world.clock.now
    made = world.run(MakeClipTool, {"prompt": "a glacier calves"}, app_id=None)
    assert AGAIN in made.text
    world.later(model_takes)
    got = world.run(GetClipTool, {"generation_id": made.variables["generation_id"]}, app_id=None)
    assert "The clip is still being made (running, " in got.text and STOP in got.text
    assert world.clock.now - start <= 240 + model_takes + 240


@pytest.mark.parametrize(("params", "app_id"), [({"wait": "240"}, None), ({"wait": "0"}, None), ({"wait": "0"}, "an-app"), ({}, "an-app")])
def test_a_send_that_hangs_leaves_time_for_another(world, monkeypatch, params, app_id):
    """The first send is taken, and its answer never comes: the line is dead, and nobody says so."""
    through = stand.httpx_handler(world.server, world.serve)

    def handler(request):
        if request.method == "POST" and request.url.path == "/v1/video/generations" and not world.server.generations:
            through(request)
            world.later(request.extensions["timeout"]["read"])
            raise httpx.ReadTimeout("timed out")
        return through(request)

    monkeypatch.setattr(api, "transport", httpx.MockTransport(handler))
    start = world.clock.now
    made = world.run(MakeClipTool, {"prompt": "a glacier calves", **params}, app_id=app_id)
    assert made.error is None, made.error
    assert made.variables["generation_id"].startswith("vgen_") and made.variables["status"] != "unknown"
    stats = world.server.stats()
    assert stats["submits"] == 2 and len(stats["idempotency_keys"]) == 1 and stats["generations"] == 1
    assert world.clock.now - start <= (240 if params.get("wait") != "0" else 90)


def links_are_read_for(world, monkeypatch, seconds, answer=None):
    """loopling reads a picture's link before it answers a submit, for 60 s at most, and again for every send."""
    through = stand.httpx_handler(world.server, world.serve)

    def handler(request):
        if request.method == "POST" and request.url.path == "/v1/video/generations":
            patience = request.extensions["timeout"]["read"]
            world.later(min(seconds, patience))
            if patience < seconds:
                raise httpx.ReadTimeout("timed out")
            if answer:
                return answer
        return through(request)

    monkeypatch.setattr(api, "transport", httpx.MockTransport(handler))


SLOW_LINK = {"prompt": "a glacier calves", "first_frame_url": "https://example.com/slow.png"}


@pytest.mark.parametrize(("params", "app_id"), [({}, None), ({"wait": "0"}, None), ({"wait": "0"}, "an-app"), ({}, "an-app")])
def test_a_picture_link_that_loopling_reads_slowly_is_waited_for(world, monkeypatch, params, app_id):
    links_are_read_for(world, monkeypatch, 59)
    made = world.run(MakeClipTool, {**SLOW_LINK, **params}, app_id=app_id)
    assert made.error is None, made.error
    assert made.variables["generation_id"].startswith("vgen_") and made.variables["status"] != "unknown"
    stats = world.server.stats()
    assert stats["submits"] == 1 and stats["generations"] == 1


@pytest.mark.parametrize(("params", "app_id"), [({}, None), ({"wait": "0"}, "an-app"), ({}, "an-app")])
def test_a_picture_link_that_loopling_gives_up_on_is_refused_in_its_words(world, monkeypatch, params, app_id):
    refusal = {"error": {"type": "invalid_request_error", "code": "reference_unreachable", "param": "first_frame_url",
                         "message": "first_frame_url did not finish downloading within 60 seconds."}}
    links_are_read_for(world, monkeypatch, 61, httpx.Response(400, json=refusal))
    made = world.run(MakeClipTool, {**SLOW_LINK, **params}, app_id=app_id)
    says = made.text if app_id is None else str(made.error)
    assert says.startswith(
        "loopling refused the request (HTTP 400 reference_unreachable, first_frame_url): "
        "first_frame_url did not finish downloading within 60 seconds. Nothing was billed."
    )
    assert (NO_OTHER in says) is (app_id is None)


NO_OTHER = "Don't make another clip in this run, because Dify could end the run before it is ready. Tell the user, who can ask again."


@pytest.mark.parametrize(
    ("prompt", "busy", "says", "no_other"),
    [
        ("[fail] a koi turns", 0, "failed and nothing was billed", True),
        ("a koi turns", 8, "Nothing was billed.", True),           # every send of 90 s answered with a 429
        ("[reject] a koi turns", 0, "Nothing was billed.", False),  # refused at once
    ],
)
def test_after_a_late_error_an_agent_is_told_to_make_no_other_clip(world, prompt, busy, says, no_other):
    """Dify's 600 s cover its whole run, and Get counts them from the clip: one made late in the run would outlast them."""
    world.server.set(submit_errors=[429] * busy)
    told = world.run(MakeClipTool, {"prompt": prompt}, app_id=None)
    assert told.error is None and says in told.text
    assert told.text.endswith(" " + NO_OTHER) is no_other and (NO_OTHER in told.text) is no_other
    # A node is told nothing of it: each of its runs has its own time.
    world.server.set(submit_errors=[429] * busy)
    failed = world.run(MakeClipTool, {"prompt": prompt})
    assert says in str(failed.error) and NO_OTHER not in str(failed.error)
    assert world.server.stats()["charged"] == 0


@pytest.mark.parametrize("off", [0, -300, 300])  # a Dify server's clock can be minutes off, as in Docker after a laptop slept
def test_an_agent_node_s_calls_end_before_dify_ends_the_agent_s_run(world, monkeypatch, off):
    """Its strategy plugin calls the tools inside its own plugin call: Dify's 600 s cover all of them together."""
    monkeypatch.setattr(api, "wall", lambda: world.server.wall() + off)
    world.server.set(render_seconds=1200)
    start = world.clock.now
    made = world.run(MakeClipTool, {"prompt": "a glacier calves", "wait": "480"}, app_id=None)
    assert made.error is None and made.variables["status"] == "running"
    assert AGAIN in made.text and STOP not in made.text
    assert world.clock.now - start <= 240
    gen_id = made.variables["generation_id"]
    for _ in range(6):
        world.later(8)  # the agent's model answers, and asks for the clip again
        got = world.run(GetClipTool, {"generation_id": gen_id, "wait": "480"}, app_id=None)
        assert got.error is None and got.variables["status"] == "running"
        assert f"loopling's id for it is {gen_id}" in got.text and "The clip is still being made (running, " in got.text
        assert STOP in got.text  # or its model asks until Dify's limit of rounds, and the user never sees the id
    assert 480 <= world.clock.now - start < 540
    # A node or an agent app gives each call its own 600 s, so there the wait is the one that was set.
    before = world.clock.now
    world.run(GetClipTool, {"generation_id": gen_id, "wait": "480"})
    assert world.clock.now - before == 480


def test_an_agent_node_s_get_does_not_wait_out_an_outage(world):
    """The clip can't be read, so nothing says how much of the agent's 600 s is left."""
    world.server.set(read_failure="503", fail_reads_for=10_000)
    start = world.clock.now
    made = world.run(MakeClipTool, {"prompt": "a glacier calves"}, app_id=None)
    assert made.error is None and world.clock.now - start <= 240
    for _ in range(4):
        world.later(8)  # the agent's model answers, and asks for the clip again
        before = world.clock.now
        got = world.run(GetClipTool, {"generation_id": made.variables["generation_id"]}, app_id=None)
        # An answer, not an error: an error would reach the agent's model as a stack trace.
        assert got.error is None and world.clock.now - before <= 30
        assert got.text.startswith("loopling could not be read: loopling answered HTTP 503: ")
        assert got.text.endswith(
            f"A clip that was started is not lost: its id is {made.variables['generation_id']}. {STOP} "
            '"Get a video clip" with this id returns the clip later, at no extra cost.'
        )
    assert world.clock.now - start < 540


@pytest.mark.parametrize("created_at", [None, "", "soon", 5, "2026-13-40T00:00:00Z"])
def test_a_clip_that_does_not_say_when_it_was_accepted_counts_as_new(world, created_at):
    with api.Client(None) as client:
        assert client.age({"created_at": created_at}) == 0.0
        assert client.age({}) == 0.0


@pytest.mark.parametrize("date", [None, "", "yesterday", "Thu, 99 Dec 2026 19:11:31 GMT"])
def test_an_answer_without_a_date_leaves_the_clip_s_age_to_this_machine_s_clock(world, date):
    with api.Client(None) as client:
        client._date = date
        assert client.age({"created_at": stand._iso(world.server.wall() - 90)}) == pytest.approx(90, abs=1)


@pytest.mark.parametrize("wait", ["240", "480", "0"])
def test_every_wait_answers_inside_dify_s_limit_even_when_everything_is_slow(world, wait):
    # The clip ends just before the wait does; then the copy into Dify fails, after its own budget.
    world.server.set(render_seconds={"240": 235, "480": 475, "0": 0}[wait], fail_downloads=99)
    start = world.clock.now
    made = world.run(MakeClipTool, {"prompt": "slow everything", "wait": wait})
    assert made.error is None, made.error
    assert world.clock.now - start < LIMITS[wait] - 10


def test_a_call_whose_submit_never_gets_an_answer_still_ends_in_time(world):
    world.server.set(lose_submit_answers=10_000)
    start = world.clock.now
    made = world.run(MakeClipTool, {"prompt": "lost on the way", "wait": "0"})
    assert made.error is None, made.error
    assert world.clock.now - start <= 90
    assert made.variables["status"] == "unknown"


def test_get_refuses_what_is_not_a_clip_id(world):
    result = world.run(GetClipTool, {"generation_id": "film_123"})
    assert isinstance(result.error, Invalid)
    assert "A clip's id starts with vgen_" in str(result.error)


@pytest.mark.parametrize("empty", [None, "", "  "])
def test_get_without_an_id_warns_that_the_clip_may_be_paid_for(world, empty):
    """A workflow that goes on to Get after every status but succeeded brings no id when Make answered unknown."""
    result = world.run(GetClipTool, {"generation_id": empty})
    assert isinstance(result.error, Invalid)
    assert str(result.error) == (
        "No clip id came in. If the make tool answered with the status unknown, the clip may have been accepted: "
        "look at https://loopling.ai/developers/usage before you make it again."
    )
    assert world.loopling_requests == []


def test_get_says_plainly_when_the_account_has_no_such_clip(world):
    result = world.run(GetClipTool, {"generation_id": "vgen_doesnotexist"})
    assert isinstance(result.error, Invalid)
    assert str(result.error) == (
        "loopling has no clip vgen_doesnotexist on this API key's account. "
        "Check the id: it is the generation_id the make tool answered with."
    )


def test_get_reads_again_before_it_gives_up(world):
    made = world.run(MakeClipTool, {"prompt": "a fox", "wait": "0"})
    world.later(60)
    gen = world.server.generations[made.variables["generation_id"]]
    gen.read_fail_until = world.clock.now + 4  # the first read fails, the next works
    got = world.run(GetClipTool, {"generation_id": gen.id, "wait": "0"})
    assert got.error is None, got.error
    assert got.variables["status"] == "succeeded"


def test_a_get_waits_out_failing_reads_inside_its_wait(world):
    made = world.run(MakeClipTool, {"prompt": "a fox", "wait": "0"})
    world.server.generations[made.variables["generation_id"]].read_fail_until = world.clock.now + 100
    got = world.run(GetClipTool, {"generation_id": made.variables["generation_id"]})
    assert got.error is None, got.error
    assert got.variables["status"] == "succeeded" and len(got.blobs) == 1


@pytest.mark.parametrize("wait", ["240", "480", "0"])
def test_a_get_whose_reads_all_fail_raises_in_time_because_reading_is_free(world, wait):
    made = world.run(MakeClipTool, {"prompt": "a fox", "wait": "0"})
    world.server.generations[made.variables["generation_id"]].read_fail_until = world.clock.now + 10_000
    start = world.clock.now
    got = world.run(GetClipTool, {"generation_id": made.variables["generation_id"], "wait": wait})
    assert isinstance(got.error, api.NoAnswer)
    assert "loopling could not be read" in str(got.error)
    assert world.clock.now - start < LIMITS[wait] - 10
    assert world.server.stats()["submits"] == 1


def finished_clip(world):
    """A clip that is made, delivered once and billed."""
    made = world.run(MakeClipTool, {"prompt": "a fox", "wait": "0"})
    gen_id = made.variables["generation_id"]
    world.later(60)
    first = world.run(GetClipTool, {"generation_id": gen_id, "wait": "0"})
    assert first.variables["status"] == "succeeded" and first.variables["usd_charged"] > 0
    return gen_id


def reads_fail(world, gen_id, how, seconds):
    world.server.set(read_failure=how)
    world.server.generations[gen_id].read_fail_until = world.clock.now + seconds


def test_a_refused_read_of_a_billed_clip_says_nothing_about_billing(world):
    gen_id = finished_clip(world)
    reads_fail(world, gen_id, "403", 10_000)
    start = world.clock.now
    got = world.run(GetClipTool, {"generation_id": gen_id})
    assert isinstance(got.error, api.Refused) and got.error.status == 403
    assert str(got.error) == (
        "loopling did not show this clip (HTTP 403 tier_gated): Video needs a paid plan or one completed top-up."
    )
    assert world.clock.now - start < 1  # a refusal is not waited out


@pytest.mark.parametrize("status", ["500", "502", "503", "504"])
def test_a_get_waits_out_an_outage_that_loopling_reports_itself(world, status):
    gen_id = finished_clip(world)
    reads_fail(world, gen_id, status, 60)
    got = world.run(GetClipTool, {"generation_id": gen_id})
    assert got.error is None, got.error
    assert got.variables["status"] == "succeeded" and len(got.blobs) == 1


@pytest.mark.parametrize("status", ["500", "502", "503", "504"])
def test_a_make_waits_out_an_outage_between_its_reads(world, status):
    world.server.set(read_failure=status, fail_reads_for=60)
    made = world.run(MakeClipTool, {"prompt": "a fox"})
    assert made.error is None, made.error
    assert made.variables["status"] == "succeeded" and len(made.blobs) == 1
    assert world.server.stats()["submits"] == 1


def test_an_outage_that_outlasts_the_wait_keeps_to_what_is_known(world):
    gen_id = finished_clip(world)
    reads_fail(world, gen_id, "503", 10_000)
    got = world.run(GetClipTool, {"generation_id": gen_id})
    assert isinstance(got.error, api.NoAnswer)
    assert str(got.error) == (
        "loopling could not be read: loopling answered HTTP 503: "
        "Request admission is temporarily unavailable. Retry in a few seconds. "
        f"A clip that was started is not lost: get it later with the same id, {gen_id}."
    )

    world.server.set(read_failure="503", fail_reads_for=10_000)
    made = world.run(MakeClipTool, {"prompt": "a fox"})
    assert made.error is None, made.error
    assert "could not be read while the clip was being made (loopling answered HTTP 503:" in made.text
    assert "Nothing was billed" not in made.text and "refused" not in made.text
