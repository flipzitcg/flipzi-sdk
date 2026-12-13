from __future__ import annotations

import asyncio
from typing import Any, Dict, List

import pytest

from flipzi import (
    DEFAULT_BASE_URL,
    AsyncFlipzi,
    Flipzi,
    FlipziError,
    Marketplace,
    ResponseMeta,
    __version__,
    grade,
)

from .mock_server import MockServer, Reply, fixture

CARD = "0908653a-ce24-4d7e-811e-78c2935bd822"
CARD2 = "bae3729e-4d27-4c7e-adf6-b7a6477552fe"
MISSING = "00000000-0000-4000-8000-000000000000"


@pytest.fixture(scope="module")
def mock():
    server = MockServer()
    yield server
    server.stop()


@pytest.fixture
def sleeps() -> List[float]:
    return []


@pytest.fixture
def client(mock: MockServer, sleeps: List[float]):
    mock.reset()
    c = Flipzi("fz_live_test", base_url=mock.url)
    c._sleep = sleeps.append  # record backoff instead of waiting
    yield c
    c.close()


def body(name: str) -> Any:
    return fixture(name)["body"]


def serve(mock: MockServer, route: str, name: str) -> None:
    f = fixture(name)
    mock.enqueue(route, Reply(f["status"], f["body"], f["headers"]))


def test_defaults_to_data_flipzi_io() -> None:
    assert DEFAULT_BASE_URL == "https://data.flipzi.io"
    with Flipzi("x") as c:
        assert c.base_url == "https://data.flipzi.io"
    with Flipzi("x", base_url="http://localhost:9/") as c:
        assert c.base_url == "http://localhost:9"


def test_api_key_from_env(monkeypatch: pytest.MonkeyPatch, mock: MockServer) -> None:
    mock.reset()
    monkeypatch.setenv("FLIPZI_API_KEY", "fz_live_env")
    with Flipzi(base_url=mock.url) as c:
        c.games()
    assert mock.seen[0].headers["x-api-key"] == "fz_live_env"


def test_sends_key_and_client_tag(client: Flipzi, mock: MockServer) -> None:
    client.games()
    h = mock.seen[0].headers
    assert h["x-api-key"] == "fz_live_test"
    assert h["x-flipzi-client"] == f"sdk-python/{__version__}"
    assert h["accept"] == "application/json"


def test_tag_client_false(mock: MockServer) -> None:
    mock.reset()
    with Flipzi("k", base_url=mock.url, tag_client=False) as c:
        c.games()
    assert "x-flipzi-client" not in mock.seen[0].headers


