"""loopling behind Hermes's ``video_generate`` tool."""

from __future__ import annotations

import logging
from typing import Any

from hermes_sdk import Services
from hermes_sdk.providers import VideoGenProvider, interrupted, video_error, video_result

from .catalog import Catalog
from .client import Client, NoAnswer, Refused, Stopped, sentence
from .jobs import Job, Jobs

logger = logging.getLogger(__name__)

KEY_NAME = "LOOPLING_API_KEY"
KEYS_PAGE = "https://loopling.ai/developers/keys"
DEFAULT_MODEL = "seedance-2.5-flash"
DEFAULT_SECONDS = 5
AGAIN = "Call again with exactly the same arguments: that collects this video instead of paying for a new one."


class LooplingVideo(VideoGenProvider):
    name = "loopling"
    display_name = "loopling"

    def __init__(self, services: Services) -> None:
        self._services = services
        self._catalog = Catalog(services)
        self._jobs = Jobs(services)

    def _api_key(self) -> str:
        return (self._services.secrets.get(KEY_NAME) or "").strip()

    def is_available(self) -> bool:
        return bool(self._api_key())

    def get_setup_schema(self) -> dict[str, Any]:
        return {
            "name": "loopling", "badge": "paid",
            "tag": "Text-to-video, image-to-video and reference images; uses LOOPLING_API_KEY",
            "env_vars": [{"key": KEY_NAME, "prompt": "loopling API key", "url": KEYS_PAGE}],
        }

    def list_models(self) -> list[dict[str, Any]]:
        return [model.picker_row() for model in self._catalog.models()]

    def default_model(self) -> str:
        ids = [model.id for model in self._catalog.models()]
        return DEFAULT_MODEL if DEFAULT_MODEL in ids or not ids else ids[0]

    def capabilities(self) -> dict[str, Any]:
        """What the models on sale take between them. loopling checks a request against its own model, free of charge."""
        models = self._catalog.models()
        common = {
            "supports_audio": True, "supports_seed": True, "supports_end_image": True, "supports_negative_prompt": False,
            "supports_upscale": False, "aspect_ratio_follows_input": True, "strict_duration": True, "strict_controls": True,
            "description_notes": [
                "resolutions, aspect ratios and lengths differ by model: a call the configured model cannot take is refused "
                "with the reason and is not charged",
                "if a call times out or is stopped, call again with exactly the same arguments to collect the same video "
                "instead of paying for a new one",
            ],
        }
        if not models:  # The list could not be read: what nearly every model takes.
            return {
                **common, "modalities": ["text", "image"], "aspect_ratios": ["16:9", "9:16", "1:1"],
                "resolutions": ["480p", "720p", "1080p"], "min_duration": 4, "max_duration": 15, "max_reference_images": 0,
            }
        return {
            **common, "modalities": ["text", "image"] if any(model.first_frame for model in models) else ["text"],
            "aspect_ratios": list(dict.fromkeys(ratio for model in models for ratio in model.aspect_ratios)),
            "resolutions": list(dict.fromkeys(size for model in models for size in model.resolutions)),
            "min_duration": min(model.min_seconds for model in models),
            "max_duration": max(model.max_seconds for model in models),
            "max_reference_images": max(model.images for model in models),
        }

    def generate(
        self, prompt: str, *, model: str | None = None, image_url: str | None = None,
        reference_image_urls: list[str] | None = None, duration: int | None = None, aspect_ratio: str | None = None,
        resolution: str | None = None, negative_prompt: str | None = None, audio: bool | None = None,
        seed: int | None = None, end_image_url: str | None = None, **kwargs: Any,
    ) -> dict[str, Any]:
        del negative_prompt, kwargs  # Not advertised.
        model = model or self.default_model()

        def failed(message: str, error_type: str, **facts: Any) -> dict[str, Any]:
            return {
                **video_error(
                    error=message, error_type=error_type, provider=self.name, model=model, prompt=prompt,
                    aspect_ratio=aspect_ratio or "",
                ),
                **{name: value for name, value in facts.items() if value is not None},
            }

        api_key = self._api_key()
        if not api_key:
            return failed(f"{KEY_NAME} is not set. Create a key at {KEYS_PAGE} and enter it in `hermes tools`.", "auth_required")
        client = Client(self._services, api_key)
        try:
            body = {
                "model": model, "prompt": prompt, "duration": duration or DEFAULT_SECONDS, "resolution": resolution,
                "aspect_ratio": aspect_ratio, "generate_audio": audio, "seed": seed,
                "first_frame_url": client.upload(image_url) if image_url else None,
                "last_frame_url": client.upload(end_image_url) if end_image_url else None,
                "reference_image_urls": [client.upload(image) for image in reference_image_urls or []] or None,
                "metadata": {"client": "hermes-agent"},
            }
        except (OSError, ValueError) as exc:
            return failed(f"An input image could not be read: {exc}", "invalid_request")
        except (Refused, NoAnswer) as exc:
            return failed(f"An input image could not be uploaded, so no video was requested: {exc}", "api_error")
        body = {name: value for name, value in body.items() if value is not None}

        with self._jobs.claim(api_key, body) as job:
            try:
                answer = self._finish(client, body, job)
            except Stopped:
                return failed(f"Stopped before the video was ready. {AGAIN}", "interrupted", job_id=job.id)
            except NoAnswer as exc:
                return failed(
                    f"loopling gave no clear answer ({exc}), so the video may still be made. {AGAIN}", "timeout", job_id=job.id
                )
            except Refused as exc:
                if (exc.settled and not job.id) or exc.code == "generation_not_found":
                    job.forget()
                    return failed(str(exc), "api_error")
                accepted = "It accepted this video earlier" if job.id else "An earlier attempt at this video got no answer"
                return failed(f"{exc} {accepted}, so the video may still be made. {AGAIN}", "api_error", job_id=job.id)

            facts = {"job_id": job.id, "seed": answer.get("seed")}
            if answer.get("usd_payg_charged") is not None:  # Only what loopling says it charged, never a guess.
                facts["cost_usd"] = answer["usd_payg_charged"]
            video = answer.get("video") or {}
            if answer["status"] != "succeeded" or not video.get("url"):
                job.forget()
                without_reason = "It was cancelled." if answer["status"] == "cancelled" else "Its file is no longer available."
                reason = (answer.get("error") or {}).get("message") or without_reason
                return failed(f"loopling did not deliver the video: {sentence(reason)}", "job_failed", **facts)
            try:
                saved = self._services.media.cache("video", video["url"])
            except Exception as exc:  # Whatever failed, the clip is made and its link works.
                logger.warning("loopling %s: the video could not be saved: %s", job.id, type(exc).__name__)
                saved = video["url"]
                until = video.get("expires_at")
                facts["note"] = f"The file could not be saved; `video` is a link that works until {until}. {AGAIN}"
            else:
                if not interrupted():  # Hermes has given up on this call, so nobody sees the result: keep it for the next.
                    job.forget()
            return video_result(
                video=saved, model=model, prompt=prompt, modality="image" if image_url else "text",
                aspect_ratio=str(video.get("aspect_ratio") or aspect_ratio or ""),
                duration=int(video.get("duration_seconds") or 0), provider=self.name,
                extra={**facts, "resolution": video.get("resolution") or resolution},
            )

    @staticmethod
    def _finish(client: Client, body: dict[str, Any], job: Job) -> dict[str, Any]:
        """The final state of this generation, submitting it only if no earlier call already did."""
        if job.id:
            return client.wait(job.id)
        job.keep()  # Before the request leaves: whatever happens next, the same request finds the same key.
        accepted = client.submit(body, job.key, repeated=job.known)
        job.keep(accepted["id"])
        return client.wait(accepted["id"], accepted)
