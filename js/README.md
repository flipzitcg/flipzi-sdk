# flipzi

The official TypeScript/JavaScript client for the [Flipzi Data API](https://flipzi.io/docs/):
trading card prices, eBay sold prices across 8 marketplaces, Cardmarket offers by condition,
price history, PSA population and market movers. It covers Pokémon (English, Japanese and
Chinese), Magic, Yu-Gi-Oh!, One Piece, Lorcana, Riftbound, Dragon Ball, Digimon, Gundam,
Star Wars: Unlimited, Flesh and Blood and more.

- Zero runtime dependencies: uses the global `fetch` (Node 18+, browsers, Deno, Bun).
- Typed end to end. The types are generated from the API's OpenAPI spec.
- Retries on 429 and 5xx with backoff, and honours `Retry-After`.
- Async iterators for paged endpoints, and bulk helpers that split requests to your plan's cap.
- Ships ESM and CommonJS builds.

```sh
npm install flipzi
```

## First price in three lines

```js
import { Flipzi } from 'flipzi';
const flipzi = new Flipzi({ apiKey: 'fz_live_...' });
console.log((await flipzi.price('0908653a-ce24-4d7e-811e-78c2935bd822')).data.prices[0].price_formatted);
```

Get a free key (no card needed) at [flipzi.io/account/register?product=data](https://flipzi.io/account/register?product=data).
If you leave out `apiKey`, the client reads `FLIPZI_API_KEY` from the environment.

Don't have a card id? Search for one:

```js
const { data } = await flipzi.search({ q: 'charizard ex', game: 'pokemon' });
const card = data[0]; // card.id, card.name, card.set.name, card.number
```

## Methods

Every endpoint has one method. Each returns the API's JSON body, fully typed.

| Method | Endpoint |
|---|---|
| `health()` | `GET /v1/meta/health` (no key needed) |
| `usage()` | `GET /v1/meta/usage` (free; still answers when you are over quota) |
| `games()` | `GET /v1/catalog/games` |
| `sets({ game })` / `iterSets(...)` | `GET /v1/catalog/sets` |
| `setCards(setId, params)` / `iterSetCards(...)` | `GET /v1/catalog/sets/{set_id}/cards` |
| `setAnalytics(setId, params)` | `GET /v1/catalog/sets/{set_id}/analytics` |
| `search({ q, game, ... })` / `iterSearch(...)` | `GET /v1/cards/search` |
| `card(cardId)` | `GET /v1/cards/{card_id}` |
| `lookup(pokemontcgId)` | `GET /v1/cards/lookup` |
| `lookupTcgplayer(tcgplayerId)` | `GET /v1/cards/lookup` |
| `lookupCardmarket(cardmarketId)` | `GET /v1/cards/lookup` |
| `price(cardId, { grade, currency })` | `GET /v1/cards/{card_id}/price` |
| `history(cardId, { period })` | `GET /v1/cards/{card_id}/history` |
| `sold(cardId, params)` | `GET /v1/cards/{card_id}/sold` |
| `marketplaces(cardId, params)` | `GET /v1/cards/{card_id}/marketplaces` |
| `sales(cardId, params)` / `iterSales(...)` | `GET /v1/cards/{card_id}/sales` (`best_offer: 'exclude'` for confirmed prices only) |
| `printings(cardId)` | `GET /v1/cards/{card_id}/printings` |
| `analytics(cardId, params)` | `GET /v1/cards/{card_id}/analytics` |
| `cardmarket(cardId, { language, seller_country })` | `GET /v1/cards/{card_id}/cardmarket` |
| `cardmarketHistory(cardId, { days })` | `GET /v1/cards/{card_id}/cardmarket/history` |
| `population(cardId)` | `GET /v1/cards/{card_id}/population` |
| `auctionSales(cardId, params)` / `iterAuctionSales(...)` | `GET /v1/cards/{card_id}/auction-sales` (Mega) |
| `updates({ since })` / `iterUpdates(...)` | `GET /v1/cards/updates` |
| `crosswalk(source, { game })` / `iterCrosswalk(...)` | `GET /v1/crosswalk/{source}` (Ultra+) |
| `movers({ game, window })` | `GET /v1/market/movers` |
| `searchSealed(params)` / `iterSealed(...)` | `GET /v1/sealed` |
| `sealedProduct(sealedId, { currency })` | `GET /v1/sealed/{sealed_id}` |
| `sealedComparisons(params)` | `GET /v1/sealed/comparisons` |
| `sealedComparison(slug)` | `GET /v1/sealed/comparisons/{slug}` |
| `sealedCardmarket(sealedId, { seller_country })` | `GET /v1/sealed/{sealed_id}/cardmarket` |
| `bulkPrices(ids, params)` | `POST /v1/cards/bulk` |
| `bulkAnalytics(ids, params)` | `POST /v1/cards/bulk/analytics` |
| `bulkCardmarket(ids, params)` | `POST /v1/cards/bulk/cardmarket` |
| `supply(cardId, { language })` | `GET /v1/cards/{card_id}/supply` (Ultra+) |
| `value(cardId, { grade, condition })` | `GET /v1/cards/{card_id}/value` (Pro+) |
| `liquidity(cardId, { grade })` | `GET /v1/cards/{card_id}/liquidity` (Pro+) |
| `regions(cardId, params)` | `GET /v1/cards/{card_id}/regions` (Ultra+) |
| `gradingValue(cardId, params)` | `GET /v1/cards/{card_id}/grading-value` (Ultra+) |
| `gaps({ game, ... })` / `iterGaps(...)` | `GET /v1/market/gaps` (Ultra+) |
| `indices({ game, kind })` | `GET /v1/indices` |
| `index(slug)` | `GET /v1/indices/{slug}` |
| `indexHistory(slug, { period })` | `GET /v1/indices/{slug}/history` |
| `bulkValue(ids, params)` | `POST /v1/cards/bulk/value` (Pro+) |
| `bulkGradingValue(ids, params)` | `POST /v1/cards/bulk/grading-value` (Ultra+, 100 ids a request) |
| `parseTitles(titles, { game })` | `POST /v1/parse-title` (Pro+, sent 50 titles a request) |
| `valueCollection(rows)` / `valueCollection({ csv, source })` | `POST /v1/collections/value` (Pro+) |
| `collectionSources()` | `GET /v1/collections/sources` |
| `webhooks()`, `createWebhook(input)`, `updateWebhook(id, changes)`, `deleteWebhook(id)`, `testWebhook(id)`, `rotateWebhookSecret(id)`, `webhookDeliveries(id)` | `/v1/webhooks` (direct plans, Pro+) |
| `exports({ game })` / `exportDownload(game, date)` | `GET /v1/exports` (Pro+) |
| `request(method, path, query, body)` | anything else |

Parameter names are the API's own (`page_size`, `grade`, `marketplace`), so the
[API reference](https://flipzi.io/docs/) applies word for word. Which plan each
endpoint needs, and what it costs in units, is listed there.

## Sealed products

More than 7,600 booster boxes, Elite Trainer Boxes, tins and other sealed products (Pro and
above), each with its daily Cardmarket and TCGplayer price.

```js
import { SealedType } from 'flipzi';

const { data } = await flipzi.searchSealed({ game: 'pokemon', q: 'destined rivals', type: SealedType.ELITE_TRAINER_BOX });
for (const p of data) console.log(p.name, p.prices?.map((x) => `${x.market} ${x.price_formatted}`));

// Every ETB with a current price.
for await (const etb of flipzi.iterSealed({ type: 'elite_trainer_box', priced: true })) console.log(etb.name);

// Ultra and above: Cardmarket offers by language and edition.
if (data[0]?.cardmarket_offers) await flipzi.sealedCardmarket(data[0].id);
```

## Enums

```js
import { Marketplace, Condition, Currency, Game, Finish, Period, grade } from 'flipzi';

await flipzi.sold(cardId, { marketplace: Marketplace.EBAY_DE, condition: Condition.NEAR_MINT });
await flipzi.price(cardId, { grade: grade('PSA', 10), currency: Currency.USD }); // grade 'PSA_10'
```

Each enum is a frozen object plus a string-literal type of the same name, so plain strings
(`'ebay_de'`) type-check too. `Grade` and `Game` also accept any other string, because the
API adds graders and games over time.

## Pagination

```js
for await (const set of flipzi.iterSets({ game: 'pokemon' })) {
  console.log(set.set_id, set.name);
}

// Every price that changed in the last hour, following the cursor.
for await (const change of flipzi.iterUpdates({ since: new Date(Date.now() - 3600e3).toISOString() })) {
  console.log(change.card_id, change.grade, change.price_cents);
}
```

Pass `{ maxItems: n }` as the second argument to stop early. Every page is one request
and is billed as one.

## Bulk

```js
const res = await flipzi.bulkPrices(ids, { grade: 'RAW', currency: 'eur' }); // any number of ids
res.data;      // one row per card found
res.not_found; // ids with no card
```

Ids are de-duplicated, then sent in chunks of your plan's bulk cap (basic 25, pro 100,
ultra 500 ids a request). The first call learns the cap from the API: an over-cap request
is refused before it is billed, and the refusal names the cap. To skip that probe, pass
`{ chunkSize: 100 }` as the third argument. The chunk responses are merged into one.

## Errors

Every failure throws one class, `FlipziError`:

```js
import { FlipziError } from 'flipzi';

try {
  await flipzi.sold(cardId);
} catch (e) {
  if (e instanceof FlipziError) {
    e.status;    // 403
    e.code;      // 'PLAN_FEATURE_LOCKED'
    e.message;   // "Your plan does not include 'sold_comps'. ..."
    e.details;   // { required_feature, your_plan, next_plan, upgrade_url, next_step }
    e.requestId; // quote it to support@flipzi.io
    e.nextStep;  // details.next_step
  }
}
```

It is built from the API's error body, `{"error": {code, message, details, request_id}}`.
When no response arrives at all, `status` is `0` and `code` is `NETWORK_ERROR`, `TIMEOUT`
or `ABORTED`.

## Retries

The client retries 429, 500, 502, 503 and 504 responses, and network errors, twice by
default. It waits `Retry-After` when the API sends one, and otherwise backs off
exponentially with jitter (0.5 s, 1 s, 2 s and so on, capped at 8 s).

- `QUOTA_EXCEEDED` is never retried: the monthly quota does not come back until the 1st.
- A `Retry-After` longer than `maxRetryAfter` (60 s) throws instead of sleeping.
- Refused requests are not billed.

```js
new Flipzi({ maxRetries: 5, maxRetryAfter: 120, timeoutMs: 10_000 });
await flipzi.price(cardId, {}, { maxRetries: 0, signal: AbortSignal.timeout(2000) }); // per call
```

## Quota and rate limits

Metered responses carry your remaining units and requests in headers. The client parses them:

```js
await flipzi.price(cardId);
flipzi.lastResponse;
// { status: 200, requestId, quotaLimit, quotaRemaining, quotaPeriod: '2026-10', quotaScope: 'account',
//   rateLimitLimit, rateLimitRemaining, rateLimitReset, etag }
```

`quotaRemaining` is the count when the request arrived, before its own cost. With
concurrent calls, use the hook instead, which sees every response:

```js
new Flipzi({ onResponse: (meta) => metrics.gauge('flipzi.units_left', meta.quotaRemaining) });
```

`await flipzi.usage()` gives the same numbers, per key, at no cost.

## Options

| Option | Default | |
|---|---|---|
| `apiKey` | `process.env.FLIPZI_API_KEY` | Sent as `X-API-Key`. |
| `baseUrl` | `https://data.flipzi.io` | API origin. |
| `maxRetries` | `2` | Retries after 429, 5xx or a network error. |
| `maxRetryAfter` | `60` | Longest `Retry-After` (seconds) to sleep through. |
| `timeoutMs` | `30000` | Per attempt. |
| `onResponse` | | Called with the parsed headers of every response. |
| `fetch` | global `fetch` | Any compatible implementation. |
| `tagClient` | `true` | Sends `X-Flipzi-Client: sdk-js/<version>` (SDK name and version only). |

## Examples

- [`examples/price-my-collection.mjs`](examples/price-my-collection.mjs): values a list of
  cards with quantities and grades, using bulk requests.
- [`examples/ebay-de-vs-uk.mjs`](examples/ebay-de-vs-uk.mjs): eBay Germany and UK sold
  prices for one card, side by side, per grade and language.

```sh
FLIPZI_API_KEY=fz_live_... node examples/ebay-de-vs-uk.mjs
```

## Development

```sh
npm install
npm run generate   # regenerate src/generated/openapi.ts from ../spec/openapi.yaml
npm test           # builds ESM + CJS, then runs the tests against a local mock server
FLIPZI_API_KEY=fz_live_... npm run test:live   # also hits the real API (~5 units)
```

The mock server replays real responses recorded into the repo's `fixtures/`
(`npm run record` re-records them; see `fixtures/README.md`).

## Licence

MIT. See [LICENSE](LICENSE).
