#!/usr/bin/env bash
# Everything that must be true before publishing. Publishes nothing.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
[[ -z "$(git status --porcelain)" ]] || { echo "commit your changes first" >&2; exit 1; }
scripts/check-versions.sh
v=$(node -p "require('./js/package.json').version")
grep -q "^## $v" js/CHANGELOG.md && grep -q "^## $v" python/CHANGELOG.md \
  || { echo "add a '## $v' section to both CHANGELOGs" >&2; exit 1; }
php ../api-data/tests/test-sdk-drift.php "$ROOT/spec/openapi.yaml"
(cd js && npm run --silent check:generated && npm test --silent 2>&1 | grep -E '^# (pass|fail)' && npm pack --dry-run 2>&1 | grep -E 'total files|package size')
(cd python && .venv/bin/python scripts/generate.py --check && .venv/bin/python scripts/unasync.py --check \
  && .venv/bin/pytest -q | tail -1 && .venv/bin/mypy | tail -1 \
  && rm -rf dist && .venv/bin/python -m build -q >/dev/null && .venv/bin/twine check dist/*)
echo "Ready to publish $v: see RELEASING.md."
