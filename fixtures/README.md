# Fixtures

Real Data API responses, replayed by the mock servers (`js/test/mock-server.ts`, `python/tests/mock_server.py`).

- Most were recorded on 2026-10-28 by `scripts/record-fixtures.mjs`, against the API's
  own handlers and production data, read-only, on the highest plan (so every route answers).
  That run had no quota service, so these recordings carry no `X-Quota-*` or
  `X-RateLimit-*` headers. The mocks add the documented headers (`QUOTA_HEADERS`) to
  2xx responses that lack them.
- `usage`, `err-key-required`, `err-key-invalid`, `err-rate-limited` and `err-plan-locked`
  are captures from the live API (`api-data/docs/examples/`). `sealed-comparison`,
  `sealed-search` and `sealed-product` are the spec's preview examples (in-process harness, basic plan).
- `err-*` files are never matched automatically; tests serve them explicitly.

Re-record with a key on an ultra-or-higher plan (about 40 units):

    cd js && FLIPZI_API_KEY=fz_live_... npm run record

Both SDKs read this directory; there is no second copy.
