"""The async client. src/flipzi/_sync_client.py is generated from this file by
scripts/unasync.py: edit here, then run it."""
from __future__ import annotations

import asyncio
from typing import Any, AsyncIterator, Dict, List, Mapping, Optional, Sequence, Union, cast

import httpx

from . import models as m
from ._base import (
    DEFAULT_BASE_URL,
    BestOfferArg,
    CardmarketLanguageArg,
    ConditionArg,
    CurrencyArg,
    FinishArg,
    MarketplaceArg,
    MoverDirectionArg,
    MoverWindowArg,
    OnResponse,
    PeriodArg,
    ResponseMeta,
    SealedTypeArg,
    SearchLanguageArg,
    SoldLanguageArg,
    backoff_seconds,
    bulk_cap_from,
    clean_body,
    clean_query,
    csv_list,
    dedupe_ids,
    default_headers,
    error_from_response,
    is_retryable,
    merge_pages,
    page_done,
    read_meta,
    resolve_api_key,
    segment,
)
from .errors import FlipziError

__all__ = ["AsyncFlipzi"]


class AsyncFlipzi:
    """Flipzi Data API client (async).

    ::

        async with AsyncFlipzi(api_key="fz_live_...") as flipzi:
            res = await flipzi.price("0908653a-ce24-4d7e-811e-78c2935bd822")

    Args:
        api_key: Your Data API key, sent as ``X-API-Key``. Defaults to the
            ``FLIPZI_API_KEY`` environment variable.
        base_url: API origin. Default ``https://data.flipzi.io``.
        max_retries: Retries after a 429, a 5xx or a network error. Default 2.
        timeout: Per-attempt timeout in seconds. Default 30.
        max_retry_after: Longest ``Retry-After`` (seconds) to sleep through; a
            longer wait (a monthly quota reset, say) raises instead. Default 60.
        on_response: Called with a :class:`ResponseMeta` after every response.
        http_client: Your own ``httpx.AsyncClient`` (proxies, transports). The
            client then does not close it.
        tag_client: Send ``X-Flipzi-Client: sdk-python/<version>`` (SDK name
            and version only). Default True.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        *,
        base_url: Optional[str] = None,
        max_retries: int = 2,
        timeout: float = 30.0,
        max_retry_after: float = 60.0,
        on_response: Optional[OnResponse] = None,
        http_client: Optional[httpx.AsyncClient] = None,
        tag_client: bool = True,
    ) -> None:
        self.base_url = (base_url or DEFAULT_BASE_URL).rstrip("/")
        self.max_retries = max(0, max_retries)
        self.max_retry_after = max_retry_after
        self.on_response = on_response
        #: Headers of the most recent response. With concurrent calls, use ``on_response``.
        self.last_response: Optional[ResponseMeta] = None
        self._headers = default_headers(resolve_api_key(api_key), tag_client)
        self._owns_client = http_client is None
        self._http = http_client if http_client is not None else httpx.AsyncClient(timeout=timeout)
        self._timeout = timeout
        self._bulk_caps: Dict[str, int] = {}
        self._sleep = asyncio.sleep

    async def aclose(self) -> None:
        """Close the HTTP connection pool (unless you passed your own ``http_client``)."""
        if self._owns_client:
            await self._http.aclose()

    async def __aenter__(self) -> "AsyncFlipzi":
        return self

    async def __aexit__(self, *exc: Any) -> None:
        await self.aclose()

    # ---- Transport -------------------------------------------------------------

    async def request(
        self,
        method: str,
        path: str,
        params: Optional[Mapping[str, Any]] = None,
        json: Optional[Mapping[str, Any]] = None,
        *,
        max_retries: Optional[int] = None,
        timeout: Optional[float] = None,
    ) -> Any:
        """Low-level escape hatch: any Data API route, JSON in and out."""
        url = self.base_url + path
        query = clean_query(params or {})
        retries = self.max_retries if max_retries is None else max(0, max_retries)
        attempt = 0
        while True:
            try:
                return await self._once(method, url, query, json, timeout)
            except FlipziError as err:
                if attempt >= retries or not is_retryable(err, self.max_retry_after):
                    raise
                await self._sleep(backoff_seconds(err, attempt))
                attempt += 1

    async def _once(
        self,
        method: str,
        url: str,
        query: Dict[str, str],
        body: Optional[Mapping[str, Any]],
        timeout: Optional[float],
    ) -> Any:
        try:
            res = await self._http.request(
                method,
                url,
                params=query,
                json=dict(body) if body is not None else None,
                headers=self._headers,
                timeout=timeout if timeout is not None else self._timeout,
            )
        except httpx.TimeoutException as e:
            raise FlipziError(status=0, code="TIMEOUT", message=f"No response from {self.base_url} in time: {e}") from e
        except httpx.TransportError as e:
            raise FlipziError(status=0, code="NETWORK_ERROR", message=f"Could not reach {self.base_url}: {e}") from e

        meta = read_meta(res.status_code, res.headers)
        self.last_response = meta
        if self.on_response is not None:
            self.on_response(meta)
        if 200 <= res.status_code < 300:
            try:
                return res.json()
            except ValueError:
                raise FlipziError(
                    status=res.status_code,
                    code="INVALID_RESPONSE",
                    message="The API answered with a body that is not JSON.",
                    request_id=meta.request_id,
                ) from None
        raise error_from_response(res.status_code, res.text, res.headers)

    async def _get(self, path: str, **params: Any) -> Any:
        return await self.request("GET", path, params)

    # ---- Meta --------------------------------------------------------------------

    async def health(self) -> m.HealthResponse:
        """``GET /v1/meta/health``. No key needed, never billed."""
        return cast(m.HealthResponse, await self._get("/v1/meta/health"))

    async def usage(self) -> m.UsageResponse:
        """``GET /v1/meta/usage``: units used and remaining this month. Costs nothing,
        and answers even when you are over quota."""
        return cast(m.UsageResponse, await self._get("/v1/meta/usage"))

    # ---- Catalog -------------------------------------------------------------------

    async def games(self) -> m.ListGamesResponse:
        """``GET /v1/catalog/games``."""
        return cast(m.ListGamesResponse, await self._get("/v1/catalog/games"))

    async def sets(self, game: str, *, page: Optional[int] = None, page_size: Optional[int] = None) -> m.ListSetsResponse:
        """``GET /v1/catalog/sets``: one page of a game's sets."""
        return cast(m.ListSetsResponse, await self._get("/v1/catalog/sets", game=game, page=page, page_size=page_size))

    async def iter_sets(
        self, game: str, *, page_size: Optional[int] = None, max_items: Optional[int] = None
    ) -> AsyncIterator[m.ListSetsResponseDataItem]:
        """Every set of a game, page by page."""
        async for item in self._paginate(lambda p: self.sets(game, page=p, page_size=page_size), "data", max_items):
            yield item

    async def set_cards(
        self,
        set_id: str,
        *,
        game: Optional[str] = None,
        page: Optional[int] = None,
        page_size: Optional[int] = None,
        include_printings: Optional[bool] = None,
    ) -> m.ListSetCardsResponse:
        """``GET /v1/catalog/sets/{set_id}/cards``: one page of a set's cards."""
        return cast(
            m.ListSetCardsResponse,
            await self._get(
                f"/v1/catalog/sets/{segment(set_id)}/cards",
                game=game, page=page, page_size=page_size, include_printings=include_printings,
            ),
        )

    async def iter_set_cards(
        self,
        set_id: str,
        *,
        game: Optional[str] = None,
        page_size: Optional[int] = None,
        include_printings: Optional[bool] = None,
        max_items: Optional[int] = None,
    ) -> AsyncIterator[m.CardSummary]:
        """Every card of a set, page by page."""
        async for item in self._paginate(
            lambda p: self.set_cards(set_id, game=game, page=p, page_size=page_size, include_printings=include_printings),
            "data",
            max_items,
        ):
            yield item

    async def set_analytics(
        self, set_id: str, *, game: str, currency: Optional[CurrencyArg] = None, grade: Optional[str] = None
    ) -> m.SetAnalyticsResponse:
        """``GET /v1/catalog/sets/{set_id}/analytics``."""
        return cast(
            m.SetAnalyticsResponse,
            await self._get(f"/v1/catalog/sets/{segment(set_id)}/analytics", game=game, currency=currency, grade=grade),
        )

    # ---- Cards ---------------------------------------------------------------------

    async def search(
        self,
        q: Optional[str] = None,
        *,
        game: Optional[str] = None,
        set_code: Optional[str] = None,
        number: Optional[str] = None,
        set_id: Optional[str] = None,
        lang: Optional[SearchLanguageArg] = None,
        currency: Optional[CurrencyArg] = None,
        page: Optional[int] = None,
        page_size: Optional[int] = None,
        include_printings: Optional[bool] = None,
    ) -> m.SearchCardsResponse:
        """``GET /v1/cards/search``: one page of results. Pass at least one of
        ``q``, ``set_code``, ``number``."""
        return cast(
            m.SearchCardsResponse,
            await self._get(
                "/v1/cards/search",
                q=q, game=game, set_code=set_code, number=number, set_id=set_id, lang=lang,
                currency=currency, page=page, page_size=page_size, include_printings=include_printings,
            ),
        )

    async def iter_search(
        self,
        q: Optional[str] = None,
        *,
        game: Optional[str] = None,
        set_code: Optional[str] = None,
        number: Optional[str] = None,
        set_id: Optional[str] = None,
        lang: Optional[SearchLanguageArg] = None,
        currency: Optional[CurrencyArg] = None,
        page_size: Optional[int] = None,
        include_printings: Optional[bool] = None,
        max_items: Optional[int] = None,
    ) -> AsyncIterator[m.CardSearchResult]:
        """Every search result, page by page."""
        async for item in self._paginate(
            lambda p: self.search(
                q, game=game, set_code=set_code, number=number, set_id=set_id, lang=lang, currency=currency,
                page=p, page_size=page_size, include_printings=include_printings,
            ),
            "data",
            max_items,
        ):
            yield item

    async def card(self, card_id: str, *, id_type: Optional[str] = None, source: Optional[str] = None) -> m.CardResponse:
        """``GET /v1/cards/{card_id}``: card metadata and variants, no prices."""
        return cast(m.CardResponse, await self._get(f"/v1/cards/{segment(card_id)}", id_type=id_type, source=source))

    async def lookup(self, pokemontcg_id: str) -> m.LookupCardResponse:
        """``GET /v1/cards/lookup``: the Flipzi card for a pokemontcg.io id (e.g. ``sv3-125``)."""
        return cast(m.LookupCardResponse, await self._get("/v1/cards/lookup", pokemontcg_id=pokemontcg_id))

    async def lookup_tcgplayer(self, tcgplayer_id: Union[str, int]) -> m.LookupCardResponse:
        """``GET /v1/cards/lookup``: the Flipzi card for a TCGplayer product id (the number in
        ``tcgplayer.com/product/254761``). Only ids Flipzi verified against TCGplayer resolve."""
        return cast(m.LookupCardResponse, await self._get("/v1/cards/lookup", tcgplayer_id=str(tcgplayer_id)))

    async def lookup_cardmarket(self, cardmarket_id: Union[str, int]) -> m.LookupCardResponse:
        """``GET /v1/cards/lookup``: the Flipzi cards bound to a Cardmarket idProduct, as
        ``data["cards"]`` (one product can back more than one card)."""
        return cast(m.LookupCardResponse, await self._get("/v1/cards/lookup", cardmarket_id=str(cardmarket_id)))

    async def price(
        self,
        card_id: str,
        *,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        id_type: Optional[str] = None,
        source: Optional[str] = None,
    ) -> m.CardPriceResponse:
        """``GET /v1/cards/{card_id}/price``: current prices per grade."""
        return cast(
            m.CardPriceResponse,
            await self._get(f"/v1/cards/{segment(card_id)}/price", grade=grade, currency=currency, id_type=id_type, source=source),
        )

    async def history(
        self,
        card_id: str,
        *,
        period: Optional[PeriodArg] = None,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        id_type: Optional[str] = None,
        source: Optional[str] = None,
    ) -> m.CardHistoryResponse:
        """``GET /v1/cards/{card_id}/history``: price history."""
        return cast(
            m.CardHistoryResponse,
            await self._get(
                f"/v1/cards/{segment(card_id)}/history",
                period=period, grade=grade, currency=currency, id_type=id_type, source=source,
            ),
        )

    async def sold(
        self,
        card_id: str,
        *,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        language: Optional[SoldLanguageArg] = None,
        finish: Optional[FinishArg] = None,
        condition: Optional[ConditionArg] = None,
        id_type: Optional[str] = None,
        source: Optional[str] = None,
    ) -> m.CardSoldResponse:
        """``GET /v1/cards/{card_id}/sold``: eBay sold-price summary across marketplaces."""
        return cast(
            m.CardSoldResponse,
            await self._get(
                f"/v1/cards/{segment(card_id)}/sold",
                grade=grade, currency=currency, language=language, finish=finish, condition=condition,
                id_type=id_type, source=source,
            ),
        )

    async def marketplaces(
        self,
        card_id: str,
        *,
        marketplace: Optional[MarketplaceArg] = None,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        language: Optional[SoldLanguageArg] = None,
        finish: Optional[FinishArg] = None,
        condition: Optional[ConditionArg] = None,
        id_type: Optional[str] = None,
        source: Optional[str] = None,
    ) -> m.CardMarketplacesResponse:
        """``GET /v1/cards/{card_id}/marketplaces``: sold prices per eBay marketplace."""
        return cast(
            m.CardMarketplacesResponse,
            await self._get(
                f"/v1/cards/{segment(card_id)}/marketplaces",
                marketplace=marketplace, grade=grade, currency=currency, language=language, finish=finish,
                condition=condition, id_type=id_type, source=source,
            ),
        )

    async def sales(
        self,
        card_id: str,
        *,
        marketplace: Optional[MarketplaceArg] = None,
        period: Optional[PeriodArg] = None,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        language: Optional[SoldLanguageArg] = None,
        finish: Optional[FinishArg] = None,
        condition: Optional[ConditionArg] = None,
        best_offer: Optional[BestOfferArg] = None,
        page: Optional[int] = None,
        page_size: Optional[int] = None,
        id_type: Optional[str] = None,
        source: Optional[str] = None,
    ) -> m.CardSalesResponse:
        """``GET /v1/cards/{card_id}/sales``: one page of individual sold listings."""
        return cast(
            m.CardSalesResponse,
            await self._get(
                f"/v1/cards/{segment(card_id)}/sales",
                marketplace=marketplace, period=period, grade=grade, currency=currency, language=language,
                finish=finish, condition=condition, best_offer=best_offer, page=page, page_size=page_size, id_type=id_type, source=source,
            ),
        )

    async def iter_sales(
        self,
        card_id: str,
        *,
        marketplace: Optional[MarketplaceArg] = None,
        period: Optional[PeriodArg] = None,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        language: Optional[SoldLanguageArg] = None,
        finish: Optional[FinishArg] = None,
        condition: Optional[ConditionArg] = None,
        best_offer: Optional[BestOfferArg] = None,
        page_size: Optional[int] = None,
        max_items: Optional[int] = None,
    ) -> AsyncIterator[m.SoldSale]:
        """Every individual sale in the period, page by page."""
        async for item in self._paginate(
            lambda p: self.sales(
                card_id, marketplace=marketplace, period=period, grade=grade, currency=currency, language=language,
                finish=finish, condition=condition, best_offer=best_offer, page=p, page_size=page_size,
            ),
            "data.sales",
            max_items,
        ):
            yield item

    async def printings(
        self, card_id: str, *, currency: Optional[CurrencyArg] = None, id_type: Optional[str] = None, source: Optional[str] = None
    ) -> m.CardPrintingsResponse:
        """``GET /v1/cards/{card_id}/printings``: every printing of the card, with prices."""
        return cast(
            m.CardPrintingsResponse,
            await self._get(f"/v1/cards/{segment(card_id)}/printings", currency=currency, id_type=id_type, source=source),
        )

    async def analytics(
        self,
        card_id: str,
        *,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        id_type: Optional[str] = None,
        source: Optional[str] = None,
    ) -> m.CardAnalyticsResponse:
        """``GET /v1/cards/{card_id}/analytics``: trend, plus fair value, volatility and
        liquidity on pro and above."""
        return cast(
            m.CardAnalyticsResponse,
            await self._get(f"/v1/cards/{segment(card_id)}/analytics", grade=grade, currency=currency, id_type=id_type, source=source),
        )

    async def cardmarket(
        self,
        card_id: str,
        *,
        language: Optional[CardmarketLanguageArg] = None,
        seller_country: Optional[Union[str, Sequence[str]]] = None,
        id_type: Optional[str] = None,
        source: Optional[str] = None,
    ) -> m.CardCardmarketConditionsResponse:
        """``GET /v1/cards/{card_id}/cardmarket``: Cardmarket offers by grade and language.

        ``seller_country`` (API 1.20.0) narrows every figure to sellers in those countries:
        ISO codes or ``"eu"``, as ``"DE,AT"`` or ``["DE", "AT"]``."""
        return cast(
            m.CardCardmarketConditionsResponse,
            await self._get(
                f"/v1/cards/{segment(card_id)}/cardmarket",
                language=language,
                seller_country=csv_list(seller_country),
                id_type=id_type,
                source=source,
            ),
        )

    async def cardmarket_history(
        self,
        card_id: str,
        *,
        days: Optional[int] = None,
        language: Optional[CardmarketLanguageArg] = None,
        id_type: Optional[str] = None,
        source: Optional[str] = None,
    ) -> m.CardCardmarketHistoryResponse:
        """``GET /v1/cards/{card_id}/cardmarket/history``: daily Cardmarket figures."""
        return cast(
            m.CardCardmarketHistoryResponse,
            await self._get(
                f"/v1/cards/{segment(card_id)}/cardmarket/history", days=days, language=language, id_type=id_type, source=source
            ),
        )

    async def population(
        self, card_id: str, *, id_type: Optional[str] = None, source: Optional[str] = None
    ) -> m.CardPsaPopulationResponse:
        """``GET /v1/cards/{card_id}/population``: PSA population report."""
        return cast(
            m.CardPsaPopulationResponse,
            await self._get(f"/v1/cards/{segment(card_id)}/population", id_type=id_type, source=source),
        )

    async def auction_sales(
        self,
        card_id: str,
        *,
        grader: Optional[str] = None,
        grade: Optional[str] = None,
        marketplace: Optional[str] = None,
        finish: Optional[str] = None,
        from_: Optional[str] = None,
        to: Optional[str] = None,
        limit: Optional[int] = None,
        cursor: Optional[str] = None,
        id_type: Optional[str] = None,
        source: Optional[str] = None,
    ) -> m.CardAuctionSalesResponse:
        """``GET /v1/cards/{card_id}/auction-sales``: one page of completed auction-house sales
        (Goldin, Fanatics Collect, ALT), newest first. Mega plan only.

        ``marketplace`` is ``goldin``, ``fanatics_collect`` or ``alt``; ``finish`` is ``standard``,
        ``reverse_holo``, ``first_edition`` or ``first_edition_reverse_holo``; ``from_``/``to`` are
        ``YYYY-MM-DD`` (``from_`` because ``from`` is a Python keyword)."""
        params: dict[str, Any] = dict(
            grader=grader, grade=grade, marketplace=marketplace, finish=finish, to=to, limit=limit,
            cursor=cursor, id_type=id_type, source=source,
        )
        params["from"] = from_
        return cast(m.CardAuctionSalesResponse, await self._get(f"/v1/cards/{segment(card_id)}/auction-sales", **params))

    async def iter_auction_sales(
        self,
        card_id: str,
        *,
        grader: Optional[str] = None,
        grade: Optional[str] = None,
        marketplace: Optional[str] = None,
        finish: Optional[str] = None,
        from_: Optional[str] = None,
        to: Optional[str] = None,
        limit: Optional[int] = None,
        cursor: Optional[str] = None,
        max_items: Optional[int] = None,
    ) -> AsyncIterator[m.AuctionSale]:
        """Every auction-house sale matching the filters, following ``next_cursor`` until it is null."""
        seen = 0
        while True:
            res = await self.auction_sales(
                card_id, grader=grader, grade=grade, marketplace=marketplace, finish=finish,
                from_=from_, to=to, limit=limit, cursor=cursor,
            )
            sales = (res.get("data") or {}).get("sales") or []
            for sale in sales:
                if max_items is not None and seen >= max_items:
                    return
                seen += 1
                yield sale
            cursor = res.get("next_cursor")
            if not cursor or not sales:
                return

    async def updates(
        self,
        since: Optional[str] = None,
        *,
        cursor: Optional[str] = None,
        game: Optional[str] = None,
        set_id: Optional[str] = None,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        limit: Optional[int] = None,
        include: Optional[str] = None,
    ) -> m.CardUpdatesResponse:
        """``GET /v1/cards/updates``: one page of prices changed since a time (at most 7 days back)."""
        return cast(
            m.CardUpdatesResponse,
            await self._get(
                "/v1/cards/updates",
                since=since, cursor=cursor, game=game, set_id=set_id, grade=grade, currency=currency,
                limit=limit, include=include,
            ),
        )

    async def iter_updates(
        self,
        since: Optional[str] = None,
        *,
        cursor: Optional[str] = None,
        game: Optional[str] = None,
        set_id: Optional[str] = None,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        limit: Optional[int] = None,
        include: Optional[str] = None,
        max_items: Optional[int] = None,
    ) -> AsyncIterator[m.CardUpdatesResponseDataItem]:
        """Every price change since ``since``, following ``next_cursor`` until it is null."""
        seen = 0
        while True:
            res = await self.updates(
                since, cursor=cursor, game=game, set_id=set_id, grade=grade, currency=currency, limit=limit, include=include
            )
            data = res.get("data") or []
            for item in data:
                if max_items is not None and seen >= max_items:
                    return
                seen += 1
                yield item
            cursor = res.get("next_cursor")
            if not cursor or not data:
                return

    # ---- Market ----------------------------------------------------------------------

    async def movers(
        self,
        game: str,
        *,
        window: Optional[MoverWindowArg] = None,
        direction: Optional[MoverDirectionArg] = None,
        set_id: Optional[str] = None,
        limit: Optional[int] = None,
        currency: Optional[CurrencyArg] = None,
        min_price_cents: Optional[int] = None,
        min_change_pct: Optional[float] = None,
    ) -> m.MarketMoversResponse:
        """``GET /v1/market/movers``: biggest gainers and losers."""
        return cast(
            m.MarketMoversResponse,
            await self._get(
                "/v1/market/movers",
                game=game, window=window, direction=direction, set_id=set_id, limit=limit, currency=currency,
                min_price_cents=min_price_cents, min_change_pct=min_change_pct,
            ),
        )

    async def search_sealed(
        self,
        q: Optional[str] = None,
        *,
        game: Optional[str] = None,
        type: Optional[SealedTypeArg] = None,
        set_id: Optional[str] = None,
        priced: Optional[bool] = None,
        currency: Optional[CurrencyArg] = None,
        page: Optional[int] = None,
        page_size: Optional[int] = None,
    ) -> m.SearchSealedResponse:
        """``GET /v1/sealed``: one page of sealed products (booster boxes, ETBs, tins, ...)
        with their daily prices."""
        return cast(
            m.SearchSealedResponse,
            await self._get(
                "/v1/sealed",
                q=q, game=game, type=type, set_id=set_id, priced=priced, currency=currency,
                page=page, page_size=page_size,
            ),
        )

    async def iter_sealed(
        self,
        q: Optional[str] = None,
        *,
        game: Optional[str] = None,
        type: Optional[SealedTypeArg] = None,
        set_id: Optional[str] = None,
        priced: Optional[bool] = None,
        currency: Optional[CurrencyArg] = None,
        page_size: Optional[int] = None,
        max_items: Optional[int] = None,
    ) -> AsyncIterator[m.SealedProduct]:
        """Every sealed product matching the filters, page by page."""
        async for item in self._paginate(
            lambda p: self.search_sealed(
                q, game=game, type=type, set_id=set_id, priced=priced, currency=currency,
                page=p, page_size=page_size,
            ),
            "data",
            max_items,
        ):
            yield item

    async def sealed_product(self, sealed_id: str, *, currency: Optional[CurrencyArg] = None) -> m.SealedProductResponse:
        """``GET /v1/sealed/{sealed_id}``: one sealed product."""
        return cast(
            m.SealedProductResponse,
            await self._get(f"/v1/sealed/{segment(sealed_id)}", currency=currency),
        )

    async def sealed_comparisons(
        self, *, game: Optional[str] = None, set: Optional[str] = None
    ) -> m.SealedComparisonsResponse:
        """``GET /v1/sealed/comparisons``: booster-box price vs the estimated value of its contents."""
        return cast(m.SealedComparisonsResponse, await self._get("/v1/sealed/comparisons", game=game, set=set))

    async def sealed_comparison(self, slug: str, *, history_days: Optional[int] = None) -> m.SealedComparisonResponse:
        """``GET /v1/sealed/comparisons/{slug}``: one comparison, with daily history."""
        return cast(
            m.SealedComparisonResponse,
            await self._get(f"/v1/sealed/comparisons/{segment(slug)}", history_days=history_days),
        )

    async def sealed_cardmarket(
        self,
        sealed_id: str,
        *,
        language: Optional[CardmarketLanguageArg] = None,
        seller_country: Optional[Union[str, Sequence[str]]] = None,
    ) -> m.SealedCardmarketResponse:
        """``GET /v1/sealed/{sealed_id}/cardmarket``: Cardmarket offers for a sealed product.
        ``seller_country`` as on :meth:`cardmarket`."""
        return cast(
            m.SealedCardmarketResponse,
            await self._get(
                f"/v1/sealed/{segment(sealed_id)}/cardmarket", language=language, seller_country=csv_list(seller_country)
            ),
        )

    # ---- Bulk --------------------------------------------------------------------------

    async def bulk_prices(
        self,
        card_ids: Sequence[str],
        *,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        chunk_size: Optional[int] = None,
    ) -> m.BulkCardPricesResponse:
        """``POST /v1/cards/bulk``: prices for any number of cards, split to your plan's
        bulk cap and merged. 1 unit per id."""
        return cast(
            m.BulkCardPricesResponse,
            await self._bulk("/v1/cards/bulk", "prices", card_ids, {"grade": grade, "currency": currency}, chunk_size),
        )

    async def bulk_analytics(
        self,
        card_ids: Sequence[str],
        *,
        grade: Optional[str] = None,
        currency: Optional[CurrencyArg] = None,
        chunk_size: Optional[int] = None,
    ) -> m.BulkCardAnalyticsResponse:
        """``POST /v1/cards/bulk/analytics``: analytics for many cards, split to your
        plan's analytics cap. 3 units per id."""
        return cast(
            m.BulkCardAnalyticsResponse,
            await self._bulk("/v1/cards/bulk/analytics", "analytics", card_ids, {"grade": grade, "currency": currency}, chunk_size),
        )

    async def bulk_cardmarket(
        self,
        card_ids: Sequence[str],
        *,
        language: Optional[CardmarketLanguageArg] = None,
        seller_country: Optional[Union[str, Sequence[str]]] = None,
        chunk_size: Optional[int] = None,
    ) -> m.BulkCardmarketConditionsResponse:
        """``POST /v1/cards/bulk/cardmarket``: Cardmarket figures for many cards, split
        to your plan's bulk cap. ``seller_country`` as on :meth:`cardmarket`."""
        return cast(
            m.BulkCardmarketConditionsResponse,
            await self._bulk(
                "/v1/cards/bulk/cardmarket",
                "prices",
                card_ids,
                {"language": language, "seller_country": csv_list(seller_country)},
                chunk_size,
            ),
        )

    async def _bulk(
        self,
        path: str,
        cap_key: str,
        card_ids: Sequence[str],
        params: Dict[str, Any],
        chunk_size: Optional[int],
    ) -> Dict[str, Any]:
        if isinstance(card_ids, str):
            raise TypeError("card_ids must be a list of ids, not a single string")
        ids = dedupe_ids(card_ids)
        body = clean_body(params)
        if not ids:
            return cast(Dict[str, Any], await self.request("POST", path, json={**body, "card_ids": []}))
        size = max(1, chunk_size or self._bulk_caps.get(cap_key) or len(ids))
        pages: List[Dict[str, Any]] = []
        i = 0
        while i < len(ids):
            chunk = ids[i : i + size]
            try:
                pages.append(await self.request("POST", path, json={**body, "card_ids": chunk}))
                i += len(chunk)
            except FlipziError as err:
                cap = bulk_cap_from(err, len(chunk))
                if cap is None:
                    raise
                # Refused before billing; the refusal names the cap. Remember it and re-split.
                self._bulk_caps[cap_key] = cap
                size = cap
        return merge_pages(pages)

    # ---- Pagination ----------------------------------------------------------------------

    async def _paginate(self, fetch_page: Any, items_at: str, max_items: Optional[int]) -> AsyncIterator[Any]:
        page = 1
        seen = 0
        while True:
            res = await fetch_page(page)
            data: Any = res
            for key in items_at.split("."):
                data = (data or {}).get(key) if isinstance(data, dict) else None
            items = data or []
            for item in items:
                if max_items is not None and seen >= max_items:
                    return
                seen += 1
                yield item
            if page_done(res, page, len(items)):
                return
            page = (res.get("page") or page) + 1