CASES = [
    ("health", lambda c: c.health(), "GET /v1/meta/health"),
    ("usage", lambda c: c.usage(), "GET /v1/meta/usage"),
    ("games", lambda c: c.games(), "GET /v1/catalog/games"),
    ("sets-p1", lambda c: c.sets("cyberpunk", page=1, page_size=5), "GET /v1/catalog/sets"),
    ("set-cards", lambda c: c.set_cards("sv03", game="pokemon", page_size=3), "GET /v1/catalog/sets/sv03/cards"),
    ("set-analytics", lambda c: c.set_analytics("sv03", game="pokemon"), "GET /v1/catalog/sets/sv03/analytics"),
    ("search", lambda c: c.search("charizard ex", game="pokemon", page_size=3), "GET /v1/cards/search"),
    ("card", lambda c: c.card(CARD), f"GET /v1/cards/{CARD}"),
    ("price", lambda c: c.price(CARD), f"GET /v1/cards/{CARD}/price"),
    ("history", lambda c: c.history(CARD, period="30d"), f"GET /v1/cards/{CARD}/history"),
    ("sold", lambda c: c.sold(CARD), f"GET /v1/cards/{CARD}/sold"),
    ("marketplaces", lambda c: c.marketplaces(CARD), f"GET /v1/cards/{CARD}/marketplaces"),
    ("marketplaces-de", lambda c: c.marketplaces(CARD, marketplace=Marketplace.EBAY_DE), f"GET /v1/cards/{CARD}/marketplaces"),
    ("sales", lambda c: c.sales(CARD, page_size=3), f"GET /v1/cards/{CARD}/sales"),
    ("printings", lambda c: c.printings(CARD), f"GET /v1/cards/{CARD}/printings"),
    ("analytics", lambda c: c.analytics(CARD), f"GET /v1/cards/{CARD}/analytics"),
    ("cardmarket", lambda c: c.cardmarket(CARD), f"GET /v1/cards/{CARD}/cardmarket"),
    ("cardmarket-history", lambda c: c.cardmarket_history(CARD, days=7), f"GET /v1/cards/{CARD}/cardmarket/history"),
    ("population", lambda c: c.population(CARD), f"GET /v1/cards/{CARD}/population"),
    ("updates-p1", lambda c: c.updates(**fixture("updates-p1")["request"]["query"]), "GET /v1/cards/updates"),
    ("movers", lambda c: c.movers("pokemon", limit=3), "GET /v1/market/movers"),
    ("sealed-search", lambda c: c.search_sealed(**fixture("sealed-search")["request"]["query"]), "GET /v1/sealed"),
    (
        "sealed-product",
        lambda c: c.sealed_product(fixture("sealed-product")["request"]["path"].split("/")[3]),
        "GET " + fixture("sealed-product")["request"]["path"],
    ),
    ("sealed-comparisons", lambda c: c.sealed_comparisons(game="pokemon"), "GET /v1/sealed/comparisons"),
    ("sealed-comparison", lambda c: c.sealed_comparison("paldea-evolved"), "GET /v1/sealed/comparisons/paldea-evolved"),
    (
        "sealed-cardmarket",
        lambda c: c.sealed_cardmarket(fixture("sealed-cardmarket")["request"]["path"].split("/")[3]),
        "GET " + fixture("sealed-cardmarket")["request"]["path"],
    ),
]


@pytest.mark.parametrize("name,call,route", CASES, ids=[c[0] for c in CASES])
def test_each_endpoint_returns_recorded_body(client: Flipzi, mock: MockServer, name: str, call: Any, route: str) -> None:
    assert call(client) == body(name)
    assert f"{mock.seen[0].method} {mock.seen[0].path}" == route


@pytest.mark.parametrize("name,call,route", CASES, ids=[c[0] for c in CASES])
def test_async_client_matches(mock: MockServer, name: str, call: Any, route: str) -> None:
    async def run() -> Any:
        async with AsyncFlipzi("fz_live_test", base_url=mock.url) as c:
            return await call(c)

    mock.reset()
    assert asyncio.run(run()) == body(name)
    assert f"{mock.seen[0].method} {mock.seen[0].path}" == route


def test_query_params_and_enums(client: Flipzi, mock: MockServer) -> None:
    client.marketplaces(CARD, marketplace=Marketplace.EBAY_UK, currency="usd", grade=grade("PSA", 10), condition=None)
    assert mock.seen[0].query == {"marketplace": "ebay_uk", "currency": "usd", "grade": "PSA_10"}


def test_booleans_are_true_false(client: Flipzi, mock: MockServer) -> None:
    mock.route("GET /v1/catalog/sets/sv03/cards", lambda r: Reply(200, {"data": [], "page": 1, "page_size": 100, "total": 0}))
    client.set_cards("sv03", include_printings=True)
    assert mock.seen[0].query["include_printings"] == "true"


def test_set_ids_reach_the_api_unencoded(client: Flipzi, mock: MockServer) -> None:
    mock.route("GET /v1/catalog/sets/K+K/cards", lambda r: Reply(200, {"data": [], "page": 1, "page_size": 100, "total": 0}))
    client.set_cards("K+K")
    assert mock.seen[0].raw_path == "/v1/catalog/sets/K+K/cards"


def test_path_ids_encoded_where_needed(client: Flipzi, mock: MockServer) -> None:
    mock.route("GET /v1/cards/ex10-?/price", lambda r: Reply(200, {"data": {}}))
    client.price("ex10-?")
    assert mock.seen[0].raw_path == "/v1/cards/ex10-%3F/price"


