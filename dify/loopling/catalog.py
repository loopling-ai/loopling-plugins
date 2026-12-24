"""loopling's live model list: what each video model takes, and what a second of it costs.

Nothing here is a copy of the list. Prices, lengths, sizes and limits are read from
GET /v1/models when they are needed, so a new model or a new price needs no new
version of the plugin.
"""

from __future__ import annotations

from typing import Any

from loopling import api

DEFAULT_MODEL = "happywan"
CACHE_SECONDS = 60.0
# loopling's own order for a list a person picks a model from. A model not named here follows,
# in the list's own order (newest first), so a new model shows without a new version.
LEAD = ("seedance-2.6", "seedance-2.6-flash", "seedance-2.5", "seedance-2.5-flash", "happywan", "magi-2", "kling-4.5", "kling-4.0")
_ORDER = {"360p": 0, "480p": 1, "540p": 2, "720p": 3, "1080p": 4, "2k": 5, "1440p": 5, "4k": 6}

_cache: tuple[float, list[dict[str, Any]]] | None = None


class Invalid(ValueError):
    """Settings or inputs a model does not take. Raised before anything is sent or billed."""


def load(client: api.Client) -> list[dict[str, Any]]:
    """The video models on loopling's list, read at most once a minute."""
    global _cache
    now = api.monotonic()
    if _cache is not None and now - _cache[0] < CACHE_SECONDS:
        return _cache[1]
    models = [m for m in client.models() if m.get("type", "video") == "video"]
    if not models:
        raise api.NoAnswer("loopling's model list had no video models in it")
    _cache = (now, models)
    return models


def forget() -> None:
    global _cache
    _cache = None


