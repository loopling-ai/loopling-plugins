"""Get a clip by its id: the one the make tool answered with while it was still being made."""

from __future__ import annotations

import re
from collections.abc import Generator
from typing import Any

from dify_plugin import Tool
from dify_plugin.entities.tool import ToolInvokeMessage

from loopling import answers, api, settings
from loopling.catalog import Invalid

_ID = re.compile(r"^vgen_[A-Za-z0-9_-]{1,128}$")
READ_SECONDS = 30.0


class GetClipTool(Tool):
    def _invoke(self, tool_parameters: dict[str, Any]) -> Generator[ToolInvokeMessage, None, None]:
        yield from answers.in_plain_words(self, self._get(tool_parameters))

    def _get(self, tool_parameters: dict[str, Any]) -> Generator[ToolInvokeMessage, None, None]:
        started = api.monotonic()
        generation_id = settings.text(tool_parameters.get("generation_id"))
        if not generation_id:
            raise Invalid(
                "No clip id came in. If the make tool answered with the status unknown, the clip may have been accepted: "
                "look at https://loopling.ai/developers/usage before you make it again."
            )
        if not _ID.match(generation_id):
            raise Invalid(
                "A clip's id starts with vgen_: use the generation_id the make tool answered with; "
                f"got {generation_id[:60]!r}."
            )
        in_an_app = answers.called_by_an_app(self)
        wait = settings.wait_seconds(tool_parameters.get("wait"), in_an_app=in_an_app)
        with api.Client(self.runtime.credentials.get("api_key")) as client:
            # A loopling that cannot be read for a while is waited out like a clip still being made. Not in an
            # agent's run: how much of it is left shows only in the clip's age, so an unread clip gets no long wait.
            patience = max(wait, READ_SECONDS) if in_an_app else READ_SECONDS
            generation = self._first_read(client, generation_id, until=started + patience, in_an_app=in_an_app)
            problem = None
            last = not in_an_app and not wait
            if wait and generation.get("status") not in api.FINAL:
                until = started + wait
                if not in_an_app:  # The agent's run is as old as a clip it made: end this wait while Dify still lets it answer.
                    run_ends = api.monotonic() + settings.AGENT_RUN_SECONDS - client.age(generation)
                    last = run_ends - until <= settings.AGENT_LEAST_WAIT
                    until = min(until, run_ends)
                generation, problem = client.follow(generation, until=until)
            status = generation.get("status")
            if status == "succeeded":
                yield from answers.ready(self, client, generation, until=started + max(wait, READ_SECONDS) + settings.COPY_SECONDS)
            elif status in ("failed", "cancelled"):
                yield from answers.ended(self, generation)
            else:
                yield from answers.being_made(self, generation, problem=problem, waited=bool(wait), last=last)

    @staticmethod
    def _first_read(client: api.Client, generation_id: str, *, until: float, in_an_app: bool) -> dict[str, Any]:
        """Read until it works or `until` passes.

        Reading costs nothing, so a read that still fails at the end may fail the node: a retry is harmless.
        """
        problem = ""
        pause = 2.0
        while True:
            try:
                return client.generation(generation_id)
            except api.Refused as exc:
                if exc.status == 404:
                    raise Invalid(
                        f"loopling has no clip {generation_id} on this API key's account. "
                        "Check the id: it is the generation_id the make tool answered with."
                    ) from None
                raise
            except api.NoAnswer as exc:
                problem = str(exc)
            if api.monotonic() + pause > until:
                break
            api.sleep(pause)
            pause = min(pause * 2, 15.0)
        later = (
            f"get it later with the same id, {generation_id}" if in_an_app
            else f"its id is {generation_id}. {answers.STOP_ASKING}, at no extra cost"
        )
        raise api.NoAnswer(f"loopling could not be read: {problem.rstrip('.')}. A clip that was started is not lost: {later}.")
