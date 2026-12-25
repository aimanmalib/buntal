#!/usr/bin/env bash
# Variant-B demo film in one command, from my own clip to a checked mp4 (video/b/: papan.json, take.json, index.tmpl).
#   bash video/b.sh <clip> <tape.jsonl> <work-folder> [clip.json]
#   STILLS=1,20,60 bash video/b.sh ...     stops after pictures at those film seconds (<work>/stage/video/out/stills)
# clip.json lives outside this repo and holds what belongs to this clip: seconds, crop, shots, label, H1 numbers
# (video/b/papan.mjs merges it over papan.json; klip.potong must be in it).
# A take the machine was too busy for is recorded once more by itself.
# Steps: settings (papan.mjs) -> clip + tape on the clip's clock (pita.mjs) -> a fresh build and the app take in tape mode under Xvfb
# (record.mjs + b/take.json) -> stage (bina.mjs) -> narration (pakej video suara, unchanged lines come from its cache;
# suara.mjs keeps lines apart) -> index.html (pakej video bina) -> render off this machine (render.sh) -> loudness and
# checks (pakej video akhir) -> captions (srt.mjs) -> GIF (gif.mjs) -> <work>/film.mp4 + film.srt + hook.gif.
# The cut clip and the take are kept while what they depend on is the same, so a second run repeats only what changed.
# The SDK tape itself comes first, once per clip: node scripts/file-session.mjs --video <clip> --out <tape.jsonl>.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$(dirname "$here")"
clip="$1"; tape="$2"; work="$(mkdir -p "$3" && cd "$3" && pwd)"; own="${4:-}"
pakej() { python3 -P -E "$HOME/hackathon/pakej" "$@"; }
stamp() { echo "[$(date -u +%H:%M:%S)] $*"; }
node "$here/b/papan.mjs" "$work" ${own:+"$own"}
# What each step depends on; the same key means its files can be kept.
hash() { sha256sum | cut -d' ' -f1; }
kept() { [ "$(cat "$work/$1.key" 2>/dev/null)" = "$2" ]; }
pkey="$({ cat "$tape" "$here/b/pita.mjs" "$here/b/retime.mjs"; stat -c '%n %s %Y' "$clip"; node -p "const p=require('$work/papan.json');JSON.stringify([p.klip,p.pita])"; } | hash)"
if kept pita "$pkey"; then stamp "pita (kept)"; else
  stamp pita;   node "$here/b/pita.mjs" --tape "$tape" --clip "$clip" --out "$work/pita" --papan "$work/papan.json"
  echo "$pkey" > "$work/pita.key"
fi
tkey="$({ echo "$pkey"; cat "$here/record.mjs" "$work/take.json"; git -C "$root" rev-parse HEAD:src HEAD:config; } | hash)"
record() {
  # dist/ is what gets recorded, so it is built from this checkout first: an old build must never be in the film.
  stamp build; (cd "$root" && npm run --silent build)
  stamp take
  BUNTAL_TAPE="$work/pita/pita.jsonl" ~/ops/autopilot/bin/ujian-pelayar.sh xvfb-run -a -s "-screen 0 1280x800x24" \
    node "$here/record.mjs" "$work/take" "$work/take.json" > "$work/take.log" 2>&1 || { tail -5 "$work/take.log"; return 1; }
}
stage() { stamp stage; node "$here/b/bina.mjs" --take "$work/take" --pita "$work/pita" --stage "$work/stage" --papan "$work/papan.json"; }
if kept take "$tkey"; then stamp "take (kept)"; stage; else
  # A busy machine can spoil a take (record.mjs and bina.mjs check it); it gets one more try.
  if ! { record && stage; }; then stamp "take again"; record; stage; fi
  echo "$tkey" > "$work/take.key"
fi
stamp suara;  pakej video suara "$work/stage" | tail -3; node "$here/b/suara.mjs" "$work/stage"
stamp bina;   pakej video bina "$work/stage" --semak-sahaja | tail -3
stamp render; cp "$here/render.sh" "$work/stage/video/render.sh"; bash "$work/stage/video/render.sh" | tail -3
if [ -n "${STILLS:-}" ]; then stamp "stills: $work/stage/video/out/stills"; exit 0; fi
stamp akhir;  pakej video akhir "$work/stage" --masuk "$work/stage/video/out/mentah.mp4" | tail -5
stamp srt;    cp "$here/srt.mjs" "$work/stage/video/srt.mjs"; node "$work/stage/video/srt.mjs" "$work/film.srt"
cp "$work/stage/video/demo.mp4" "$work/film.mp4"
node "$here/b/gif.mjs" "$work"
stamp "siap: $work/film.mp4 $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$work/film.mp4") s"
