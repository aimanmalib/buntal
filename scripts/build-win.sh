#!/usr/bin/env bash
# Builds the Windows x64 zip on Linux (no wine) and checks that the SDK's Windows runtime is inside.
#   bash scripts/build-win.sh [OUT_DIR]      build, check, copy zip + .sha256 to OUT_DIR (default: release/)
#   bash scripts/build-win.sh --check ZIP    check an existing zip only
# Heavy: run it off the shared host (the project uses a build pool); see docs/02-DECISIONS.md D13.
set -euo pipefail

# Files the zip must hold for live mode to work on Windows (SDK shim + runtime + koffi's Windows binding).
REQUIRED=(
  'resources/app/node_modules/@smartspectra/node-sdk-win32-x64/smartspectra_capi.dll'
  'resources/app/node_modules/@smartspectra/node-sdk-win32-x64/smartspectra.dll'
  'resources/app/node_modules/@smartspectra/node-sdk-win32-x64/opencv_world4100.dll'
  'resources/app/node_modules/@smartspectra/node-sdk-win32-x64/graph/metrics_cpu_continuous_rest.binarypb'
  'resources/app/node_modules/koffi/build/koffi/win32_x64/koffi.node'
  'resources/app/node_modules/@smartspectra/node-sdk/js/main/index.js'
  'resources/app/dist/main/main.js'
  'resources/app/dist/renderer/index.html'
  'Buntal.exe'
)
# Files that must not ship: other platforms' runtimes, maps, secrets.
FORBIDDEN_RE='node-sdk-(linux|darwin)-|\.map$|(^|/)\.env|api-key'

check_zip() {
  local zip="$1" listing missing=0
  listing="$(unzip -Z1 "$zip")"
  for f in "${REQUIRED[@]}"; do
    if ! grep -qxF -- "$f" <<<"$listing"; then echo "MISSING: $f" >&2; missing=1; fi
  done
  if grep -E -- "$FORBIDDEN_RE" <<<"$listing" | head -5 | grep -q .; then
    echo "FORBIDDEN entries:" >&2; grep -E -- "$FORBIDDEN_RE" <<<"$listing" | head -5 >&2; missing=1
  fi
  [ "$missing" -eq 0 ] && echo "check ok: $(wc -l <<<"$listing") entries, SDK win32-x64 runtime present"
  return "$missing"
}

if [ "${1:-}" = "--check" ]; then
  check_zip "$2"
  exit $?
fi

out="${1:-release}"
mkdir -p "$out"
export ELECTRON_SKIP_BINARY_DOWNLOAD=1
npm ci --no-audit --no-fund
node esbuild.config.mjs
npx electron-builder --win zip --x64 --publish never
zip="$(ls release/buntal-win-x64-*.zip | head -1)"
check_zip "$zip"
# Copy unless the output folder is release/ itself.
[ "$(realpath "$out")" = "$(realpath release)" ] || cp "$zip" "$out/"
(cd "$out" && sha256sum "$(basename "$zip")" > "$(basename "$zip").sha256" && cat "$(basename "$zip").sha256")
