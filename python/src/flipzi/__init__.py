"""Official Python client for the Flipzi Data API (https://flipzi.io/docs/).

    from flipzi import Flipzi
    flipzi = Flipzi(api_key="fz_live_...")
    print(flipzi.price("0908653a-ce24-4d7e-811e-78c2935bd822")["data"]["prices"][0]["price_formatted"])
"""
from . import models
from ._async_client import AsyncFlipzi
from ._base import DEFAULT_BASE_URL, ResponseMeta
from ._sync_client import Flipzi
from ._version import __version__
from .enums import (
    CardmarketGrade,
    CardmarketLanguage,
    Condition,
    Currency,
    Finish,
    Game,
    Grader,
    Marketplace,
    MoverDirection,
    MoverWindow,
    Period,
    SealedType,
    SearchLanguage,
    SoldLanguage,
    grade,
)
from .errors import FlipziError
from .models import SPEC_VERSION

__all__ = [
    "Flipzi",
    "AsyncFlipzi",
    "FlipziError",
    "ResponseMeta",
    "DEFAULT_BASE_URL",
    "SPEC_VERSION",
    "__version__",
    "models",
    "Marketplace",
    "Currency",
    "Condition",
    "CardmarketGrade",
    "CardmarketLanguage",
    "Grader",
    "grade",
    "Game",
    "SoldLanguage",
    "SearchLanguage",
    "Finish",
    "SealedType",
    "Period",
    "MoverWindow",
    "MoverDirection",
]
