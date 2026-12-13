"""Every Data API operation in the spec has a method on both clients. A new route
in ../spec/openapi.yaml fails here until a method is added and mapped below."""
from __future__ import annotations

import inspect
from pathlib import Path

import pytest

from flipzi import AsyncFlipzi, Flipzi

yaml = pytest.importorskip("yaml")

METHOD_FOR_OPERATION = {
    "getHealth": "health",
    "getUsage": "usage",
    "listGames": "games",
    "listSets": "sets",
    "listSetCards": "set_cards",
    "getSetAnalytics": "set_analytics",
    "searchCards": "search",
    "getCardUpdates": "updates",
    "getCrosswalk": "crosswalk",
    "lookupCard": "lookup",
    "getMarketMovers": "movers",
    "searchSealed": "search_sealed",
    "getSealedProduct": "sealed_product",
    "getSealedComparisons": "sealed_comparisons",
    "getSealedComparison": "sealed_comparison",
    "getSealedCardmarket": "sealed_cardmarket",
    "getCard": "card",
    "getCardPrice": "price",
    "getCardSold": "sold",
    "getCardMarketplaces": "marketplaces",
    "getCardSales": "sales",
    "getCardPrintings": "printings",
    "getCardHistory": "history",
    "getCardAnalytics": "analytics",
    "getCardCardmarketConditions": "cardmarket",
    "getCardCardmarketHistory": "cardmarket_history",
    "getCardPsaPopulation": "population",
    "getCardAuctionSales": "auction_sales",
    "bulkCardPrices": "bulk_prices",
    "bulkCardAnalytics": "bulk_analytics",
    "bulkCardmarketConditions": "bulk_cardmarket",
    "listIndices": "indices",
    "getIndex": "index",
    "getIndexHistory": "index_history",
    "getCardSupply": "supply",
    "getCardValue": "value",
    "getCardLiquidity": "liquidity",
    "getCardRegions": "regions",
    "getCardGradingValue": "grading_value",
    "getMarketGaps": "gaps",
    "bulkCardValue": "bulk_value",
    "bulkCardGradingValue": "bulk_grading_value",
    "parseTitles": "parse_titles",
    "valueCollection": "value_collection",
    "listCollectionSources": "collection_sources",
    "listWebhooks": "webhooks",
    "createWebhook": "create_webhook",
    "updateWebhook": "update_webhook",
    "deleteWebhook": "delete_webhook",
    "testWebhook": "test_webhook",
    "rotateWebhookSecret": "rotate_webhook_secret",
    "listWebhookDeliveries": "webhook_deliveries",
    "listExports": "exports",
    "downloadExport": "export_download",
}


def spec_operations() -> list:
    spec = yaml.safe_load((Path(__file__).resolve().parents[2] / "spec" / "openapi.yaml").read_text(encoding="utf-8"))
    ops = []
    for item in spec["paths"].values():
        if "servers" in item:  # scanner host
            continue
        ops += [op["operationId"] for op in item.values() if isinstance(op, dict) and "operationId" in op]
    return ops


def test_every_spec_operation_has_a_method() -> None:
    ops = spec_operations()
    missing = [op for op in ops if op not in METHOD_FOR_OPERATION]
    assert missing == [], "add a method to _async_client.py, run scripts/unasync.py, and map it here"
    for op, name in METHOD_FOR_OPERATION.items():
        assert op in ops, f"{op} is no longer in the spec"
        assert callable(getattr(Flipzi, name, None)), name
        assert inspect.iscoroutinefunction(getattr(AsyncFlipzi, name)), name
