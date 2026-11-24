#!/usr/bin/env bash
# Pull the Data API spec into spec/openapi.yaml, regenerate both SDKs' types, run both test suites.
#
#   scripts/sync-spec.sh            # from ../api-data (its last COMMIT, never uncommitted work)
#   FLIPZI_API_DATA=/path scripts/sync-spec.sh
#
# It first prints the surface difference (api-data/tests/test-sdk-drift.php). "OK" means
# the change was prose only: commit the refreshed spec, no release needed. Otherwise a
# release is due: the coverage tests fail until every new operation has a method in
# js/src/client.ts and python/src/flipzi/_async_client.py. See RELEASING.md.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API="${FLIPZI_API_DATA:-$ROOT/../api-data}"

echo "== API surface, api-data vs this repo"
surface=same
php "$API/tests/test-sdk-drift.php" "$ROOT/spec/openapi.yaml" || surface=changed

echo "== spec/openapi.yaml <- $(git -C "$API" log -1 --format='%h %s' -- openapi.yaml)"
git -C "$API" show HEAD:openapi.yaml > "$ROOT/spec/openapi.yaml"

echo "== regenerate"
(cd "$ROOT/js" && npm run --silent generate)
"$ROOT/python/.venv/bin/python" "$ROOT/python/scripts/generate.py"

echo "== tests"
(cd "$ROOT/js" && npm test --silent 2>&1 | grep -E '^# (tests|pass|fail)') || true
"$ROOT/python/.venv/bin/pytest" -q "$ROOT/python" | tail -1

if [[ "$surface" == same ]]; then
  echo "Prose-only change: commit spec/ and the regenerated files; no release needed."
else
  echo "Surface changed: add methods/arguments, then scripts/set-version.sh and RELEASING.md."
fi