def test_api_error_fields(client: Flipzi, mock: MockServer) -> None:
    f = fixture("err-not-found")
    serve(mock, f"GET {f['request']['path']}", "err-not-found")
    with pytest.raises(FlipziError) as ei:
        client.card(MISSING)
    e = ei.value
    assert e.status == 404
    assert e.code == "CARD_NOT_FOUND"
    assert e.request_id == f["body"]["error"]["request_id"]
    assert "search" in (e.next_step or "")
    assert len(mock.seen) == 1, "404 is not retried"


@pytest.mark.parametrize("name", ["err-invalid-uuid", "err-key-invalid", "err-key-required", "err-plan-locked"])
def test_recorded_errors_parse(client: Flipzi, mock: MockServer, name: str) -> None:
    f = fixture(name)
    serve(mock, "GET /v1/catalog/games", name)
    with pytest.raises(FlipziError) as ei:
        client.games()
    want = f["body"]["error"]
    assert (ei.value.status, ei.value.code, ei.value.request_id) == (f["status"], want["code"], want["request_id"])
    assert ei.value.details == want["details"]


def test_non_json_error(mock: MockServer) -> None:
    mock.reset()
    mock.enqueue("GET /v1/catalog/games", Reply(502, raw="<html>Bad gateway</html>", headers={"content-type": "text/html"}))
    with Flipzi("k", base_url=mock.url, max_retries=0) as c, pytest.raises(FlipziError) as ei:
        c.games()
    assert ei.value.code == "HTTP_502"


def test_429_retried_after_retry_after(client: Flipzi, mock: MockServer, sleeps: List[float]) -> None:
    mock.enqueue("GET /v1/catalog/games", Reply(429, body("err-rate-limited"), {"retry-after": "2"}))
    assert client.games() == body("games")
    assert sleeps == [2.0]
    assert len(mock.seen) == 2


def test_5xx_backoff_up_to_max_retries(client: Flipzi, mock: MockServer, sleeps: List[float]) -> None:
    err = {"error": {"code": "SERVICE_UNAVAILABLE", "message": "x", "details": {}, "request_id": "r"}}
    mock.enqueue("GET /v1/catalog/games", Reply(503, err), Reply(503, err), Reply(503, err))
    with pytest.raises(FlipziError) as ei:
        client.games()
    assert ei.value.code == "SERVICE_UNAVAILABLE"
    assert len(mock.seen) == 3
    assert 0.25 <= sleeps[0] <= 0.5 and 0.5 <= sleeps[1] <= 1.0


def test_max_retries_zero_and_per_call(mock: MockServer) -> None:
    mock.reset()
    err = {"error": {"code": "INTERNAL_ERROR", "message": "x", "details": {}, "request_id": "r"}}
    mock.enqueue("GET /v1/catalog/games", Reply(500, err), Reply(500, err))
    with Flipzi("k", base_url=mock.url, max_retries=0) as c:
        c._sleep = lambda s: None
        with pytest.raises(FlipziError):
            c.games()
        assert len(mock.seen) == 1
        assert c.request("GET", "/v1/catalog/games", max_retries=1) == body("games")


def test_quota_exceeded_not_retried(client: Flipzi, mock: MockServer) -> None:
    mock.enqueue(
        "GET /v1/catalog/games",
        Reply(429, {"error": {"code": "QUOTA_EXCEEDED", "message": "used", "details": {}, "request_id": "r"}}, {"retry-after": "3"}),
    )
    with pytest.raises(FlipziError) as ei:
        client.games()
    assert (ei.value.code, ei.value.retry_after) == ("QUOTA_EXCEEDED", 3.0)
    assert len(mock.seen) == 1


def test_long_retry_after_raises(client: Flipzi, mock: MockServer, sleeps: List[float]) -> None:
    mock.enqueue("GET /v1/catalog/games", Reply(429, body("err-rate-limited"), {"retry-after": "3600"}))
    with pytest.raises(FlipziError) as ei:
        client.games()
    assert ei.value.retry_after == 3600
    assert sleeps == []


