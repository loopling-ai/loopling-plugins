"""What the make and get tools answer: a video file, five output variables, a text and the JSON.

Once loopling has accepted a clip, every answer here is an answer, never an exception:
Dify's "retry on failure" runs a failed node again, and for the make tool that would buy
a second clip. The one exception is a clip loopling reports as failed or cancelled,
which is never billed (see ClipFailed).
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from dify_plugin import Tool
from dify_plugin.entities.tool import ToolInvokeMessage

from loopling import api, settings
from loopling.catalog import Invalid, dollars

# The largest clip handed to Dify as a file. Dify refuses a larger plugin file: Dify 1.11 takes 30 MB, later
# ones what PLUGIN_MAX_FILE_SIZE says, in bytes. A server set to 30000000 takes everything up to this.
FILE_LIMIT = 30_000_000
TOO_LARGE = "It is larger than the 30 MB this plugin hands to Dify as a file, so it comes as a link"
GET_TOOL = '"Get a video clip"'
# What an agent is told when its run has no time for another wait.
STOP_ASKING = f"Don't ask for it again in this run: give the user this id. {GET_TOOL} with this id returns the clip later"

# What an agent is told after an error when its run has no time for another clip.
NO_OTHER_CLIP = "Don't make another clip in this run, because Dify could end the run before it is ready. Tell the user, who can ask again."


class ClipFailed(Exception):
    """loopling reports the clip failed or was cancelled. Nothing was billed for it."""


def _video(generation: dict[str, Any]) -> dict[str, Any]:
    video = generation.get("video")
    return video if isinstance(video, dict) else {}


def _number(value: Any) -> float:
    try:
        return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else 0.0
    except OverflowError:
        return 0.0


def outputs(generation: dict[str, Any]) -> dict[str, Any]:
    video = _video(generation)
    request = generation.get("request") if isinstance(generation.get("request"), dict) else {}
    seconds = video.get("duration_seconds", request.get("duration"))
    url = video.get("url")
    return {
        "url": url if isinstance(url, str) and generation.get("status") == "succeeded" else "",
        "generation_id": str(generation.get("id") or ""),
        "status": str(generation.get("status") or "unknown"),
        "seconds": _number(seconds),
        "usd_charged": _number(generation.get("usd_payg_charged")),
    }


def _variables(tool: Tool, values: dict[str, Any]) -> Iterator[ToolInvokeMessage]:
    for name, value in values.items():
        yield tool.create_variable_message(name, value)


def _when(value: Any) -> str:
    return value.replace("T", " ")[:16] + " UTC" if isinstance(value, str) and "T" in value else "its expiry"


def _summary(generation: dict[str, Any]) -> str:
    video = _video(generation)
    parts = []
    seconds = video.get("duration_seconds")
    if isinstance(seconds, (int, float)):
        parts.append(f"{seconds:g} s")
    if isinstance(video.get("resolution"), str):
        parts.append(video["resolution"])
    parts.append(f"{dollars(_number(generation.get('usd_payg_charged')))} billed")
    return ", ".join(parts)


def _held(generation: dict[str, Any]) -> str:
    held = _number(generation.get("usd_payg_reserved"))
    return f" {dollars(held)} is held for it and billed only if it is made." if held else ""


def _common(tool: Tool, generation: dict[str, Any], text: str, values: dict[str, Any] | None = None) -> Iterator[ToolInvokeMessage]:
    yield from _variables(tool, values or outputs(generation))
    yield tool.create_text_message(text)
    yield tool.create_json_message(generation)


def called_by_an_app(tool: Tool) -> bool:
    """Whether a node or an agent app called the tool itself, and not another plugin.

    Dify names the app then. It names none when an agent strategy calls, the plugin behind an Agent
    node: that one cannot read a video file from a tool, and drops the whole answer as a "tool invoke
    error". The agent would never learn of the clip it bought, and might buy it again.
    """
    return bool(getattr(tool.session, "app_id", None))


def in_plain_words(tool: Tool, messages: Iterator[ToolInvokeMessage]) -> Iterator[ToolInvokeMessage]:
    """A tool's answer as it is; for the plugin behind an Agent node, an error as an answer too.

    No retry hangs on an error there, and it would reach the agent's model as a page of stack trace with
    these words at its end: the model might take a clip that is paid for as lost, and buy it again.
    """
    started = api.monotonic()
    try:
        yield from messages
    except (Invalid, ClipFailed, api.LooplingError) as exc:
        if called_by_an_app(tool):
            raise
        late = isinstance(exc, ClipFailed) or api.monotonic() - started > settings.AGENT_LATE_ERROR
        yield tool.create_text_message(f"{exc} {NO_OTHER_CLIP}" if late else str(exc))


def ready(tool: Tool, client: api.Client, generation: dict[str, Any], *, until: float) -> Iterator[ToolInvokeMessage]:
    """A clip that succeeded: the file when the caller can take it, its link in every case."""
    video = _video(generation)
    gen_id = generation.get("id")
    url = video.get("url")
    if not isinstance(url, str) or not url:
        text = (
            f"loopling has no file to give for clip {gen_id}: it was deleted, or it is an older clip that you can open "
            "again on https://loopling.ai/developers/usage. Nothing more is billed."
        )
        yield from _common(tool, generation, text)
        return
    expires = _when(video.get("expires_at"))
    size = video.get("size_bytes")
    why = ""
    data = b""
    if not called_by_an_app(tool):
        pass  # The link below is the whole answer.
    elif isinstance(size, int) and size > FILE_LIMIT:
        why = TOO_LARGE
    else:
        try:
            data = client.download(url, max_bytes=FILE_LIMIT, until=until)
        except api.TooLarge:
            why = TOO_LARGE
        except api.LooplingError as exc:
            why = (
                f"It could not be copied into Dify ({exc}), so it comes as a link; "
                f"{GET_TOOL} with id {gen_id} tries again at no cost"
            )
    if data:
        content_type = video.get("content_type") if isinstance(video.get("content_type"), str) else "video/mp4"
        extension = "mov" if content_type == "video/quicktime" else "mp4"
        yield tool.create_blob_message(data, meta={"mime_type": content_type, "filename": f"{gen_id}.{extension}"})
    # The link stands in every answer, and the text never says the file is attached: an agent app
    # before Dify 1.15 attaches only pictures to its reply, so there the link is all a person gets.
    # Words follow the link: an agent gets this text and the JSON joined with nothing between them.
    note = f" {why}." if why else ""
    text = f"Your clip is ready: {_summary(generation)}.{note} Watch or download it: {url} (the link works until {expires})."
    yield from _common(tool, generation, text)


def being_made(
    tool: Tool, generation: dict[str, Any], *, problem: str | None, waited: bool, last: bool
) -> Iterator[ToolInvokeMessage]:
    """A clip that has not ended yet when this call has to answer.

    The plugin behind an Agent node refuses the tool call of its last round and answers with that: the user
    would never see the id. So its model is told to write the id down as it asks again, and, when its run
    has no time for another wait (`last`), to stop asking.
    """
    gen_id = generation.get("id")
    status = generation.get("status")
    progress = generation.get("progress")
    state = f"{status}, {progress}%" if isinstance(progress, (int, float)) else str(status)
    if problem:
        head = f"loopling could not be read while the clip was being made ({problem})"
    elif waited:
        head = f"The clip is still being made ({state})"
    else:
        head = f"The clip was accepted and is being made ({state}); this tool is set not to wait for it"
    if called_by_an_app(tool):
        then = f"Nothing is lost: {GET_TOOL} with this id returns it once it is ready"
    elif last:
        then = STOP_ASKING
    else:
        then = f"Call {GET_TOOL} with this id now, and write the id to the user in the same message. It waits for the clip again"
    text = f"{head}. loopling's id for it is {gen_id}. {then}, at no extra cost.{_held(generation)}"
    yield from _common(tool, generation, text)


def failed(generation: dict[str, Any]) -> ClipFailed:
    error = generation.get("error") if isinstance(generation.get("error"), dict) else {}
    status = generation.get("status")
    if status == "cancelled":
        return ClipFailed(f"The clip {generation.get('id')} was cancelled before it was made. Nothing was billed.")
    code = error.get("code") or "failed"
    reason = f", {error['reason']}" if isinstance(error.get("reason"), str) else ""
    param = f" ({error['param']})" if isinstance(error.get("param"), str) else ""
    advice = (
        "Making it again may work."
        if error.get("retryable") is True
        else "Change what the message names before making it again."
    )
    return ClipFailed(
        f"The clip {generation.get('id')} failed and nothing was billed: {api.sentence(error.get('message'))}"
        f" (loopling: {code}{reason}{param}). {advice}"
    )


def ended(tool: Tool, generation: dict[str, Any]) -> Iterator[ToolInvokeMessage]:
    """A clip that failed or was cancelled raises, because that is never billed.

    Should loopling ever report a cost on one, it is answered instead, so a retry buys nothing.
    """
    billed = _number(generation.get("usd_payg_charged"))
    if not billed:
        raise failed(generation)
    text = (
        f"The clip {generation.get('id')} ended {generation.get('status')}, and loopling reports "
        f"{dollars(billed)} billed for it. Ask loopling about it at hello@loopling.ai with this id."
    )
    yield from _common(tool, generation, text)


def unclear(tool: Tool, idempotency_key: str, problem: str) -> Iterator[ToolInvokeMessage]:
    """A submit with no clear answer. It may have been accepted, so this is no error."""
    text = (
        f"loopling did not answer clearly ({problem.rstrip('.')}). The clip may have been accepted and may be billed. "
        "Don't make it again before you have looked at https://loopling.ai/developers/usage, or you may pay for two. "
        f"This answer is no error, so that Dify does not retry it by itself. Idempotency key of this request: {idempotency_key}."
    )
    values = {"url": "", "generation_id": "", "status": "unknown", "seconds": 0.0, "usd_charged": 0.0}
    yield from _variables(tool, values)
    yield tool.create_text_message(text)
    yield tool.create_json_message({"status": "unknown", "idempotency_key": idempotency_key, "problem": problem})


def accepted_anyway(tool: Tool, generation: dict[str, Any], problem: str) -> Iterator[ToolInvokeMessage]:
    """The last guard: something broke after loopling accepted the clip. Answer with what is known."""
    gen_id = generation.get("id")
    text = (
        f"loopling accepted the clip as {gen_id}, but this plugin hit an error after that ({problem}). "
        f"Nothing is lost: {GET_TOOL} with this id returns the clip, at no extra cost."
    )
    yield from _common(tool, generation, text)
