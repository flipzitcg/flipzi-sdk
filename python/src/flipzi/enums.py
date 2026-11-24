"""Value sets the API accepts.

Each is a ``str`` Enum (so members compare equal to, and serialise as, their
value) plus a ``Literal`` alias for type checkers. Plain strings work anywhere
an enum is accepted. Kept in step with spec/openapi.yaml by tests/test_enums.py.
"""
from __future__ import annotations

from enum import Enum
from typing import Literal, Union

__all__ = [
    "Marketplace", "MarketplaceLiteral",
    "Currency", "CurrencyLiteral",
    "Condition", "ConditionLiteral",
    "CardmarketGrade",
    "Grader", "grade",
    "Game",
    "SoldLanguage", "SoldLanguageLiteral",
    "SearchLanguage", "SearchLanguageLiteral",
    "CardmarketLanguage", "CardmarketLanguageLiteral",
    "Finish", "FinishLiteral",
    "Period", "PeriodLiteral",
    "MoverWindow", "MoverWindowLiteral",
    "MoverDirection", "MoverDirectionLiteral",
]


class _StrEnum(str, Enum):
    def __str__(self) -> str:
        return str(self.value)


class Marketplace(_StrEnum):
    """eBay sold-comps marketplaces (``marketplace=``)."""

    EBAY_UK = "ebay_uk"
    EBAY_US = "ebay_us"
    EBAY_AU = "ebay_au"
    EBAY_CA = "ebay_ca"
    EBAY_DE = "ebay_de"
    EBAY_FR = "ebay_fr"
    EBAY_IT = "ebay_it"
    EBAY_ES = "ebay_es"


MarketplaceLiteral = Literal["ebay_uk", "ebay_us", "ebay_au", "ebay_ca", "ebay_de", "ebay_fr", "ebay_it", "ebay_es"]


class Currency(_StrEnum):
    """Response currency. An unknown value falls back to ``eur`` server-side."""

    EUR = "eur"
    USD = "usd"


CurrencyLiteral = Literal["eur", "usd"]


class Condition(_StrEnum):
    """Raw-card condition on the eBay sold-comps routes (``condition=``)."""

    NEAR_MINT = "nm"
    LIGHTLY_PLAYED = "lp"
    MODERATELY_PLAYED = "mp"
    HEAVILY_PLAYED = "hp"
    DAMAGED = "dmg"


ConditionLiteral = Literal["nm", "lp", "mp", "hp", "dmg"]


class CardmarketGrade(_StrEnum):
    """Cardmarket's own grade scale, best first (the ``/cardmarket`` routes)."""

    MINT = "MT"
    NEAR_MINT = "NM"
    EXCELLENT = "EX"
    GOOD = "GD"
    LIGHT_PLAYED = "LP"
    PLAYED = "PL"
    POOR = "PO"


class Grader(_StrEnum):
    """Graders whose slabs are priced. A grade code is ``<GRADER>_<number>``."""

    PSA = "PSA"
    BGS = "BGS"
    CGC = "CGC"
    SGC = "SGC"
    ACE = "ACE"
    TAG = "TAG"
    ARS = "ARS"
    KSA = "KSA"
    MNT = "MNT"


def grade(grader: Union[Grader, str], value: Union[int, float, str]) -> str:
    """Build a grade code: ``grade("PSA", 10)`` -> ``"PSA_10"``. Grades are open-ended
    strings (``RAW``, ``PSA_10``, ``BGS_9.5``), validated by the API."""
    g = grader.value if isinstance(grader, Grader) else str(grader)
    v = int(value) if isinstance(value, float) and value.is_integer() else value
    return f"{g.upper()}_{v}"


class Game(_StrEnum):
    """Game ids, as ``games()`` returns them. Any other string is accepted too."""

    POKEMON = "pokemon"
    POKEMON_JP = "pokemon-jp"
    POKEMON_ZH = "pokemon-zh"
    ONE_PIECE = "onepiece"
    MTG = "mtg"
    YUGIOH = "yugioh"
    LORCANA = "lorcana"
    RIFTBOUND = "riftbound"
    DRAGONBALL_FUSION_WORLD = "dragonball-fw"
    DRAGONBALL_MASTERS = "dragonball-masters"
    DIGIMON = "digimon"
    GUNDAM = "gundam"
    CYBERPUNK = "cyberpunk"
    STAR_WARS_UNLIMITED = "starwars-unlimited"
    NARUTO = "naruto"
    WEISS_SCHWARZ = "weiss-schwarz"
    UNION_ARENA = "union-arena"
    SORCERY = "sorcery"
    FLESH_AND_BLOOD = "flesh-and-blood"


class SoldLanguage(_StrEnum):
    """Language of eBay sold comps (``language=`` on the eBay routes)."""

    EN = "EN"
    JA = "JA"
    DE = "DE"
    FR = "FR"
    IT = "IT"
    ES = "ES"
    ZH = "ZH"


SoldLanguageLiteral = Literal["EN", "JA", "DE", "FR", "IT", "ES", "ZH"]


class SearchLanguage(_StrEnum):
    """Card-name search language (``lang=``)."""

    EN = "en"
    DE = "de"
    FR = "fr"
    IT = "it"
    ES = "es"
    JA = "ja"
    ZH = "zh"


SearchLanguageLiteral = Literal["en", "de", "fr", "it", "es", "ja", "zh"]


class CardmarketLanguage(_StrEnum):
    """Cardmarket language (``language=`` on the ``/cardmarket`` routes)."""

    EN = "en"
    JA = "ja"
    DE = "de"
    ES = "es"
    IT = "it"
    FR = "fr"


CardmarketLanguageLiteral = Literal["en", "ja", "de", "es", "it", "fr"]


class Finish(_StrEnum):
    """Finish on the eBay routes (``finish=``)."""

    STANDARD = "standard"
    REVERSE_HOLO = "reverse_holo"
    FIRST_EDITION = "first_edition"


FinishLiteral = Literal["standard", "reverse_holo", "first_edition"]


class SealedType(_StrEnum):
    """Sealed product type (``GET /v1/sealed?type=``), worked out from the product name."""

    CASE = "case"
    ELITE_TRAINER_BOX = "elite_trainer_box"
    BOOSTER_BOX = "booster_box"
    BOOSTER_BUNDLE = "booster_bundle"
    BLISTER = "blister"
    ACCESSORY = "accessory"
    TIN = "tin"
    BOOSTER_PACK = "booster_pack"
    DECK = "deck"
    COLLECTION = "collection"
    OTHER = "other"


SealedTypeLiteral = Literal[
    "case", "elite_trainer_box", "booster_box", "booster_bundle", "blister", "accessory",
    "tin", "booster_pack", "deck", "collection", "other",
]


class Period(_StrEnum):
    """History / sales period."""

    D7 = "7d"
    D30 = "30d"
    D90 = "90d"
    M6 = "6m"
    Y1 = "1y"
    ALL = "all"


PeriodLiteral = Literal["7d", "30d", "90d", "6m", "1y", "all"]


class MoverWindow(_StrEnum):
    H24 = "24h"
    D7 = "7d"
    D30 = "30d"


MoverWindowLiteral = Literal["24h", "7d", "30d"]


class MoverDirection(_StrEnum):
    GAINERS = "gainers"
    LOSERS = "losers"
    BOTH = "both"


MoverDirectionLiteral = Literal["gainers", "losers", "both"]
