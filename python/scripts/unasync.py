"""Generate src/flipzi/_sync_client.py from src/flipzi/_async_client.py.

    python scripts/unasync.py          write the file
    python scripts/unasync.py --check  exit 1 if the file on disk is stale

The two clients are the same code; only the I/O differs. Writing one and
deriving the other keeps them from drifting apart.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src" / "flipzi" / "_async_client.py"
OUT = ROOT / "src" / "flipzi" / "_sync_client.py"

RULES = [
    (r'^"""The async client\. .*?"""', '"""The sync client. GENERATED from _async_client.py by scripts/unasync.py. Do not edit."""'),
    (r"\bimport asyncio\b", "import time"),
    (r"\basyncio\.sleep\b", "time.sleep"),
    (r"\bAsyncFlipzi\b", "Flipzi"),
    (r"\bhttpx\.AsyncClient\b", "httpx.Client"),
    (r"\bAsyncIterator\b", "Iterator"),
    (r"\basync def\b", "def"),
    (r"\basync for\b", "for"),
    (r"\basync with\b", "with"),
    (r"\bawait ", ""),
    (r"\b__aenter__\b", "__enter__"),
    (r"\b__aexit__\b", "__exit__"),
    (r"\baclose\b", "close"),
    (r"Flipzi Data API client \(async\)\.", "Flipzi Data API client."),
    (r"async with Flipzi\(", "with Flipzi("),
]

src = SRC.read_text(encoding="utf-8")
out = src
for pattern, repl in RULES:
    out = re.sub(pattern, repl, out, flags=re.M | re.S)

if "--check" in sys.argv:
    if not OUT.exists() or OUT.read_text(encoding="utf-8") != out:
        sys.exit("src/flipzi/_sync_client.py is stale: run `python scripts/unasync.py`.")
    print("sync client is up to date")
else:
    OUT.write_text(out, encoding="utf-8")
    print("wrote src/flipzi/_sync_client.py")
