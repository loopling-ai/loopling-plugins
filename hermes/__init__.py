"""loopling as a ``video_generate`` backend."""

from hermes_sdk import Plugin

from .provider import LooplingVideo

plugin = Plugin()
plugin.provider(LooplingVideo)
