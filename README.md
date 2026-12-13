# Flipzi SDKs

Official clients for the [Flipzi Data API](https://flipzi.io/docs/).

| Folder | Package | Install |
|---|---|---|
| [`js/`](js/) | [`flipzi` on npm](https://www.npmjs.com/package/flipzi), TypeScript/JavaScript, Node 18+ | `npm install flipzi` |
| [`python/`](python/) | [`flipzi` on PyPI](https://pypi.org/project/flipzi/), Python 3.9+ | `pip install flipzi` |
| [`migrate/`](migrate/) | [`flipzi-migrate` on npm](https://www.npmjs.com/package/flipzi-migrate), a CLI that checks a pokemontcg.io, TCGplayer or Cardmarket id list | `npx flipzi-migrate check ids.csv` |

```js
import { Flipzi } from 'flipzi';
const flipzi = new Flipzi({ apiKey: 'fz_live_...' });
console.log((await flipzi.price('0908653a-ce24-4d7e-811e-78c2935bd822')).data.prices[0].price_formatted);
```

```python
from flipzi import Flipzi
flipzi = Flipzi(api_key="fz_live_...")
print(flipzi.price("0908653a-ce24-4d7e-811e-78c2935bd822")["data"]["prices"][0]["price_formatted"])
```

## Layout

```
spec/openapi.yaml   the Data API spec both SDKs generate their types from (copied from api-data)
fixtures/           real API responses both mock servers replay
js/                 the npm package (zero runtime dependencies, ESM + CJS)
python/             the PyPI package (httpx, sync + async)
migrate/            the flipzi-migrate CLI (npm, its own version; needs Data API 1.35.0)
scripts/            sync-spec.sh, set-version.sh, check-versions.sh, release-check.sh
```

## Development

```sh
(cd js && npm install && npm test)
(cd python && python3 -m venv .venv && .venv/bin/pip install -e ".[dev]" && .venv/bin/pytest)
```

## Versioning and support

- A minor release (`0.7.0` → `0.8.0`) adds new endpoints, parameters, enum values or
  response fields. A patch release fixes an SDK bug. A breaking API change gets a major.
- Older versions keep working when the API adds things: new fields pass through untouched,
  `Game` and `Grade` accept any string, and `request()` reaches any route.
- Only the latest minor version gets fixes.
- Node and Python versions are dropped after they reach end of life, announced in both
  changelogs.

MIT licensed.
