"""The model list is read live; a setting a model does not take is refused before anything is sent."""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

from loopling import catalog
from tools.list_models import ListModelsTool
from tools.make_clip import MakeClipTool


ROOT = Path(__file__).resolve().parent.parent


def form(name: str) -> dict:
    """One parameter of the make tool, as Dify's form reads it from the package."""
    tool = yaml.safe_load((ROOT / "tools" / "make_clip.yaml").read_text(encoding="utf-8"))
    return next(p for p in tool["parameters"] if p["name"] == name)


def options(parameter: str):
    return MakeClipTool.from_credentials({}).fetch_parameter_options(parameter)


def test_model_options_are_live_with_their_price_per_second(world):
    found = {o.value: o.label for o in options("model")}
    assert list(found) == ["happywan", "frameless-1080", "no-references", "short-prompt", "resting"]
    assert found["happywan"].en_us == "HappyWan · 480p $0.0385/s, 720p $0.077/s, 1080p $0.154/s"
    assert found["happywan"].zh_hans == found["happywan"].en_us
    assert found["frameless-1080"].en_us == "Frameless 1080 · 1080p $0.231/s"
    assert found["resting"].en_us.endswith("(unavailable now)")
    assert found["resting"].zh_hans.endswith("（暂不可用）")
    # The public list needs no key, so none was sent for it.
    assert world.server.stats()["model_reads_with_authorization"] == 0


def test_the_picker_stands_models_in_loopling_s_order_and_new_ones_after(world):
    first = world.server.models[0]
    world.server.models[:0] = [dict(first, id="newest-model", label="Newest"), dict(first, id="kling-4.5", label="K"),
                               dict(first, id="seedance-2.6", label="S")]
    assert [o.value for o in options("model")][:5] == ["seedance-2.6", "happywan", "kling-4.5", "newest-model", "frameless-1080"]


def test_a_new_model_shows_without_a_new_version(world):
    new = dict(world.server.models[0], id="brand-new", label="Brand New")
    world.server.models.append(new)
    assert "brand-new" in [o.value for o in options("model")]


@pytest.mark.parametrize("guide", ["README.md", "readme/README_zh_Hans.md"])
def test_the_fixed_lists_in_the_form_are_the_guide_s_and_carry_no_price(guide):
    """Pages that cannot load the live list show these. They hold names only: a price is always read live."""
    model, sizes = form("model"), {str(o["value"]) for o in form("resolution")["options"]}
    rows = re.findall(r"^\| (?:可灵 )?(.+?) `(.+?)` \| (.+?) \|", (ROOT / guide).read_text(encoding="utf-8"), re.M)
    assert len(rows) >= 14
    assert [(o["value"], o["label"]["en_US"]) for o in model["options"]] == [(model_id, name) for name, model_id, _ in rows]
    assert {size for _, _, listed in rows for size in listed.split(", ")} == sizes
    assert model["default"] in [o["value"] for o in model["options"]]
    assert form("resolution")["default"] in sizes
    assert "$" not in str(model["options"]) + str(form("resolution")["options"])


def test_a_typed_model_id_is_used_instead_of_the_picked_model(world):
    settings = {"prompt": "a lantern in rain", "model": "happywan", "model_id": " frameless-1080 ",
                "resolution": "1080p", "duration": 4}
    result = world.run(MakeClipTool, settings)
    assert result.error is None, result.error
    assert world.server.bodies()[0]["model"] == "frameless-1080"


def test_an_agent_app_without_a_model_list_uses_the_default(world):
    result = world.run(MakeClipTool, {"prompt": "a lantern in rain", "model": "", "model_id": ""})
    assert result.error is None, result.error
    assert world.server.bodies()[0]["model"] == "happywan"


def test_a_typed_model_id_loopling_does_not_have_is_refused_with_the_ids_it_has(world):
    result = world.run(MakeClipTool, {"prompt": "a lantern", "model": "happywan", "model_id": "kling"})
    assert str(result.error).startswith('loopling has no video model "kling". Its video models now: happywan, ')
    assert world.server.stats()["submits"] == 0


def test_when_the_list_cannot_be_read_the_picker_still_offers_the_default(world):
    world.server.set(models_down=True)
    model = options("model")
    assert [o.value for o in model] == ["happywan"]
    assert "could not be read" in model[0].label.en_us


def test_when_the_list_cannot_be_read_the_tool_runs_with_the_saved_model(world):
    world.server.set(models_down=True)
    result = world.run(MakeClipTool, {"prompt": "a lantern in rain", "model": "frameless-1080", "resolution": "1080p",
                                      "duration": 4, "sound": True})
    assert result.error is None, result.error
    assert result.variables["status"] == "succeeded"
    assert world.server.bodies()[0]["model"] == "frameless-1080"


@pytest.mark.parametrize("models", [[], [{"id": "a-picture-model", "type": "image"}], ["odd"], {"happywan": {}}])
def test_a_list_without_video_models_counts_as_unread(world, models):
    world.server.models = models
    result = world.run(MakeClipTool, {"prompt": "a koi", "model": "happywan"})
    assert not isinstance(result.error, catalog.Invalid)
    assert world.server.stats()["submits"] == 1, result.error
    assert [o.value for o in options("model")] == ["happywan"]


