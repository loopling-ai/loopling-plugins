"""The «loopling Video» node."""

import codecs
import hashlib
import io
import os
import tempfile
from pathlib import Path
from typing import Any, Optional

import PIL.Image

from invokeai.app.invocations.primitives import VideoOutput
from invokeai.app.services.session_processor.session_processor_common import CanceledException
from invokeai.app.services.video_records.video_records_common import VideoRecordNotFoundException
from invokeai.app.services.videos.videos_common import VideoDTO
from invokeai.app.util.video_thumbnails import probe_video
from invokeai.invocation_api import (
    BaseInvocation,
    Bottleneck,
    ImageField,
    InputField,
    InvocationContext,
    MetadataField,
    UIComponent,
    WithBoard,
    WithMetadata,
    invocation,
)

from .client import Client, LooplingError, NoAnswer, Refused, Stopped, sentence
from .clips import Clip, Clips
from .models import AUTO, ModelList

FOLDER = Path(__file__).resolve().parent
KEY_NAME = "LOOPLING_API_KEY"
KEY_FILE = FOLDER / "api_key.txt"
KEYS_PAGE = "https://loopling.ai/developers/keys"
PICTURE_LIMIT = 20 * 1024 * 1024
AGAIN = "Retry it in the queue: with the same inputs the node collects this clip instead of paying for a new one."

MODELS = ModelList()
CLIPS = Clips(FOLDER / "clips.json")


def read_key() -> str:
    """The API key. It is never a field: fields are written into workflows and into the files made with them."""
    key = os.environ.get(KEY_NAME, "").strip()
    if not key and KEY_FILE.is_file():
        raw = KEY_FILE.read_bytes()
        utf16 = raw.startswith((codecs.BOM_UTF16_LE, codecs.BOM_UTF16_BE))  # What ">" writes in Windows PowerShell.
        key = raw.decode("utf-16" if utf16 else "utf-8-sig", errors="replace").strip()
    if not key:
        raise LooplingError(f"No loopling API key. Create one at {KEYS_PAGE}, then set {KEY_NAME} or save it in {KEY_FILE}.")
    if not (key.isascii() and key.isprintable() and " " not in key):
        raise LooplingError(f"What {KEY_NAME} or {KEY_FILE} holds is not an API key. It must be the key alone, on one line.")
    return key


def dropdown(options: list[str], default: str, labels: dict[str, str] | None = None, **field: Any) -> Any:
    """A choice for the editor alone. The server takes any text, so a choice no longer on offer is refused in words."""
    made = InputField(default=default if default in options else options[0], ui_choice_labels=labels, **field)
    made.json_schema_extra["enum"] = options
    return made


def pixels_only(picture: PIL.Image.Image) -> bytes:
    """The picture as a file without anything else: InvokeAI's own files carry the workflow, photos the place."""
    clean = PIL.Image.new("RGB", picture.size)
    clean.paste(picture)
    for kind, options in (("PNG", {}), ("JPEG", {"quality": 95})):
        file = io.BytesIO()
        clean.save(file, kind, **options)
        if file.tell() <= PICTURE_LIMIT:
            break
    return file.getvalue()


