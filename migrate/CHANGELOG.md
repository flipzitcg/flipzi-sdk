# Changelog

## 0.1.0 (2026-12-13)

First release. `flipzi-migrate check <file>` reads a CSV or a list of pokemontcg.io, TCGplayer
or Cardmarket ids, checks them against the Flipzi Data API (`POST /v1/migrate/check`, Data API
1.35.0, 0 units) and writes matched.csv, unmatched.csv, an HTML and a JSON report, the id list
and JavaScript and Python integration examples.
