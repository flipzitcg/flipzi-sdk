"""Hits the real API. Runs only when FLIPZI_API_KEY is set:

    FLIPZI_API_KEY=fz_live_... pytest tests/test_live.py

Uses about 6 units; works on any plan, including the free sandbox.
"""
from __future__ import annotations

import asyncio
import os

import pytest

from flipzi import AsyncFlipzi, Flipzi, FlipziError

KEY = os.environ.get("FLIPZI_API_KEY")
BASE = os.environ.get("FLIPZI_BASE_URL")
CARD = "0908653a-ce24-4d7e-811e-78c2935bd822"
pytestmark = [pytest.mark.live, pytest.mark.skipif(not KEY, reason="FLIPZI_API_KEY not set")]


def test_live_sync() -> None:
    with Flipzi(KEY, base_url=BASE) as flipzi:
        assert flipzi.health()["status"] == "ok"
        assert isinstance(flipzi.usage()["remaining"], int)
        assert flipzi.search("charizard ex", game="pokemon", page_size=1)["total"] > 0
        assert flipzi.card(CARD)["data"]["id"] == CARD
        assert isinstance(flipzi.price(CARD)["data"]["prices"], list)
        assert flipzi.last_response is not None and flipzi.last_response.request_id
        assert isinstance(flipzi.last_response.quota_remaining, int)
        with pytest.raises(FlipziError) as ei:
            flipzi.card("00000000-0000-4000-8000-000000000000")
        assert ei.value.status == 404 and ei.value.request_id


def test_live_async() -> None:
    async def run() -> None:
        async with AsyncFlipzi(KEY, base_url=BASE) as flipzi:
            assert (await flipzi.health())["status"] == "ok"

    asyncio.run(run())
