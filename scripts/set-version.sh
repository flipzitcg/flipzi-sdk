#!/usr/bin/env bash
# Set the same version on both packages: scripts/set-version.sh 0.2.0
set -euo pipefail
v="${1:?usage: scripts/set-version.sh X.Y.Z}"
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "not a semver: $v" >&2; exit 1; }
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
sed -i -E "0,/\"version\": \"[^\"]+\"/s//\"version\": \"$v\"/" "$ROOT/js/package.json"
sed -i -E "s/^export const VERSION = '[^']+';/export const VERSION = '$v';/" "$ROOT/js/src/http.ts"
sed -i -E "0,/^version = \"[^\"]+\"/s//version = \"$v\"/" "$ROOT/python/pyproject.toml"
printf '__version__ = "%s"\n' "$v" > "$ROOT/python/src/flipzi/_version.py"
(cd "$ROOT/js" && npm install --package-lock-only --silent)
"$ROOT/scripts/check-versions.sh"
echo "Now add a '## $v' section to js/CHANGELOG.md and python/CHANGELOG.md."