def test_network_error() -> None:
    with Flipzi("k", base_url="http://127.0.0.1:9", max_retries=1) as c:
        c._sleep = lambda s: None
        with pytest.raises(FlipziError) as ei:
            c.games()
    assert ei.value.status == 0 and ei.value.code == "NETWORK_ERROR"


def test_quota_headers(mock: MockServer) -> None:
    mock.reset()
    metas: List[ResponseMeta] = []
    with Flipzi("k", base_url=mock.url, on_response=metas.append) as c:
        c.price(CARD)
        assert c.last_response is metas[0]
    m = metas[0]
    assert (m.quota_limit, m.quota_remaining, m.quota_period, m.quota_scope) == (250000, 249876, "2026-10", "account")
    assert (m.rate_limit_limit, m.rate_limit_remaining) == (300, 299)
    assert m.request_id == fixture("price")["headers"]["x-request-id"]


def test_iter_sets_walks_every_page(client: Flipzi, mock: MockServer) -> None:
    names = [s["set_id"] for s in client.iter_sets("cyberpunk", page_size=5)]
    assert len(names) == body("sets-p1")["total"]
    assert [s.query["page"] for s in mock.seen] == ["1", "2", "3"]


def test_iter_max_items(client: Flipzi, mock: MockServer) -> None:
    assert len(list(client.iter_sets("cyberpunk", page_size=5, max_items=7))) == 7
    assert len(mock.seen) == 2


def test_iter_updates_follows_cursor(client: Flipzi, mock: MockServer) -> None:
    p1 = fixture("updates-p1")
    q = p1["request"]["query"]
    got = list(client.iter_updates(q["since"], limit=int(q["limit"]), game=q["game"], max_items=4))
    assert len(got) == 4
    assert mock.seen[1].query["cursor"] == p1["body"]["next_cursor"]


def test_iter_crosswalk_follows_cursor_past_a_short_page(client: Flipzi, mock: MockServer) -> None:
    row = {"external_id": "274349", "card_id": CARD, "game": "pokemon", "set_id": "base1", "number": "4", "printing": None}

    def page(req: Any) -> Reply:
        c = req.query.get("cursor")
        data, nxt = ([row], "c1") if c is None else ([], "c2") if c == "c1" else ([row], None)
        return Reply(200, {"data": data, "next_cursor": nxt, "source": "cardmarket", "game": "pokemon",
                           "count": len(data), "has_more": nxt is not None})

    mock.route("GET /v1/crosswalk/cardmarket", page)
    assert len(list(client.iter_crosswalk("cardmarket", "pokemon"))) == 2
    assert [s.query.get("cursor") for s in mock.seen] == [None, "c1", "c2"]
    assert mock.seen[0].query["game"] == "pokemon"


def test_iter_sales_pages_over_data_sales(client: Flipzi, mock: MockServer) -> None:
    sales = body("sales")["data"]["sales"]

    def page(req: Any) -> Reply:
        p = int(req.query["page"])
        return Reply(200, {"data": {"card_id": CARD, "sales": sales[:1] if p <= 2 else []}, "page": p, "page_size": 1, "total": 2})

    mock.route(f"GET /v1/cards/{CARD}/sales", page)
    assert len(list(client.iter_sales(CARD, page_size=1))) == 2


def test_sales_and_iter_sales_send_best_offer(client: Flipzi, mock: MockServer) -> None:
    mock.route(f"GET /v1/cards/{CARD}/sales",
               lambda req: Reply(200, {"data": {"card_id": CARD, "sales": []}, "page": 1, "page_size": 1, "total": 0}))
    before = len(mock.seen)
    client.sales(CARD, best_offer="exclude")
    assert dict(mock.seen[before].query) == {"best_offer": "exclude"}
    assert list(client.iter_sales(CARD, best_offer="only")) == []
    assert mock.seen[before + 1].query["best_offer"] == "only"