def ordered(models: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The models as the picker stands them: loopling's lead order, then the rest as listed."""
    lead = {model_id: i for i, model_id in enumerate(LEAD)}
    return sorted(models, key=lambda m: lead.get(str(m.get("id")), len(lead)))


def find(models: list[dict[str, Any]], model_id: str) -> dict[str, Any] | None:
    return next((m for m in models if m.get("id") == model_id), None)


def name(model: dict[str, Any]) -> str:
    label = model.get("label")
    return label if isinstance(label, str) and label.strip() else str(model.get("id"))


def constraints(model: dict[str, Any]) -> dict[str, Any]:
    value = model.get("constraints")
    return value if isinstance(value, dict) else {}


def per_second(model: dict[str, Any]) -> dict[str, float]:
    """US dollars a second, by resolution, as the list states them."""
    pricing = model.get("pricing")
    prices = pricing.get("usd_payg_per_second") if isinstance(pricing, dict) else None
    if not isinstance(prices, dict):
        return {}
    out: dict[str, float] = {}
    for resolution, value in prices.items():
        if isinstance(value, (int, float)) and not isinstance(value, bool) and value >= 0:
            out[str(resolution)] = float(value)
    return dict(sorted(out.items(), key=lambda kv: _ORDER.get(kv[0], 99)))


def resolutions(model: dict[str, Any]) -> list[str]:
    listed = constraints(model).get("resolutions")
    values = [str(r) for r in listed] if isinstance(listed, list) else list(per_second(model))
    return sorted(values, key=lambda r: _ORDER.get(r, 99))


def aspect_ratios(model: dict[str, Any]) -> list[str]:
    listed = constraints(model).get("aspect_ratios")
    return [str(a) for a in listed] if isinstance(listed, list) else []


def dollars_per_second(value: float) -> str:
    text = f"{value:.4f}".rstrip("0").rstrip(".")
    return f"${text}"


def dollars(value: float) -> str:
    return f"${value:.2f}"


def option_label(model: dict[str, Any]) -> dict[str, str]:
    """What the model picker shows: the name and the live price a second at each resolution."""
    prices = per_second(model)
    en = zh = f"{name(model)} · {price_line(model)}" if prices else name(model)
    if model.get("available") is False:
        en, zh = en + " (unavailable now)", zh + "（暂不可用）"
    return {"en_US": en, "zh_Hans": zh}


def price_line(model: dict[str, Any]) -> str:
    prices = per_second(model)
    return ", ".join(f"{r} {dollars_per_second(p)}/s" for r, p in prices.items()) or "no price listed"


def _range(model: dict[str, Any]) -> tuple[int, int] | None:
    seconds = constraints(model).get("duration_seconds")
    if isinstance(seconds, dict) and isinstance(seconds.get("min"), int) and isinstance(seconds.get("max"), int):
        return seconds["min"], seconds["max"]
    return None


def _picture_cap(model: dict[str, Any]) -> int | None:
    references = constraints(model).get("references")
    if isinstance(references, dict) and isinstance(references.get("images"), int):
        return references["images"]
    return None


def describe(model: dict[str, Any]) -> dict[str, Any]:
    """One model as the list tool returns it."""
    c = constraints(model)
    seconds = _range(model)
    return {
        "id": model.get("id"),
        "name": name(model),
        "available": model.get("available") is not False,
        "usd_per_second": per_second(model),
        "resolutions": resolutions(model),
        "seconds": {"min": seconds[0], "max": seconds[1]} if seconds else None,
        "aspect_ratios": aspect_ratios(model),
        "first_frame": c.get("frames") is not False,
        "reference_pictures": _picture_cap(model),
        "sound_always": c.get("sound_always") is True,
        "max_prompt_chars": c.get("max_prompt_chars") if isinstance(c.get("max_prompt_chars"), int) else None,
    }


def check(
    model: dict[str, Any] | None,
    model_id: str,
    models: list[dict[str, Any]],
    *,
    resolution: str,
    seconds: int,
    aspect_ratio: str | None,
    sound: bool,
    prompt: str,
    first_frame: bool,
    pictures: int,
) -> None:
    """Refuse, before anything is sent, what the model does not take, naming what it does."""
    if model is None:
        names = ", ".join(str(m.get("id")) for m in models)
        raise Invalid(f'loopling has no video model "{model_id}". Its video models now: {names}.')
    label = name(model)
    c = constraints(model)

    sizes = resolutions(model)
    if sizes and resolution not in sizes:
        raise Invalid(f"{label} does not make {resolution} clips. It makes {', '.join(sizes)}.")

    span = _range(model)
    if span and not span[0] <= seconds <= span[1]:
        raise Invalid(f"{label} makes clips of {span[0]} to {span[1]} seconds; this one asks for {seconds}.")

    ratios = aspect_ratios(model)
    if aspect_ratio and ratios and aspect_ratio not in ratios:
        raise Invalid(f"{label} does not make the aspect ratio {aspect_ratio}. It makes {', '.join(ratios)}.")
    needs_frame = c.get("adaptive_needs_first_frame")
    if aspect_ratio == "adaptive" and not first_frame and isinstance(needs_frame, list) and resolution in needs_frame:
        raise Invalid(
            f"{label} takes the aspect ratio adaptive at {resolution} only from a first frame. "
            "Add a first frame, or pick a fixed ratio such as 16:9."
        )

    if not sound and c.get("sound_always") is True:
        raise Invalid(f"{label} always makes sound. Turn Sound on, or pick another model.")

    limit = c.get("max_prompt_chars")
    if isinstance(limit, int) and len(prompt) > limit:
        raise Invalid(f"The prompt has {len(prompt):,} characters; {label} takes at most {limit:,}.")

    cap = _picture_cap(model)
    if first_frame and c.get("frames") is False:
        advice = "Send it as a reference picture instead." if cap else "Pick a model that does."
        raise Invalid(f"{label} does not start a clip from a first frame. {advice}")
    if pictures and cap is not None and pictures > cap:
        if cap == 0:
            raise Invalid(f"{label} takes no reference pictures.")
        raise Invalid(f"{label} takes at most {cap} reference pictures; this one has {pictures}.")
