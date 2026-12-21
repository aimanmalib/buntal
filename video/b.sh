#!/usr/bin/env bash
# Variant-B demo film in one command, from my own clip to a checked mp4 (video/b/: papan.json, take.json, index.tmpl).
#   bash video/b.sh <clip> <tape.jsonl> <work-folder> [label]
# Steps: clip + tape on the clip's clock (pita.mjs) -> app take in tape mode under Xvfb (record.mjs + b/take.json)
# -> stage (bina.mjs) -> narration (pakej video suara, kept between runs) -> index.html (pakej video bina)
# -> render off this machine (render.sh) -> loudness and checks (pakej video akhir) -> captions (srt.mjs).
# The SDK tape itself comes first, once per clip: node scripts/file-session.mjs --video <clip> --out <tape.jsonl>.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$(dirname "$here")"
clip="$1"; tape="$2"; work="$(mkdir -p "$3" && cd "$3" && pwd)"; label="${4:-}"
pakej() { python3 -P -E "$HOME/hackathon/pakej" "$@"; }
stamp() { echo "[$(date -u +%H:%M:%S)] $*"; }
stamp pita;   node "$here/b/pita.mjs" --tape "$tape" --clip "$clip" --out "$work/pita"
stamp take;   ~/ops/autopilot/bin/ujian-pelayar.sh xvfb-run -a -s "-screen 0 1280x800x24" node "$here/record.mjs" "$work/take" "$here/b/take.json" \
                > "$work/take.log" 2>&1 || { tail -20 "$work/take.log"; exit 1; }
stamp stage;  node "$here/b/bina.mjs" --take "$work/take" --pita "$work/pita" --stage "$work/stage" ${label:+--label "$label"}
stamp suara;  pakej video suara "$work/stage" | tail -3
stamp bina;   pakej video bina "$work/stage" --semak-sahaja | tail -3
stamp render; cp "$here/render.sh" "$work/stage/video/render.sh"; bash "$work/stage/video/render.sh" | tail -3
stamp akhir;  pakej video akhir "$work/stage" --masuk "$work/stage/video/out/mentah.mp4" | tail -5
stamp siap
