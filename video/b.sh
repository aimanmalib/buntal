#!/usr/bin/env bash
# Variant-B demo film in one command, from my own clip to a checked mp4 (video/b/: papan.json, take.json, index.tmpl).
#   bash video/b.sh <clip> <tape.jsonl> <work-folder> [label]
# Steps: clip + tape on the clip's clock (pita.mjs) -> app take in tape mode under Xvfb (record.mjs + b/take.json)
# -> stage (bina.mjs) -> narration (pakej video suara, kept between runs) -> index.html (pakej video bina)
# -> render off this machine (render.sh) -> loudness and checks (pakej video akhir) -> captions (srt.mjs)
# -> <work>/film.mp4 + film.srt.
# The SDK tape itself comes first, once per clip: node scripts/file-session.mjs --video <clip> --out <tape.jsonl>.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$(dirname "$here")"
clip="$1"; tape="$2"; work="$(mkdir -p "$3" && cd "$3" && pwd)"; label="${4:-}"
pakej() { python3 -P -E "$HOME/hackathon/pakej" "$@"; }
stamp() { echo "[$(date -u +%H:%M:%S)] $*"; }
stamp pita;   node "$here/b/pita.mjs" --tape "$tape" --clip "$clip" --out "$work/pita"
stamp take;   BUNTAL_TAPE="$work/pita/pita.jsonl" ~/ops/autopilot/bin/ujian-pelayar.sh xvfb-run -a -s "-screen 0 1280x800x24" node "$here/record.mjs" "$work/take" "$here/b/take.json" \
                > "$work/take.log" 2>&1 || { tail -20 "$work/take.log"; exit 1; }
stamp stage;  node "$here/b/bina.mjs" --take "$work/take" --pita "$work/pita" --stage "$work/stage" ${label:+--label "$label"}
# Narration is kept between runs: after changing video/b/skrip.json, delete <work>/stage/video/work/suara first.
ids=$(node -e "console.log(require('$here/b/skrip.json').baris.map((b) => b.id).join(' '))")
have=1; for i in $ids; do [ -f "$work/stage/video/work/suara/$i.mp3" ] || have=0; done
if [ "$have" = 1 ]; then stamp "suara (kept)"; else stamp suara; pakej video suara "$work/stage" | tail -3; fi
stamp bina;   pakej video bina "$work/stage" --semak-sahaja | tail -3
stamp render; cp "$here/render.sh" "$work/stage/video/render.sh"; bash "$work/stage/video/render.sh" | tail -3
stamp akhir;  pakej video akhir "$work/stage" --masuk "$work/stage/video/out/mentah.mp4" | tail -5
stamp srt;    cp "$here/srt.mjs" "$work/stage/video/srt.mjs"; node "$work/stage/video/srt.mjs" "$work/film.srt"
cp "$work/stage/video/demo.mp4" "$work/film.mp4"
stamp "siap: $work/film.mp4 $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$work/film.mp4") s"
