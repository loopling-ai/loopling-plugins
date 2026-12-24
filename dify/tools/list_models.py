"""loopling's video models, each with its live price a second and what it takes."""

from __future__ import annotations

from collections.abc import Generator
from typing import Any

from dify_plugin import Tool
from dify_plugin.entities.tool import ToolInvokeMessage

from loopling import answers, api, catalog


class ListModelsTool(Tool):
    def _invoke(self, tool_parameters: dict[str, Any]) -> Generator[ToolInvokeMessage, None, None]:
        yield from answers.in_plain_words(self, self._list())

    def _list(self) -> Generator[ToolInvokeMessage, None, None]:
        with api.Client(None) as client:
            models = catalog.load(client)
        described = [catalog.describe(m) for m in models]
        lines = []
        for model, info in zip(models, described):
            seconds = info["seconds"]
            length = f"{seconds['min']}–{seconds['max']} s" if seconds else "length not listed"
            cap = info["reference_pictures"]
            refs = "no reference pictures" if cap == 0 else f"up to {cap} reference pictures" if cap else "reference pictures"
            first = "a first frame" if info["first_frame"] else "no first frame"
            sound = "always with sound" if info["sound_always"] else "sound on or off"
            state = "" if info["available"] else " (unavailable now)"
            lines.append(
                f"- {info['name']} ({info['id']}){state}: {catalog.price_line(model)}; {length}; "
                f"{', '.join(info['aspect_ratios']) or 'ratios not listed'}; {first}; {refs}; {sound}."
            )
        text = "loopling's video models, prices in US dollars a second, read just now:\n" + "\n".join(lines)
        yield self.create_text_message(text)
        yield self.create_json_message({"models": described})
