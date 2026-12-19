#!/usr/bin/env bash
# Renders the film (video/index.html, made by `pakej video bina --semak-sahaja`) off this machine with `berat`, then
# leaves the raw film at video/out/mentah.mp4 for `pakej video akhir --masuk video/out/mentah.mp4`.
#   bash video/render.sh                 the whole film
#   STILLS=0,4,20 bash video/render.sh   single pictures in video/out/stills/ to look at first
# Needs video/assets/ (take.mp4 and settings-delete.png from video/record.mjs, logo.svg from brand/) and video/work/suara/.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
hf="npx --yes hyperframes@${HF_VERSION:-0.9.52}"
box="$(mktemp -d)"
trap 'rm -rf "$box"' EXIT
mkdir -p "$box/in/work/suara" "$here/out"
cp "$here/index.html" "$here/hyperframes.json" "$box/in/"
cp -r "$here/assets" "$box/in/"
cp "$here"/work/suara/*.mp3 "$box/in/work/suara/"
if [ -n "${STILLS:-}" ]; then
  job="$hf snapshot --at $STILLS > \$KELUAR/log 2>&1; tail -5 \$KELUAR/log; cp .hyperframes/artifacts/snapshots/*/* \$KELUAR/"
else
  job="$hf render --output \$KELUAR/mentah.mp4 --crf 18 > \$KELUAR/log 2>&1; tail -5 \$KELUAR/log"
fi
# The image has Chromium but no ffmpeg: a static ffmpeg and ffprobe from npm go first on PATH.
prep='npm install --silent --prefix /tmp/ff ffmpeg-static@5.2.0 ffprobe-static@3.1.0 >/dev/null 2>&1; mkdir -p /tmp/ffbin; ln -sf /tmp/ff/node_modules/ffmpeg-static/ffmpeg /tmp/ffbin/ffmpeg; ln -sf /tmp/ff/node_modules/ffprobe-static/bin/linux/x64/ffprobe /tmp/ffbin/ffprobe; export PATH=/tmp/ffbin:$PATH; ffmpeg -version | head -1'
berat --resepi playwright162 --rangkaian --dari "$box/in" --ke "$box/out" -- "export HYPERFRAMES_NO_TELEMETRY=1; $prep; $job"
if [ -n "${STILLS:-}" ]; then
  mkdir -p "$here/out/stills" && cp "$box"/out/*.png "$box"/out/*.jpg "$here/out/stills/" 2>/dev/null || true
else
  cp "$box/out/mentah.mp4" "$here/out/mentah.mp4"
fi
ls -l "$here/out"