@invocation(
    "loopling_video",
    title="loopling Video",
    tags=["loopling", "video", "text-to-video", "image-to-video"],
    category="video",
    version="1.0.0",
    bottleneck=Bottleneck.Network,
)
class LooplingVideoInvocation(BaseInvocation, WithMetadata, WithBoard):
    """Make a video clip from a prompt or a first frame at loopling.ai. It is a paid service: your account pays per clip."""

    prompt: str = InputField(
        default="", description="What happens in the clip. It is sent to loopling.ai.", ui_component=UIComponent.Textarea
    )
    model: str = dropdown(
        list(MODELS.models()),
        "seedance-2.5-flash",
        {model.id: model.label for model in MODELS.models().values()},
        description="Each model has its own lengths, resolutions and price: https://loopling.ai/developers/pricing",
    )
    resolution: str = dropdown(
        MODELS.resolutions(), "720p", description="Each model renders some of these. The price goes up with the resolution."
    )
    duration: int = InputField(default=5, ge=1, title="Duration (Seconds)", description="The price is per second.")
    aspect_ratio: str = dropdown(
        MODELS.aspect_ratios(),
        AUTO,
        {AUTO: "Auto"},
        description="Auto takes the shape of the first frame, or 16:9 without one.",
    )
    first_frame: Optional[ImageField] = InputField(
        default=None, description="The picture the clip starts on. It is sent to loopling.ai."
    )
    last_frame: Optional[ImageField] = InputField(
        default=None, description="The picture the clip ends on, beside a first frame. It is sent to loopling.ai."
    )
    sound: bool = InputField(default=True, description="Sound with the clip. Some models cannot leave it out.")

    def invoke(self, context: InvocationContext) -> VideoOutput:
        client = Client(read_key(), context.util.is_canceled, context.logger.info)
        frames = {
            name: context.images.get_pil(frame.image_name, mode="RGB")
            for name, frame in (("first_frame", self.first_frame), ("last_frame", self.last_frame)) if frame
        }
        request = {
            "model": self.model, "prompt": self.prompt, "resolution": self.resolution, "duration": self.duration,
            "aspect_ratio": self.aspect_ratio, "sound": self.sound,
            "user": context._data.queue_item.user_id,  # Each person has their own, as in InvokeAI's node cache.
            **{name: hashlib.sha256(b"%d %d " % frame.size + frame.tobytes()).hexdigest() for name, frame in frames.items()},
        }

        def wait() -> None:
            context.util.signal_progress("Another run is making this clip")
            client.pause(1.0)

        try:
            with CLIPS.claim(request, wait) as clip:
                return VideoOutput.build(self._had(clip, context) or self._bought(client, clip, frames, context))
        except Stopped:
            raise CanceledException from None

    @staticmethod
    def _had(clip: Clip, context: InvocationContext) -> VideoDTO | None:
        """The clip these inputs made before, for as long as it is in the gallery."""
        if not clip.video:
            return None
        try:
            video = context.videos.get_dto(clip.video)
        except VideoRecordNotFoundException:
            CLIPS.forget(clip)
            return None
        context.logger.info(f"loopling {clip.id}: these inputs made this clip before, so nothing is bought")
        return video

    def _bought(
        self, client: Client, clip: Clip, frames: dict[str, PIL.Image.Image], context: InvocationContext
    ) -> VideoDTO:
        try:
            job = self._made(client, clip, frames, context)
        except Stopped:
            self._drop(client, clip, context)
            raise
        except NoAnswer as exc:
            raise LooplingError(f"loopling gave no clear answer ({exc}). {_charge(clip)}") from exc
        except Refused as exc:
            if exc.settled:
                CLIPS.forget(clip)
            raise LooplingError(_explained(exc, _charge(clip))) from exc
        if job["status"] != "succeeded":
            CLIPS.forget(clip)
            reason = (job.get("error") or {}).get("message") or f"It ended as {job['status']}"
            raise LooplingError(f"loopling did not deliver the clip. {sentence(reason)} Nothing was charged.")
        try:
            video = self._saved(client, job, context)
        except Exception as exc:  # The link, the disk, the board: whatever it was, the clip is paid for.
            raise LooplingError(f"The clip is made and paid for, but could not be saved ({exc}). {AGAIN}") from exc
        clip.video = video.video_name
        CLIPS.keep(clip)
        return video

    def _made(
        self, client: Client, clip: Clip, frames: dict[str, PIL.Image.Image], context: InvocationContext
    ) -> dict[str, Any]:
        """The finished generation: the one an earlier run asked for, or else a new one, asked for once."""

        def tell(job: dict[str, Any]) -> None:
            done = job.get("progress")
            message = "Waiting to start at loopling" if job.get("status") == "queued" else "Rendering at loopling"
            context.util.signal_progress(message, min(max(done / 100, 0.0), 1.0) if isinstance(done, (int, float)) else None)

        while True:
            earlier = clip.asked
            if clip.id:
                context.logger.info(f"loopling {clip.id}: collecting the clip an earlier run asked for")
                try:
                    job = client.wait(clip.id, tell)
                except Refused as exc:
                    if exc.code != "generation_not_found":
                        raise
                    job = {"status": "deleted"}
            else:
                if not earlier:
                    self._check(frames)
                context.util.signal_progress("Sending to loopling")
                body = self._body({name: client.upload(pixels_only(frame)) for name, frame in frames.items()})
                client.pause(0)  # A run canceled by now has asked for nothing.
                CLIPS.keep(clip)  # Before the request leaves: whatever happens next, the same inputs find the same key.
                job = client.submit(body, clip.key, repeated=earlier)
                clip.id = job["id"]
                CLIPS.keep(clip)
                context.logger.info(f"loopling {clip.id}: accepted")
                job = client.wait(clip.id, tell, job)
            if not earlier or (job["status"] == "succeeded" and not job.get("result_expired")):
                return job
            CLIPS.forget(clip)  # It failed, which cost nothing, or was deleted at loopling. This run asks for a new one.

    def _check(self, frames: dict[str, PIL.Image.Image]) -> None:
        sizes = {name: frames[name].size if name in frames else None for name in ("first_frame", "last_frame")}
        refusal = MODELS.refusal(
            self.model, prompt=self.prompt, resolution=self.resolution, duration=self.duration,
            aspect_ratio=self.aspect_ratio, sound=self.sound, **sizes,
        )
        if refusal:
            raise LooplingError(f"{refusal} Nothing was sent.")

    def _body(self, files: dict[str, str]) -> dict[str, Any]:
        body = {
            "model": self.model, "prompt": self.prompt, "resolution": self.resolution, "duration": self.duration,
            "generate_audio": self.sound, "metadata": {"client": "invokeai"},
            **{f"{name}_url": file for name, file in files.items()},
        }
        return body if self.aspect_ratio == AUTO else {**body, "aspect_ratio": self.aspect_ratio}

    def _saved(self, client: Client, job: dict[str, Any], context: InvocationContext) -> VideoDTO:
        # The editor marks every node it adds as intermediate, which keeps a video out of the gallery. This one was paid for.
        self.is_intermediate = False
        with tempfile.TemporaryDirectory(prefix="loopling_") as folder:
            path = Path(folder) / "clip.mp4"
            client.download((job.get("video") or {}).get("url"), path)
            width, height, duration, fps = probe_video(path)
            metadata = MetadataField({**(self.metadata.root if self.metadata else {}), "loopling_generation_id": job["id"]})
            video = context.videos.save(path, width=width, height=height, duration=duration, fps=fps, metadata=metadata)
        charged = job.get("usd_payg_charged")
        if isinstance(charged, (int, float)):  # Only what loopling says it charged, never a guess.
            context.logger.info(f"loopling {job['id']}: saved, ${charged:.2f} charged")
        return video

    @staticmethod
    def _drop(client: Client, clip: Clip, context: InvocationContext) -> None:
        """The person canceled: cancel at loopling too, and say what that means for the charge."""
        if not clip.asked:
            return
        name, dropped = f"loopling {clip.id or 'clip'}", client.cancel(clip.id) if clip.id else None
        if dropped:
            CLIPS.forget(clip)
            context.logger.info(f"{name}: canceled before it was rendered. Nothing is charged.")
        elif dropped is False:
            context.logger.warning(f"{name}: too late to cancel. It is made to its end, and charged if it succeeds. {AGAIN}")
        else:
            context.logger.warning(f"{name}: loopling did not confirm the cancel. {_charge(clip)}")


def _charge(clip: Clip) -> str:
    return f"The clip was asked for, so it may still be made and charged. {AGAIN}" if clip.asked else "Nothing was charged."


def _explained(exc: Refused, charge: str) -> str:
    """What loopling said, what it means for the charge, and where to go. An address stands last, clear of a full stop."""
    if exc.status == 401:
        return f"loopling refused the API key: {exc} {charge} Check {KEY_NAME} or {KEY_FILE}. Keys are at {KEYS_PAGE}"
    more = f" Add money at {exc.top_up_url}" if exc.top_up_url.startswith("https://loopling.ai/") else ""
    return f"loopling refused the request: {exc} {charge}{more}"