def test_auction_sales_filters_and_cursor(client: Flipzi, mock: MockServer) -> None:
    def page(req: Any) -> Reply:
        second = bool(req.query.get("cursor"))
        sale = {"sale_id": "g2" if second else "g1", "finish": "first_edition", "shadowless": False}
        return Reply(200, {"data": {"card_id": CARD, "filters": {}, "sales": [sale]}, "limit": 1,
                           "next_cursor": None if second else "c2"})

    mock.route(f"GET /v1/cards/{CARD}/auction-sales", page)
    before = len(mock.seen)
    one = client.auction_sales(CARD, grader="PSA", grade="10", marketplace="goldin", finish="first_edition",
                               from_="2026-10-01", limit=1)
    assert one["data"]["sales"][0]["finish"] == "first_edition"
    assert dict(mock.seen[before].query) == {"grader": "PSA", "grade": "10", "marketplace": "goldin",
                                             "finish": "first_edition", "from": "2026-10-01", "limit": "1"}
    before = len(mock.seen)
    assert [s["sale_id"] for s in client.iter_auction_sales(CARD, limit=1)] == ["g1", "g2"]
    assert mock.seen[before + 1].query["cursor"] == "c2"


def test_async_iterators(mock: MockServer) -> None:
    async def run() -> List[Any]:
        async with AsyncFlipzi("k", base_url=mock.url) as c:
            return [s async for s in c.iter_sets("cyberpunk", page_size=5)]

    mock.reset()
    assert len(asyncio.run(run())) == body("sets-p1")["total"]


def _bulk_route(mock: MockServer, calls: List[List[str]], cap: int) -> None:
    recorded = body("bulk")

    def handle(req: Any) -> Reply:
        ids = req.body["card_ids"]
        calls.append(ids)
        if len(ids) > cap:
            return Reply(422, {"error": {"code": "BULK_LIMIT_EXCEEDED", "message": "Too many ids.",
                                         "details": {"requested_ids": len(ids), "your_bulk_cap": cap}, "request_id": "r"}})
        found = [d for d in recorded["data"] if d["card_id"] in ids]
        return Reply(200, {**recorded, "data": found, "not_found": [i for i in ids if i not in [d["card_id"] for d in found]]})

    mock.route("POST /v1/cards/bulk", handle)


def test_bulk_splits_to_reported_cap_and_merges(client: Flipzi, mock: MockServer) -> None:
    calls: List[List[str]] = []
    _bulk_route(mock, calls, cap=2)
    res = client.bulk_prices([CARD, CARD2, CARD.upper(), MISSING], grade="RAW")
    assert [len(c) for c in calls] == [3, 2, 1]
    assert [d["card_id"] for d in res["data"]] == [CARD, CARD2]
    assert res["not_found"] == [MISSING]
    assert mock.seen[1].body["grade"] == "RAW"
    calls.clear()
    client.bulk_prices([CARD, CARD2, MISSING])
    assert [len(c) for c in calls] == [2, 1], "the cap is remembered"


def test_bulk_chunk_size(client: Flipzi, mock: MockServer) -> None:
    sizes: List[int] = []

    def handle(req: Any) -> Reply:
        sizes.append(len(req.body["card_ids"]))
        return Reply(200, body("bulk-analytics"))

    mock.route("POST /v1/cards/bulk/analytics", handle)
    client.bulk_analytics([f"id-{i}" for i in range(5)], chunk_size=2)
    assert sizes == [2, 2, 1]


def test_bulk_rejects_a_bare_string(client: Flipzi) -> None:
    with pytest.raises(TypeError):
        client.bulk_prices(CARD)  # type: ignore[arg-type]


def test_bulk_cardmarket(client: Flipzi) -> None:
    assert client.bulk_cardmarket([CARD]) == body("bulk-cardmarket")


def test_lookup_tcgplayer(client: Flipzi, mock: MockServer) -> None:
    f = fixture("lookup-tcgplayer")
    mock.route("GET /v1/cards/lookup", lambda r: Reply(200, f["body"]))
    assert client.lookup_tcgplayer(254761) == f["body"]
    assert mock.seen[0].query == {"tcgplayer_id": "254761"}
    client.lookup_tcgplayer("254761")
    assert mock.seen[1].query == {"tcgplayer_id": "254761"}


