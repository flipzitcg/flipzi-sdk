"""Generated files are current, and the package keeps to the Python 3.9 grammar."""
from __future__ import annotations

import ast
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


def test_sync_client_is_generated_from_async() -> None:
    r = subprocess.run([sys.executable, str(ROOT / "scripts" / "unasync.py"), "--check"], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr


def test_models_are_current() -> None:
    pytest.importorskip("yaml")
    r = subprocess.run([sys.executable, str(ROOT / "scripts" / "generate.py"), "--check"], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr


@pytest.mark.parametrize("path", sorted((ROOT / "src" / "flipzi").glob("*.py")), ids=lambda p: p.name)
def test_python39_grammar(path: Path) -> None:
    ast.parse(path.read_text(encoding="utf-8"), filename=str(path), feature_version=(3, 9))


def test_models_resolve() -> None:
    import typing

    from flipzi import models

    for name in models.__all__:
        obj = getattr(models, name)
        if isinstance(obj, type) and hasattr(obj, "__annotations__"):
            typing.get_type_hints(obj)
