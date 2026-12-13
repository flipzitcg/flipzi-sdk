# flipzi-migrate

Moving off pokemontcg.io, TCGplayer or Cardmarket ids? Check your whole id list against the
[Flipzi Data API](https://flipzi.io/docs/) in one command: what matches, what has a price, and
what keeping it priced would cost.

```sh
npx flipzi-migrate check collection.csv
```

```
Flipzi Migration Report
──────────────────────────────
Cards processed         10,000
Successfully matched     9,920
Unmatched                   80
Price available          9,615
ID compatibility         99.2%

Estimated monthly usage
Daily price refresh    297,600 units

Recommended plan         Ultra
Monthly cost               €99
```

(Illustrative numbers.)

The check costs no API units. You need a key; a free one takes a minute at
[flipzi.io/account/register?product=data](https://flipzi.io/account/register?product=data).
Set it as `FLIPZI_API_KEY` or pass `--key`.

## Input

A CSV (comma, semicolon or tab separated) or a plain list of ids, one per line. Id columns are found by
their header:

| Source | Headers it recognises | Example id |
|---|---|---|
| pokemontcg.io | `pokemontcg_id`, `ptcg_id`, `pokemontcg.io id` | `sv3-125` |
| TCGplayer | `tcgplayer_id`, `productId`, `tcgplayer_product_id`, `tcgplayer_url` | `254761` or `https://www.tcgplayer.com/product/254761/...` |
| Cardmarket | `cardmarket_id`, `idProduct`, `mkm_id` | `273752` |

A column named just `id` works when its values say the source (pokemontcg.io ids do). A column
of plain numbers could be TCGplayer or Cardmarket ids, so name the source with
`--source tcgplayer` or `--source cardmarket`. A row that has several ids is matched on the first
id that resolves, in the order pokemontcg.io, TCGplayer, Cardmarket. A `name` column, if there is one, is
copied into the reports.

```sh
npx flipzi-migrate check export.csv --column "Product ID" --source tcgplayer
cat ids.txt | npx flipzi-migrate check - --source cardmarket
```

## Output

Written to `./flipzi-migration/` (`--out` to change):

| File | What it holds |
|---|---|
| `matched.csv` | One row per matched input row: your id, its Flipzi card id, the card (name, set, number, printing), whether it has a price and from which markets |
| `unmatched.csv` | The rest, each with a reason: `unknown`, `known_unpriced` (we hold the card but have not verified the id), `sealed_product`, `invalid`, `no_id` |
| `migration-report.html` | The report as a page to share |
| `migration-report.json` | The totals and the estimate, for scripts |
| `flipzi-card-ids.json` | The ids to price with `POST /v1/cards/bulk` |
| `examples/integration.js`, `examples/integration.py` | Price every matched card with the [`flipzi`](https://www.npmjs.com/package/flipzi) SDK for [npm](https://www.npmjs.com/package/flipzi) or [PyPI](https://pypi.org/project/flipzi/) |

**Card ids come with a paid plan.** On the free plan the report and `matched.csv` show which
card each id is, but not its Flipzi id. pokemontcg.io ids work as-is on every card route,
so the examples still price those.

## Options

| Option | Default | |
|---|---|---|
| `--key <key>` | `$FLIPZI_API_KEY` | Your API key |
| `--source <source>` | from the headers | `pokemontcg`, `tcgplayer` or `cardmarket`. Also limits the check to that source |
| `--column <name>` | every id column | The one id column to read |
| `--refresh <n>` | `1` | Price refreshes a day, for the estimate |
| `--out <dir>` | `./flipzi-migration` | Output folder |
| `--examples <lang>` | `both` | `js`, `python`, `both` or `none` |
| `--json` | | Print the JSON report to stdout instead of the text |
| `--base-url <url>` | `https://data.flipzi.io` | |

## Limits

Each account may check 100,000 ids a month (UTC). The tool sends each distinct id once, in
batches of 1,000. It waits and retries when it hits your plan's per-minute rate limit, so a large
file on the free plan (5 requests a minute) takes a few minutes.

## How it works

The tool calls two Data API routes, documented in the
[API reference](https://flipzi.io/docs/): `POST /v1/migrate/check` resolves the ids exactly as
`GET /v1/cards/lookup` would, and `GET /v1/migrate/estimate` prices the matched count against
the current plans. No data leaves your machine except the ids.

Node 18 or later. No runtime dependencies. MIT licensed.
