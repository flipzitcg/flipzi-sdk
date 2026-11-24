"""The enums match spec/openapi.yaml (needs PyYAML, a dev dependency)."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from flipzi import enums as E

yaml = pytest.importorskip("yaml")
ROOT = Path(__file__).resolve().parent.parent
SPEC = yaml.safe_load((ROOT.parent / "spec" / "openapi.yaml").read_text(encoding="utf-8"))
PARAMS = SPEC["components"]["parameters"]


def values(enum: type) -> list:
    return sorted(m.value for m in enum)  # type: ignore[attr-defined]


def param_enum(name: str) -> list:
    return sorted(PARAMS[name]["schema"]["enum"])


def test_enums_match_spec() -> None:
    assert values(E.Marketplace) == param_enum("Marketplace")
    assert values(E.Condition) == param_enum("Condition")
    assert values(E.Finish) == param_enum("Finish")
    assert values(E.SoldLanguage) == param_enum("Language")
    assert values(E.CardmarketLanguage) == param_enum("CmLanguage")
    assert values(E.SealedType) == sorted(SPEC["components"]["schemas"]["SealedType"]["enum"])
    assert values(E.Currency) == sorted(SPEC["components"]["schemas"]["Currency"]["enum"])
    grade_prop = SPEC["components"]["schemas"]["CmGrade"]["allOf"][0]["properties"]["grade"]
    assert values(E.CardmarketGrade) == sorted(grade_prop["enum"])


def test_literals_match_enums() -> None:
    from typing import get_args

    assert sorted(get_args(E.MarketplaceLiteral)) == values(E.Marketplace)
    assert sorted(get_args(E.ConditionLiteral)) == values(E.Condition)
    assert sorted(get_args(E.PeriodLiteral)) == values(E.Period)
    assert sorted(get_args(E.SealedTypeLiteral)) == values(E.SealedType)


def test_games_match_recorded_catalog() -> None:
    games = json.loads((ROOT.parent / "fixtures" / "games.json").read_text(encoding="utf-8"))
    assert sorted(g["id"] for g in games["body"]["data"]) == values(E.Game)


def test_grade_helper() -> None:
    assert E.grade("PSA", 10) == "PSA_10"
    assert E.grade(E.Grader.BGS, 9.5) == "BGS_9.5"
    assert E.grade("cgc", 9.0) == "CGC_9"


def test_str_enum_is_a_string() -> None:
    assert E.Marketplace.EBAY_DE == "ebay_de"
    assert str(E.Marketplace.EBAY_DE) == "ebay_de"
