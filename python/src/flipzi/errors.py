"""The one exception the client raises."""
from __future__ import annotations

from typing import Any, Dict, Optional

__all__ = ["FlipziError"]


class FlipziError(Exception):
    """An API error, or a transport failure.

    API errors carry the body the API sends,
    ``{"error": {"code", "message", "details", "request_id"}}``. Transport
    failures (no connection, timeout) use ``status == 0`` and the codes
    ``NETWORK_ERROR`` or ``TIMEOUT``, so one ``except`` handles both.

    Attributes:
        status: HTTP status, or 0 when no response arrived.
        code: Machine-readable code, e.g. ``CARD_NOT_FOUND``, ``RATE_LIMITED``.
        message: Human-readable message.
        details: Extra context from the API (``next_step``, ``your_plan``,
            ``upgrade_url``, quota fields, ...). Always a dict.
        request_id: The request id. Quote it to support@flipzi.io.
        retry_after: Seconds the API asked to wait (``Retry-After``), if sent.
    """

    def __init__(
        self,
        *,
        status: int,
        code: str,
        message: str,
        details: Optional[Dict[str, Any]] = None,
        request_id: Optional[str] = None,
        retry_after: Optional[float] = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.details: Dict[str, Any] = details or {}
        self.request_id = request_id
        self.retry_after = retry_after

    @property
    def next_step(self) -> Optional[str]:
        """The API's suggestion for what to do next, when it gave one."""
        v = self.details.get("next_step")
        return v if isinstance(v, str) else None

    def __str__(self) -> str:
        rid = f" (request_id {self.request_id})" if self.request_id else ""
        return f"{self.status} {self.code}: {self.message}{rid}"

    def __repr__(self) -> str:
        return f"FlipziError(status={self.status!r}, code={self.code!r}, message={self.message!r}, request_id={self.request_id!r})"