def test_lookup_cardmarket(client: Flipzi, mock: MockServer) -> None:
    f = fixture("lookup-cardmarket")
    mock.route("GET /v1/cards/lookup", lambda r: Reply(200, f["body"]))
    assert client.lookup_cardmarket(869847) == f["body"]
    assert mock.seen[0].query == {"cardmarket_id": "869847"}


def test_cardmarket_seller_country(client: Flipzi, mock: MockServer) -> None:
    client.cardmarket(CARD, seller_country=["DE", "AT"])
    assert mock.seen[0].query == {"seller_country": "DE,AT"}
    client.cardmarket(CARD, seller_country="eu")
    assert mock.seen[1].query == {"seller_country": "eu"}
    sealed = fixture("sealed-cardmarket")["request"]["path"].split("/")[3]
    client.sealed_cardmarket(sealed, seller_country=["FR"])
    assert mock.seen[2].query == {"seller_country": "FR"}
    client.bulk_cardmarket([CARD], seller_country=["eu", "CH"])
    assert mock.seen[3].body == {"seller_country": "eu,CH", "card_ids": [CARD]}


def test_async_bulk(mock: MockServer) -> None:
    calls: List[List[str]] = []
    mock.reset()
    _bulk_route(mock, calls, cap=1)

    async def run() -> Dict[str, Any]:
        async with AsyncFlipzi("k", base_url=mock.url) as c:
            return dict(await c.bulk_prices([CARD, CARD2]))

    res = asyncio.run(run())
    assert [len(c) for c in calls] == [2, 1, 1]
    assert len(res["data"]) == 2


# ---- Data API 1.34.0 endpoints (fixtures copied from api-data/docs/examples) ---------------


def req(name: str) -> Any:
    return fixture(name)["request"]


def path_id(name: str, i: int = 3) -> str:
    return req(name)["path"].split("/")[i]


CASES_134 = [
    ("indices", lambda c: c.indices()),
    ("index", lambda c: c.index("pokemon-500")),
    ("index-history", lambda c: c.index_history("pokemon-500", period="30d")),
    ("supply", lambda c: c.supply(path_id("supply"), language="en")),
    ("value", lambda c: c.value(path_id("value"))),
    ("liquidity", lambda c: c.liquidity(path_id("liquidity"))),
    ("regions", lambda c: c.regions(path_id("regions"))),
    ("grading-value", lambda c: c.grading_value(path_id("grading-value"), assumed_grade="10")),
    ("gaps", lambda c: c.gaps(**req("gaps")["query"])),
    ("bulk-value", lambda c: c.bulk_value(req("bulk-value")["body"]["card_ids"])),
    ("bulk-grading-value", lambda c: c.bulk_grading_value(req("bulk-grading-value")["body"]["card_ids"])),
    ("parse-title", lambda c: c.parse_titles(req("parse-title")["body"]["titles"])),
    ("webhooks-list", lambda c: c.webhooks()),
    ("webhook-create", lambda c: c.create_webhook(**req("webhook-create")["body"])),
    ("webhook-update", lambda c: c.update_webhook(path_id("webhook-update"), **req("webhook-update")["body"])),
    ("webhook-delete", lambda c: c.delete_webhook(path_id("webhook-delete"))),
    ("webhook-test", lambda c: c.test_webhook(path_id("webhook-test"))),
    ("webhook-rotate", lambda c: c.rotate_webhook_secret(path_id("webhook-rotate"))),
    ("webhook-deliveries", lambda c: c.webhook_deliveries(path_id("webhook-deliveries"))),
    ("exports-list", lambda c: c.exports(game="pokemon")),
    ("exports-download", lambda c: c.export_download("pokemon", "latest")),
    ("collection-sources", lambda c: c.collection_sources()),
    ("collection-value", lambda c: c.value_collection(req("collection-value")["body"]["items"])),
]