@pytest.mark.parametrize("odd", [{"pricing": "ask us"}, {"pricing": []}, {"constraints": {"aspect_ratios": 7}}, {"constraints": None}, {"label": None}])
def test_an_oddly_shaped_model_still_runs_and_still_shows(world, monkeypatch, odd):
    shown = dict(world.server.models[0])
    assert shown["id"] == "happywan"
    monkeypatch.setattr(catalog, "load", lambda client: [dict(shown, **odd)])
    assert [o.value for o in options("model")] == ["happywan"]
    result = world.run(MakeClipTool, {"prompt": "a koi", "model": "happywan", "aspect_ratio": "16:9"})
    assert result.error is None, result.error
    assert [m["id"] for m in world.run(ListModelsTool, {}).json[0]["models"]] == ["happywan"]


def test_when_the_list_cannot_be_read_loopling_still_refuses_what_it_does_not_take(world):
    world.server.set(models_down=True)
    result = world.run(MakeClipTool, {"prompt": "a lantern", "model": "gone-model"})
    assert "HTTP 400 unknown_model, model" in str(result.error)
    assert "Nothing was billed" in str(result.error)
    assert world.server.stats()["charged"] == 0


@pytest.mark.parametrize(
    ("settings", "words"),
    [
        ({"model": "nope"}, 'loopling has no video model "nope". Its video models now: happywan, frameless-1080, '
                            "no-references, short-prompt, resting."),
        ({"resolution": "4k"}, "HappyWan does not make 4k clips. It makes 480p, 720p, 1080p."),
        ({"duration": 60}, "HappyWan makes clips of 2 to 45 seconds; this one asks for 60."),
        ({"duration": 1}, "HappyWan makes clips of 2 to 45 seconds; this one asks for 1."),
        ({"model": "no-references", "aspect_ratio": "21:9"},
         "No References does not make the aspect ratio 21:9. It makes 16:9, 1:1, 9:16."),
        ({"model": "short-prompt", "aspect_ratio": "adaptive", "duration": 5},
         "Short Prompt takes the aspect ratio adaptive at 480p only from a first frame."),
        ({"model": "frameless-1080", "resolution": "1080p", "duration": 5, "sound": False},
         "Frameless 1080 always makes sound. Turn Sound on, or pick another model."),
        ({"model": "short-prompt", "duration": 5, "prompt": "x" * 201},
         "The prompt has 201 characters; Short Prompt takes at most 200."),
        ({"model": "frameless-1080", "resolution": "1080p", "duration": 5,
          "first_frame_url": "https://pics.example.com/a.png"},
         "Frameless 1080 does not start a clip from a first frame. Send it as a reference picture instead."),
        ({"model": "no-references", "reference_picture_urls": "https://pics.example.com/a.png"},
         "No References takes no reference pictures."),
        ({"model": "short-prompt", "duration": 5,
          "reference_picture_urls": ",".join(f"https://pics.example.com/{i}.png" for i in range(10))},
         "Short Prompt takes at most 9 reference pictures; this one has 10."),
        ({"duration": 2.5}, "Length must be a whole number of seconds, 1 or more; got 2.5."),
        ({"wait": "999"}, '"Wait for the clip" must be one of 240, 480, 0 seconds'),
        ({"prompt": "   "}, "Write a prompt: what happens in the clip."),
    ],
)
def test_what_a_model_does_not_take_is_refused_before_anything_is_sent(world, settings, words):
    params = {"prompt": "a paper boat on a river", **settings}
    result = world.run(MakeClipTool, params)
    assert isinstance(result.error, catalog.Invalid), result.error
    assert words in str(result.error)
    stats = world.server.stats()
    assert stats["submits"] == 0 and stats["uploads"] == 0


def test_a_first_frame_makes_adaptive_possible(world):
    result = world.run(MakeClipTool, {"prompt": "a kite", "model": "short-prompt", "duration": 5,
                                      "aspect_ratio": "adaptive", "first_frame_url": "https://pics.example.com/kite.png"})
    assert result.error is None, result.error
    assert world.server.bodies()[0]["aspect_ratio"] == "adaptive"


def test_the_list_tool_reads_prices_and_limits_live(world):
    result = world.run(ListModelsTool, {}, key=None)
    assert result.error is None, result.error
    assert result.text.startswith("loopling's video models, prices in US dollars a second, read just now:")
    assert ("- HappyWan (happywan): 480p $0.0385/s, 720p $0.077/s, 1080p $0.154/s; 2–45 s; "
            "21:9, 16:9, 4:3, 1:1, 3:4, 9:16, adaptive; a first frame; up to 50 reference pictures; sound on or off.") in result.text
    assert "- Resting (resting) (unavailable now):" in result.text
    assert "No References (no-references)" in result.text and "no reference pictures; always with sound." in result.text
    assert "still-picture" not in result.text  # pictures are not clips
    described = {m["id"]: m for m in result.json[0]["models"]}
    assert described["happywan"]["usd_per_second"] == {"480p": 0.0385, "720p": 0.077, "1080p": 0.154}
    assert described["frameless-1080"]["first_frame"] is False
    assert world.server.stats()["model_reads_with_authorization"] == 0


@pytest.mark.parametrize("name", ["make_clip", "get_clip", "list_models"])
def test_an_agent_s_model_can_take_the_tool_s_description(name):
    """Some chat APIs refuse a request whose tool description is over 1,024 characters: the agent would not run at all."""
    tool = yaml.safe_load((ROOT / "tools" / f"{name}.yaml").read_text(encoding="utf-8"))
    assert 0 < len(tool["description"]["llm"]) <= 1024


def test_the_list_is_read_at_most_once_a_minute(world):
    options("model")
    options("model")
    assert world.server.stats()["model_reads"] == 1
    world.later(61)
    options("model")
    assert world.server.stats()["model_reads"] == 2
