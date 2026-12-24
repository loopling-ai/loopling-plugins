"""Make one video clip on loopling, and wait for it as long as a plugin call may last."""

from __future__ import annotations

import uuid
from collections.abc import Generator
from typing import Any

from dify_plugin import Tool
from dify_plugin.entities import I18nObject, ParameterOption
from dify_plugin.entities.tool import ToolInvokeMessage

from loopling import answers, api, catalog, pictures, settings
from loopling.catalog import Invalid


class MakeClipTool(Tool):
    def _invoke(self, tool_parameters: dict[str, Any]) -> Generator[ToolInvokeMessage, None, None]:
        yield from answers.in_plain_words(self, self._make(tool_parameters))

    def _make(self, p: dict[str, Any]) -> Generator[ToolInvokeMessage, None, None]:
        started = api.monotonic()
        prompt = settings.text(p.get("prompt"))
        if not prompt:
            raise Invalid("Write a prompt: what happens in the clip.")
        model_id = settings.text(p.get("model_id")) or settings.text(p.get("model")) or catalog.DEFAULT_MODEL
        resolution = settings.text(p.get("resolution")) or "480p"
        seconds = settings.whole_seconds(p.get("duration"), 5)
        aspect_ratio = settings.text(p.get("aspect_ratio")) or None
        sound = settings.flag(p.get("sound"), True)
        in_an_app = answers.called_by_an_app(self)
        wait = settings.wait_seconds(p.get("wait"), in_an_app=in_an_app)

        first_files = pictures.as_files(p.get("first_frame"))
        first_link = settings.text(p.get("first_frame_url"))
        reference_files = pictures.as_files(p.get("reference_pictures"))
        reference_links = pictures.split_links(p.get("reference_picture_urls"))
        if len(first_files) > 1 or (first_files and first_link):
            raise Invalid("Give one first frame: a file or a link, not both.")
        has_first = bool(first_files or first_link)
        picture_count = len(reference_files) + len(reference_links)
        if has_first and picture_count:
            raise Invalid("Send a first frame or reference pictures, not both: loopling takes one or the other in a clip.")

        # In an agent's run a clip is accepted within less than settings.AGENT_LEAST_WAIT, or not at all.
        submit_until = started + (max(wait, settings.SUBMIT_SECONDS) if in_an_app else settings.SUBMIT_SECONDS)
        with api.Client(self.runtime.credentials.get("api_key")) as client:
            try:
                models: list[dict[str, Any]] | None = catalog.load(client)
            except api.LooplingError:
                models = None  # The list is only for checking first; loopling checks every clip itself.
            if models is not None:
                catalog.check(
                    catalog.find(models, model_id), model_id, models,
                    resolution=resolution, seconds=seconds, aspect_ratio=aspect_ratio, sound=sound,
                    prompt=prompt, first_frame=has_first, pictures=picture_count,
                )

            links = [pictures.check_link(first_link, "The first frame link")] if first_link else []
            links += [pictures.check_link(link, f"Reference link {i + 1}") for i, link in enumerate(reference_links)]

            body: dict[str, Any] = {
                "model": model_id,
                "prompt": prompt,
                "resolution": resolution,
                "duration": seconds,
                "generate_audio": sound,
                "metadata": api.METADATA,
            }
            if aspect_ratio:
                body["aspect_ratio"] = aspect_ratio
            if has_first:
                body["first_frame_url"] = (
                    pictures.upload_file(client, first_files[0], pictures.file_label(first_files[0], "The first frame"), until=submit_until)
                    if first_files else links[0]
                )
            elif picture_count:
                uploaded = [
                    pictures.upload_file(client, f, pictures.file_label(f, f"Reference picture {i + 1}"), until=submit_until)
                    for i, f in enumerate(reference_files)
                ]
                body["reference_image_urls"] = uploaded + links

            idempotency_key = f"dify-{uuid.uuid4().hex}"
            try:
                generation = client.submit(body, idempotency_key, until=submit_until)
            except api.Unclear as exc:
                yield from answers.unclear(self, idempotency_key, str(exc))
                return
            except api.LooplingError:
                raise  # Refused, or never sent: nothing was billed.
            except Exception as exc:  # noqa: BLE001 - it broke on an answer, so the clip may have been accepted
                yield from answers.unclear(self, idempotency_key, type(exc).__name__)
                return

            # loopling has accepted the clip. From here on nothing but a clip loopling reports as
            # failed (never billed) may leave this tool: Dify's retry would buy a second one.
            try:
                yield from self._after_acceptance(client, generation, started, wait)
            except answers.ClipFailed:
                raise
            except Exception as exc:  # noqa: BLE001 - see above
                yield from answers.accepted_anyway(self, generation, type(exc).__name__)

    def _after_acceptance(
        self, client: api.Client, generation: dict[str, Any], started: float, wait: int
    ) -> Generator[ToolInvokeMessage, None, None]:
        if wait == 0 and generation.get("status") not in api.FINAL:
            yield from answers.being_made(self, generation, problem=None, waited=False, last=True)
            return
        generation, problem = client.follow(generation, until=started + wait)
        status = generation.get("status")
        if status == "succeeded":
            yield from answers.ready(self, client, generation, until=started + max(wait, settings.SUBMIT_SECONDS) + settings.COPY_SECONDS)
        elif status in ("failed", "cancelled"):
            yield from answers.ended(self, generation)
        else:
            yield from answers.being_made(self, generation, problem=problem, waited=True, last=False)

    def _fetch_parameter_options(self, parameter: str) -> list[ParameterOption]:
        if parameter != "model":
            return []
        try:
            with api.Client(None) as client:
                models = catalog.load(client)
        except api.LooplingError:
            models = []
        if not models:
            label = I18nObject(
                en_US=f"{catalog.DEFAULT_MODEL} (loopling's list could not be read)",
                zh_Hans=f"{catalog.DEFAULT_MODEL}（无法读取 loopling 的模型列表）",
            )
            return [ParameterOption(value=catalog.DEFAULT_MODEL, label=label)]
        return [ParameterOption(value=m["id"], label=I18nObject(**catalog.option_label(m))) for m in catalog.ordered(models)]