@pytest.mark.parametrize("name,call", CASES_134, ids=[c[0] for c in CASES_134])
def test_134_endpoints_return_recorded_body(client: Flipzi, mock: MockServer, name: str, call: Any) -> None:
    assert call(client) == body(name)
    assert f"{mock.seen[0].method} {mock.seen[0].path}" == f"{req(name)['method']} {req(name)['path']}"


@pytest.mark.parametrize("name,call", CASES_134, ids=[c[0] for c in CASES_134])
def test_134_async_client_matches(mock: MockServer, name: str, call: Any) -> None:
    async def run() -> Any:
        async with AsyncFlipzi("fz_live_test", base_url=mock.url) as c:
            return await call(c)

    mock.reset()
    assert asyncio.run(run()) == body(name)


def test_include_liquidity_and_movers_sort(client: Flipzi, mock: MockServer) -> None:
    mock.route(f"GET /v1/cards/{CARD}/analytics", lambda s: Reply(200, {"data": {}}))
    client.analytics(CARD, include="liquidity")
    assert mock.seen[0].query["include"] == "liquidity"
    mock.reset()
    mock.route("POST /v1/cards/bulk/analytics", lambda s: Reply(200, {"data": []}))
    client.bulk_analytics([CARD], include="liquidity")
    assert mock.seen[0].body["include"] == "liquidity"
    mock.reset()
    mock.route("GET /v1/market/movers", lambda s: Reply(200, {"data": {}}))
    client.movers("pokemon", sort="liquidity")
    assert mock.seen[0].query["sort"] == "liquidity"


def test_parse_titles_sends_50_a_request(client: Flipzi, mock: MockServer) -> None:
    mock.route(
        "POST /v1/parse-title",
        lambda s: Reply(200, {"data": [{"title": t} for t in s.body["titles"]], "meta": {"game": "pokemon"}}),
    )
    res = client.parse_titles([f"title {i}" for i in range(120)], game="pokemon")
    assert [len(s.body["titles"]) for s in mock.seen] == [50, 50, 20]
    assert mock.seen[0].body["game"] == "pokemon"
    assert len(res["data"]) == 120


def test_bulk_grading_value_caps_at_100(client: Flipzi, mock: MockServer) -> None:
    mock.route("POST /v1/cards/bulk/grading-value", lambda s: Reply(200, {"data": [], "not_found": []}))
    ids = [f"00000000-0000-4000-8000-{i:012d}" for i in range(150)]
    client.bulk_grading_value(ids, chunk_size=500)
    assert [len(s.body["card_ids"]) for s in mock.seen] == [100, 50]


def test_value_collection_json_and_csv(client: Flipzi, mock: MockServer) -> None:
    ok = lambda s: Reply(200, {"items": [], "unmatched": [], "totals": {}, "meta": {}})  # noqa: E731
    mock.route("POST /v1/collections/value", ok)
    client.value_collection([{"name": "Charizard ex", "set": "OBF", "number": "125", "quantity": 2}])
    assert mock.seen[0].headers["content-type"] == "application/json"
    assert len(mock.seen[0].body["items"]) == 1
    mock.reset()
    mock.route("POST /v1/collections/value", ok)
    client.value_collection(csv="Name,Set\nCharizard ex,OBF\n", source="collectr")
    assert mock.seen[0].headers["content-type"].startswith("multipart/form-data; boundary=")
    assert 'name="source"\r\n\r\ncollectr' in mock.seen[0].body
    assert "Charizard ex,OBF" in mock.seen[0].body
    with pytest.raises(TypeError):
        client.value_collection()


def test_iter_gaps_follows_cursor(client: Flipzi, mock: MockServer) -> None:
    mock.enqueue(
        "GET /v1/market/gaps",
        Reply(200, {"data": [{"card_id": "a"}, {"card_id": "b"}], "next_cursor": "c2"}),
        Reply(200, {"data": [{"card_id": "c"}], "next_cursor": None}),
    )
    got = [g["card_id"] for g in client.iter_gaps("pokemon", buy_region="EU")]
    assert got == ["a", "b", "c"]
    assert mock.seen[1].query["cursor"] == "c2"
