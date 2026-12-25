#!/usr/bin/env bash
# Full test gate (local and Depot CI): file size limit -> banned words + typecheck + unit tests -> build -> e2e when present.
# E2E_PROJECTS picks Playwright projects (default: all). CI sets "electron" here and runs the web ones in a job of their own.
set -euo pipefail
cd "$(dirname "$0")/.."

MAX_LINES="${MAX_LINES:-800}"
echo "== file size (<= ${MAX_LINES} lines)"
over=0
while IFS= read -r f; do
  [ -f "$f" ] || continue
  n=$(wc -l < "$f")
  if [ "$n" -gt "$MAX_LINES" ]; then echo "too long: $f ($n lines)"; over=1; fi
done < <(git ls-files -- src scripts tests e2e config lang 2>/dev/null || true)
[ "$over" -eq 0 ] || { echo "split the files above"; exit 1; }

echo "== npm test"
npm test --silent

echo "== build"
npm run build --silent

if [ -d e2e ] && ls e2e/*.spec.ts >/dev/null 2>&1; then
  echo "== e2e (Playwright _electron)"
  projects=()
  for p in ${E2E_PROJECTS:-}; do projects+=("--project=$p"); done
  if command -v xvfb-run >/dev/null 2>&1 && [ -z "${DISPLAY:-}" ]; then
    xvfb-run -a npx playwright test ${projects[@]+"${projects[@]}"}
  else
    npx playwright test ${projects[@]+"${projects[@]}"}
  fi
else
  echo "== e2e: none yet"
fi
echo "gate: ok"
