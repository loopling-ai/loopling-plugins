"""InvokeAI loads a node pack through the `__init__.py` at the top of its repository. Anywhere else this does nothing."""

import sys

if "invokeai.app" in sys.modules:  # Only InvokeAI's own server has this loaded.
    from .invokeai import loopling_video  # noqa: F401
