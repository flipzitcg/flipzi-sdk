# Changelog

This package follows [Semantic Versioning](https://semver.org/). Until 1.0.0, a minor
version may contain breaking changes; patch versions never do.

## 0.11.0 (2026-12-12)

Data API 1.34.0: every route added since 1.33.0.

- Card reads: `supply()`, `value()`, `liquidity()`, `regions()` and `grading_value()`.
- Market: `gaps()` and `iter_gaps()` (follows `next_cursor`, takes `max_items`); `indices()`,
  `index()` and `index_history()`.
- Bulk: `bulk_value()` (your plan's bulk cap) and `bulk_grading_value()` (never more than 100 ids
  a request, whatever `chunk_size` says).
- `parse_titles()` sends 50 titles a request and merges the answers, so you can pass any number.
- `value_collection()` takes the rows as dicts (JSON) or a collection app's CSV export as
  `csv=` with `source=` (a multipart upload); `collection_sources()` lists the apps it reads.
- Webhooks (direct plans), sync and async: `webhooks()`, `create_webhook()`, `update_webhook()`,
  `delete_webhook()`, `test_webhook()`, `rotate_webhook_secret()`, `webhook_deliveries()`.
- Snapshots: `exports()` and `export_download()`.
- `analytics()` and `bulk_analytics()` accept `include="liquidity"`; `movers()` accepts
  `sort="liquidity"`.
- `request()` takes `files=` and `data=` for a multipart upload.
- Generated types follow spec 1.34.0.

## 0.10.0 (2026-12-05)

Data API 1.32.0 and 1.33.0: the id crosswalk, and lookup misses that say why.

- `crosswalk(source, game)` and `iter_crosswalk()` (sync and async) read `GET /v1/crosswalk/{source}`: every Cardmarket idProduct
  (`'cardmarket'`), TCGplayer product id (`'tcgplayer'`) or pokemontcg.io id (`'pokemontcg'`)
  the lookup resolves in a game, with its Flipzi card, 1,000 rows a page. The iterator
  follows `next_cursor` to the end (a page can be short while more follow) and takes
  `max_items`. Ultra and above, 5 units a page; `include="sealed"` adds sealed products.
- A lookup 404 (`CARD_NOT_FOUND`) now carries `id_status` (`known_unpriced`,
  `sealed_product`, `unknown`), `supported_ids`, `search` and `next_step` in the error's
  `details`. Code and message are unchanged.
- Generated types follow spec 1.33.0.

## 0.9.0 (2026-12-03)

Data API 1.31.0: graded prices from eBay sales, and search by printed number.

- Graded prices (any grade other than `RAW`) now come from the median of recent eBay
  sales first, ahead of Cardmarket's graded quote. `market` can be `'ebay'` (added to the
  generated types), and `methodology_version` is `2026.12`. `RAW` prices are unchanged.
- `observation_count` is documented as the number of markets quoting a grade, not a
  number of sales.
- `search()` accepts the number and set code printed on the card inside the query
  (`'charizard 199/165'`, `'MEW 199'`). An empty result for a query with a number carries
  `hint`.
- Generated types follow spec 1.31.0.

## 0.8.0 (2026-11-24)

Data API 1.29.0 and 1.30.0: best-offer sales.

- `sales()` and `iter_sales()` take `best_offer`: `"exclude"` lists only confirmed prices,
  `"only"` the best-offer sales still at the listed price, `"include"` (the default)
  everything.
- Each sale carries `price_confirmed` (`false` only for a best-offer sale priced at the
  listed price) and `native.listed_minor` (the asking price of a best-offer sale whose
  accepted amount is known). Accepted amounts come from eBay's price data on ebay.com,
  ebay.co.uk and ebay.de.
- Prices from `sold()` and `marketplaces()` carry `best_offer_count`: how many of
  `sample_size` are best-offer sales at the listed price.
- Repository and issue links now point to GitHub (`github.com/flipzitcg/flipzi-sdk`).
  Added search keywords. (This was 0.7.1, which was never published.)
- Generated types follow spec 1.30.0.

## 0.7.0 (2026-11-22)

Data API 1.27.0: French on Cardmarket.

- `CardmarketLanguage.FR` (`"fr"`): `language` on the Cardmarket methods takes French, the
  French printings of English Pokémon cards. `languages` keeps the order `en`, `ja`, `de`,
  `es`, `it`, `fr`, and `daily_lowest_near_mint` can carry a `fr` entry.
