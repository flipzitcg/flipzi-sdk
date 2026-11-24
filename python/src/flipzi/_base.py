"""Pieces shared by the sync and async clients. No I/O here."""
from __future__ import annotations

import email.utils
import json
import os
import random
import time
from dataclasses import dataclass
from enum import Enum
from typing import Any, Callable, Dict, List, Literal, Mapping, Optional, Sequence, Union
from urllib.parse import quote

from ._version import __version__
from .enums import (
    CardmarketLanguage,
    CardmarketLanguageLiteral,
    Condition,
    ConditionLiteral,
    Currency,
    CurrencyLiteral,
    Finish,
    FinishLiteral,
    Marketplace,
    MarketplaceLiteral,
    MoverDirection,
    MoverDirectionLiteral,
    MoverWindow,
    MoverWindowLiteral,
    Period,
    PeriodLiteral,
    SealedType,
    SealedTypeLiteral,
    SearchLanguage,
    SearchLanguageLiteral,
    SoldLanguage,
    SoldLanguageLiteral,
)
from .errors import FlipziError

DEFAULT_BASE_URL = "https://data.flipzi.io"
RETRY_STATUSES = frozenset({429, 500, 502, 503, 504})

# Argument types: an enum member or its plain string value.
CurrencyArg = Union[Currency, CurrencyLiteral]
MarketplaceArg = Union[Marketplace, MarketplaceLiteral]
ConditionArg = Union[Condition, ConditionLiteral]
FinishArg = Union[Finish, FinishLiteral]
SoldLanguageArg = Union[SoldLanguage, SoldLanguageLiteral]
SearchLanguageArg = Union[SearchLanguage, SearchLanguageLiteral]
CardmarketLanguageArg = Union[CardmarketLanguage, CardmarketLanguageLiteral]
PeriodArg = Union[Period, PeriodLiteral]
SealedTypeArg = Union[SealedType, SealedTypeLiteral]
MoverWindowArg = Union[MoverWindow, MoverWindowLiteral]
MoverDirectionArg = Union[MoverDirection, MoverDirectionLiteral]
# ?best_offer= on /sales: "exclude" keeps only confirmed prices, "only" just the best-offer sales.
BestOfferArg = Literal["include", "exclude", "only"]


@dataclass(frozen=True)
class ResponseMeta:
    """What the API reported about your quota and the request, from response headers."""

    status: int
    #: ``X-Request-Id``: quote it to support.
    request_id: Optional[str] = None
    #: ``X-Quota-Limit``: units in your plan's month.
    quota_limit: Optional[int] = None
    #: ``X-Quota-Remaining``: units left when the request arrived, before its own cost.
    quota_remaining: Optional[int] = None
    #: ``X-Quota-Period``: the month counted, ``YYYY-MM`` (UTC).
    quota_period: Optional[str] = None
    #: ``X-Quota-Scope``: ``account`` (shared by all your keys).
    quota_scope: Optional[str] = None
    #: ``X-RateLimit-Limit``: requests allowed per minute.
    rate_limit_limit: Optional[int] = None
    #: ``X-RateLimit-Remaining``: requests left in the current 60-second window.
    rate_limit_remaining: Optional[int] = None
    #: ``X-RateLimit-Reset``: Unix time when the window has fully cleared.
    rate_limit_reset: Optional[int] = None
    #: ``ETag`` of the body.
    etag: Optional[str] = None


def _int(v: Optional[str]) -> Optional[int]:
    if v is None or not v.strip():
        return None
    try:
        return int(float(v))
    except ValueError:
        return None


def read_meta(status: int, headers: Mapping[str, str]) -> ResponseMeta:
    return ResponseMeta(
        status=status,
        request_id=headers.get("x-request-id"),
        quota_limit=_int(headers.get("x-quota-limit")),
        quota_remaining=_int(headers.get("x-quota-remaining")),
        quota_period=headers.get("x-quota-period"),
        quota_scope=headers.get("x-quota-scope"),
        rate_limit_limit=_int(headers.get("x-ratelimit-limit")),
        rate_limit_remaining=_int(headers.get("x-ratelimit-remaining")),
        rate_limit_reset=_int(headers.get("x-ratelimit-reset")),
        etag=headers.get("etag"),
    )


def parse_retry_after(v: Optional[str], now: Optional[float] = None) -> Optional[float]:
    """``Retry-After`` is seconds or an HTTP date."""
    if v is None or not v.strip():
        return None
    try:
        return max(0.0, float(v))
    except ValueError:
        pass
    try:
        t = email.utils.parsedate_to_datetime(v).timestamp()
    except (TypeError, ValueError):
        return None
    return max(0.0, float(int(t - (now if now is not None else time.time()) + 0.999)))


