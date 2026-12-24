"""The loopling API key: checked once, with GET /v1/me, when it is saved."""

from __future__ import annotations

from typing import Any

from dify_plugin import ToolProvider
from dify_plugin.errors.tool import ToolProviderCredentialValidationError

from loopling import api


class LooplingProvider(ToolProvider):
    def _validate_credentials(self, credentials: dict[str, Any]) -> None:
        key = str(credentials.get("api_key") or "").strip()
        if not key:
            raise ToolProviderCredentialValidationError(
                "Paste your loopling API key. Keys are made at https://loopling.ai/developers/keys."
            )
        try:
            with api.Client(key) as client:
                client.me()
        except (api.Refused, api.BadKey) as exc:
            raise ToolProviderCredentialValidationError(str(exc)) from None
        except api.LooplingError as exc:
            raise ToolProviderCredentialValidationError(f"The key could not be checked: {exc}") from None
