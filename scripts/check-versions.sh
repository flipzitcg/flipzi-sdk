#!/usr/bin/env bash
# Both packages carry one version, in every place it is written.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
a=$(node -p "require('$ROOT/js/package.json').version")
b=$(sed -nE "s/^export const VERSION = '([^']+)';/\1/p" "$ROOT/js/src/http.ts")
c=$(sed -nE '0,/^version = "([^"]+)"/s//\1/p' "$ROOT/python/pyproject.toml")
d=$(sed -nE 's/^__version__ = "([^"]+)"/\1/p' "$ROOT/python/src/flipzi/_version.py")
if [[ "$a" == "$b" && "$b" == "$c" && "$c" == "$d" ]]; then
  echo "version $a everywhere"
else
  echo "version mismatch: package.json $a, http.ts $b, pyproject $c, _version.py $d" >&2
  exit 1
fi