def error_from_response(status: int, text: str, headers: Mapping[str, str]) -> FlipziError:
    try:
        body = json.loads(text) if text else None
    except ValueError:
        body = None
    raw = body.get("error") if isinstance(body, dict) else None
    e: Dict[str, Any] = raw if isinstance(raw, dict) else {}
    details = e.get("details")
    return FlipziError(
        status=status,
        code=e["code"] if isinstance(e.get("code"), str) else f"HTTP_{status}",
        message=e["message"] if isinstance(e.get("message"), str) else (text[:200] or f"HTTP {status}"),
        details=details if isinstance(details, dict) else {},
        request_id=e["request_id"] if isinstance(e.get("request_id"), str) else headers.get("x-request-id"),
        retry_after=parse_retry_after(headers.get("retry-after")),
    )


def is_retryable(err: FlipziError, max_retry_after: float) -> bool:
    # A spent monthly quota does not come back by retrying, whatever Retry-After says.
    if err.code == "QUOTA_EXCEEDED":
        return False
    if err.status != 0 and err.status not in RETRY_STATUSES:
        return False
    return err.retry_after is None or err.retry_after <= max_retry_after


def backoff_seconds(err: FlipziError, attempt: int) -> float:
    if err.retry_after is not None:
        return float(err.retry_after)
    return min(8.0, 0.5 * float(2 ** attempt)) * (0.5 + random.random() / 2)


def csv_list(value: Any) -> Optional[str]:
    """``["DE", "AT"]`` -> ``"DE,AT"`` for a comma-separated query parameter; a string or
    ``None`` passes through."""
    if value is None or isinstance(value, str):
        return value
    return ",".join(str(v) for v in value)


def segment(value: str) -> str:
    """Percent-encode a path segment, keeping RFC 3986 sub-delims literal.
    Set ids like ``K+K`` must reach the API unencoded."""
    return quote(str(value), safe="!$&'()*+,;=:@")


def clean_query(params: Mapping[str, Any]) -> Dict[str, str]:
    out: Dict[str, str] = {}
    for k, v in params.items():
        if v is None or v == "":
            continue
        if isinstance(v, Enum):
            v = v.value
        if isinstance(v, bool):
            v = "true" if v else "false"
        out[k] = str(v)
    return out


def clean_body(params: Mapping[str, Any]) -> Dict[str, Any]:
    return {k: (v.value if isinstance(v, Enum) else v) for k, v in params.items() if v is not None}


def default_headers(api_key: Optional[str], tag_client: bool) -> Dict[str, str]:
    h = {"Accept": "application/json", "User-Agent": f"flipzi-python/{__version__}"}
    if api_key:
        h["X-API-Key"] = api_key
    if tag_client:
        h["X-Flipzi-Client"] = f"sdk-python/{__version__}"
    return h


def resolve_api_key(api_key: Optional[str]) -> Optional[str]:
    return api_key if api_key is not None else (os.environ.get("FLIPZI_API_KEY") or None)


def dedupe_ids(card_ids: Sequence[str]) -> List[str]:
    """The API dedupes ids case-insensitively; doing it here keeps chunks full."""
    seen = set()
    out = []
    for raw in card_ids:
        k = str(raw).strip().lower()
        if k and k not in seen:
            seen.add(k)
            out.append(str(raw))
    return out


def bulk_cap_from(err: FlipziError, chunk_len: int) -> Optional[int]:
    """The cap named by a BULK_LIMIT_EXCEEDED refusal, if splitting would help."""
    if err.code != "BULK_LIMIT_EXCEEDED":
        return None
    cap = err.details.get("your_bulk_cap")
    if isinstance(cap, int) and not isinstance(cap, bool) and 1 <= cap < chunk_len:
        return cap
    return None


def merge_pages(pages: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Merge bulk responses: list fields are concatenated, everything else comes from the first page."""
    if len(pages) == 1:
        return pages[0]
    out = dict(pages[0])
    for k, v in out.items():
        if isinstance(v, list):
            out[k] = [x for p in pages for x in (p.get(k) or [])]
    return out


def page_done(res: Mapping[str, Any], page: int, got: int) -> bool:
    total = res.get("total")
    size = res.get("page_size") or got
    return got == 0 or not isinstance(total, int) or (res.get("page") or page) * size >= total


OnResponse = Callable[[ResponseMeta], None]