- Models follow spec 1.27.0.

## 0.6.0 (2026-11-16)

Data API 1.25.0: auction-house sales, on the Mega plan.

- `auction_sales(card_id, ...)`: one page of completed sales of a card at Goldin, Fanatics
  Collect and ALT, newest first. Filters `grader`, `grade`, `marketplace`, `finish`, `from_`,
  `to`, `limit`, `cursor`. Each sale has its grade, cert number when shown, the published price
  (buyer's premium included, hammer split out where derivable), EUR and USD at the sale-date
  rate, the listing link, and the `finish` its title states (`first_edition`, `reverse_holo` ...).
- `iter_auction_sales(card_id, ...)`: every matching sale, following `next_cursor`.
- Other plans get `403 PLAN_FEATURE_LOCKED`.

## 0.5.0 (2026-11-11)

Data API 1.24.0: sealed products. More than 7,600 of them (Pokémon, Japanese Pokémon, One Piece,
Lorcana, Riftbound), searchable on Pro and above, each with its daily Cardmarket and TCGplayer price.

- `search_sealed(q, game=, type=, set_id=, priced=, currency=)` and `iter_sealed(...)`: search sealed products by name,
  game, type and set. Each row has `type`, `prices[]` (`cardmarket`, `tcgplayer`), Cardmarket and
  TCGplayer product ids, and `cardmarket_offers`.
- `sealed_product(sealed_id)`: one sealed product.
- `SealedType` enum: `booster_box`, `elite_trainer_box`, `booster_bundle`, `booster_pack`, `blister`,
  `tin`, `deck`, `collection`, `case`, `accessory`, `other`.
- The id is the `sealed_id` of `sealed_cardmarket()` (Ultra and above), which now reaches every
  covered product, not only the booster boxes of `sealed_comparisons()`.
- `POST /v1/cards/bulk` rows carry `cardmarket_product_id` (types updated).

## 0.4.0 (2026-11-05)

Data API 1.23.0: German, Spanish and Italian cards.

- Cardmarket routes take `language` `CardmarketLanguage.DE` / `.ES` / `.IT` (and the `"de"`, `"es"`, `"it"` literals): the German, Spanish and Italian
  printings of English Pokémon cards, on the same card id.
- Cardmarket card responses carry `daily_lowest_near_mint`: the cheapest Near Mint copy in
  German, Spanish and Italian from Cardmarket's daily figures.
- Sold prices for `language` `DE`, `ES` and `IT` are one pool of that language's sales on every
  eBay site: `valuation_type` is `pooled_comps` there (types updated).

## 0.3.0 (2026-11-02)

Data API 1.21.0 and 1.22.0: look a card up by its Cardmarket or TCGplayer product id.

- `lookup_tcgplayer(tcgplayer_id)`: the Flipzi card for a TCGplayer product id (the number in
  `tcgplayer.com/product/<id>`). Only ids Flipzi verified against TCGplayer's own product
  record resolve; others are a 404 `FlipziError`.
- `lookup_cardmarket(cardmarket_id)`: the Flipzi cards bound to a Cardmarket idProduct, as `data.cards`.
- Cardmarket responses carry `cardmarket_product_id`, the product the figures were read from.
- `lookup()` is unchanged.

## 0.2.0 (2026-10-29)

Data API 1.20.0: Cardmarket prices by seller country.

- `cardmarket()`, `sealed_cardmarket()` and `bulk_cardmarket()` take `seller_country=`:
  ISO country codes or `"eu"`, as `"DE,AT"` or `["DE", "AT"]`. Every Cardmarket figure
  is then computed from sellers in those countries only. Models gain `seller_country`
  and per-language `offers_matched`.

## 0.1.0 (2026-10-29)

First release.

- `Flipzi` (sync) and `AsyncFlipzi` (async) clients on httpx, one method per Data API
  endpoint (spec 1.19.0).
- TypedDict response models generated from the OpenAPI spec; `py.typed`.
- Enums for marketplace, currency, condition, Cardmarket grade, grader, game, finish,
  language, period and movers window/direction, with `Literal` aliases.
- Retries on 429 and 5xx, honouring `Retry-After`, with `max_retries`.
- Generators for sets, set cards, search, sales and updates.
- Bulk helpers that split to the plan's bulk cap and merge the results.
- `FlipziError` with `status`, `code`, `details` and `request_id`.
- Quota and rate-limit headers through `last_response` and `on_response`.
