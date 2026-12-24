"""Reading a tool's parameters as Dify hands them over."""

from __future__ import annotations

import math
from typing import Any

from loopling.catalog import Invalid

# How long a call waits for the clip. Dify ends a plugin call after PLUGIN_MAX_EXECUTION_TIMEOUT
# (600 s by default on a self-hosted Dify), so every choice answers well before that: the wait,
# then at most 45 s to copy the finished clip into Dify.
WAITS = {"240": 240, "480": 480, "0": 0}
DEFAULT_WAIT = 240
COPY_SECONDS = 45.0
SUBMIT_SECONDS = 90.0
# The plugin behind an Agent node calls a tool from inside its own plugin call, so there Dify's 600 s
# cover the agent's whole run: all its tool calls and its model's answers. A call then waits the
# default at most, and a clip that has been in the making for this long is read without waiting.
AGENT_RUN_SECONDS = 480.0
# With no more than this left after a wait, it was the last one. A clip is accepted some time into Make's wait,
# SUBMIT_SECONDS at most, and a second Get for that rest would take the run past Dify's 600 s, and past the
# 3 rounds an Agent node has by default: Make, Get and the answer.
AGENT_LEAST_WAIT = 120.0
# An error that comes later than this into a call leaves the agent's run no time for another clip: Get knows
# the clip's age, and not how old the run was when the clip was made.
AGENT_LATE_ERROR = 60.0


def text(value: Any) -> str:
    return value.strip() if isinstance(value, str) else ""


def flag(value: Any, default: bool) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    if isinstance(value, str) and value.strip():
        return value.strip().lower() in ("true", "1", "yes", "on")
    return default


def wait_seconds(value: Any, *, in_an_app: bool) -> int:
    key = str(value).strip() if value is not None else ""
    if key and key not in WAITS:
        raise Invalid(f'"Wait for the clip" must be one of {", ".join(WAITS)} seconds; got {key!r}.')
    seconds = WAITS[key] if key else DEFAULT_WAIT
    return seconds if in_an_app else min(seconds, DEFAULT_WAIT)


def whole_seconds(value: Any, default: int) -> int:
    if value is None or value == "":
        return default
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise Invalid(f"Length must be a number of seconds; got {value!r}.") from None
    if not math.isfinite(number) or number != int(number) or number < 1:
        raise Invalid(f"Length must be a whole number of seconds, 1 or more; got {value!r}.")
    return int(number)
