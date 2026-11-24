# Flipzi SDKs

Official clients for the [Flipzi Data API](https://flipzi.io/docs/).

| Folder | Package | Install |
|---|---|---|
| [`js/`](js/) | [`flipzi` on npm](https://www.npmjs.com/package/flipzi), TypeScript/JavaScript, Node 18+ | `npm install flipzi` |
| [`python/`](python/) | [`flipzi` on PyPI](https://pypi.org/project/flipzi/), Python 3.9+ | `pip install flipzi` |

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
scripts/            sync-spec.sh, set-version.sh, check-versions.sh, release-check.sh
```

## Development

```sh
(cd js && npm install && npm test)
(cd python && python3 -m venv .venv && .venv/bin/pip install -e ".[dev]" && .venv/bin/pytest)
```

Releasing, versioning and the support policy are in [RELEASING.md](RELEASING.md).

MIT licensed.
