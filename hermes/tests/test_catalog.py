from __future__ import annotations

from conftest import refusal

SECONDS, REFERENCES = {"min": 4, "max": 30}, {"total": 20, "images": 10, "videos": 5, "audio": 5}


def row(model_id: str, resolutions: list[str], **extra) -> dict:
    limits = {
        "resolutions": resolutions, "aspect_ratios": ["16:9", "9:16", "adaptive"], "duration_seconds": SECONDS,
        "references": REFERENCES, "frames": True, "sound_always": False, **extra.pop("limits", {}),
    }
    base = {"id": model_id, "object": "model", "type": "video", "label": model_id.title(), "available": True}
    return {**base, "constraints": limits, **extra}


LIST = {"object": "list", "data": [
    row("pixverse-v7", ["480p", "2k"], limits={"duration_seconds": {"min": 4, "max": 60}},
        availability={"resolutions": {"480p": True, "2k": False}}),
    row("magi-2", ["1080p"], limits={"frames": False, "sound_always": True}, pricing={"usd_payg_per_second": {"1080p": 0.0616}}),
    row("seedance-2.5-flash", ["480p", "720p"], pricing={"usd_payg_per_second": {"480p": 0.0517, "720p": 0.1164}}),
    row("paused", ["4k"], available=False),
    row("sold-out", ["4k"], availability={"resolutions": {"4k": False}}),
    {"id": "nano-banana-3", "type": "image", "available": True, "constraints": {"sizes": ["1K"]}},
    {"id": "from-the-future", "type": "video", "constraints": {"resolutions": "any"}},
    "nonsense",
]}


def test_the_picker_lists_what_is_on_sale(start, api):
    api.models = LIST
    provider = start()
    assert provider.list_models() == [
        {"id": "pixverse-v7", "display": "Pixverse-V7", "strengths": "4-60s, 480p, image-to-video, 10 reference images",
         "price": "", "modalities": ["text", "image"], "min_duration": 4, "max_duration": 60},
        {"id": "magi-2", "display": "Magi-2",
         "strengths": "4-30s, 1080p, text-to-video only, 10 reference images, always with sound",
         "price": "$0.0616/s", "modalities": ["text"], "min_duration": 4, "max_duration": 30},
        {"id": "seedance-2.5-flash", "display": "Seedance-2.5-Flash",
         "strengths": "4-30s, 480p/720p, image-to-video, 10 reference images",
         "price": "$0.0517-0.1164/s", "modalities": ["text", "image"], "min_duration": 4, "max_duration": 30},
    ]
    assert provider.default_model() == "seedance-2.5-flash"
    capabilities = provider.capabilities()
    assert capabilities["resolutions"] == ["480p", "1080p", "720p"] and capabilities["aspect_ratios"] == ["16:9", "9:16"]
    assert (capabilities["min_duration"], capabilities["max_duration"], capabilities["max_reference_images"]) == (4, 60, 10)
    (read,) = api.requests  # Once, and without the key.
    assert "Authorization" not in read.headers


def test_a_list_that_cannot_be_read_is_not_the_end(start, api, clock):
    api.models = refusal(503, "server_error", "rate_limiter_unavailable", "Try later.")
    provider = start()
    assert provider.list_models() == [] and provider.default_model() == "seedance-2.5-flash"
    assert "720p" in provider.capabilities()["resolutions"] and len(api.requests) == 1

    clock.value, api.models = clock.value + 61, LIST
    assert len(provider.list_models()) == 3

    clock.value, api.models = clock.value + 3601, refusal(503, "server_error", "rate_limiter_unavailable", "Try later.")
    assert len(provider.list_models()) == 3


def test_a_default_that_is_off_sale_gives_way(start, api):
    api.models = {"data": [row("happywan", ["480p"])]}
    assert start().default_model() == "happywan"
