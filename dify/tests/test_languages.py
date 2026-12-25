"""Every text a person reads in Dify comes in the four languages Dify's marketplace takes."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
import yaml

ROOT = Path(__file__).resolve().parent.parent
TRANSLATED = ("zh_Hans", "ja_JP", "pt_BR")
FILES = [ROOT / "manifest.yaml", *sorted(ROOT.glob("provider/*.yaml")), *sorted(ROOT.glob("tools/*.yaml"))]


def texts(node: Any, where: str = "") -> Iterator[tuple[str, dict[str, Any]]]:
    """Each text of a yaml file, with the place it stands at."""
    if isinstance(node, dict):
        if "en_US" in node or any(language in node for language in TRANSLATED):
            yield where, node
        for key, value in node.items():
            yield from texts(value, f"{where}.{key}")
    elif isinstance(node, list):
        for i, value in enumerate(node):
            name = (value.get("name") or value.get("value") or i) if isinstance(value, dict) else i
            yield from texts(value, f"{where}[{name}]")


@pytest.mark.parametrize("path", FILES, ids=lambda p: p.relative_to(ROOT).as_posix())
def test_every_text_comes_in_every_language(path):
    found = list(texts(yaml.safe_load(path.read_text(encoding="utf-8"))))
    assert found
    # Dify's packaging tool refuses a text of 1,024 characters or more, and shows the English for a missing one.
    wrong = [
        f"{where} {language}"
        for where, text in found
        for language in ("en_US", *TRANSLATED)
        if not isinstance(text.get(language), str) or not 0 < len(text[language].strip()) < 1024
    ]
    assert wrong == []


@pytest.mark.parametrize("language", TRANSLATED)
def test_every_language_has_its_readme(language):
    assert (ROOT / "readme" / f"README_{language}.md").read_text(encoding="utf-8").startswith("# loopling\n")
