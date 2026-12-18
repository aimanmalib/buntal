#!/usr/bin/env bash
# H5 + H6 (PRD 3): one file-mode session through the real SDK (one credit run) under strace, with a fresh, empty HOME
# and TMPDIR, so every network connection and every file the SDK leaves behind shows up.
# Usage: bash scripts/measure-net.sh --video clip.mp4 --key-file path/.env --out-dir DIR [--fps 30]
# Writes DIR/tape.jsonl (the session) and DIR/h5h6.json (hosts, DNS names, new files). The raw strace log is deleted
# after it is read: only addresses, ports and DNS question names are kept. The API key is never printed.
# Run a copy of this file (bash reads scripts as it goes; editing it mid-run breaks the run): BUNTAL_REPO points at the repo.
set -euo pipefail

video='' key_file='' out_dir='' fps=30
while [ $# -gt 0 ]; do
  case "$1" in
    --video) video="$2"; shift 2 ;;
    --key-file) key_file="$2"; shift 2 ;;
    --out-dir) out_dir="$2"; shift 2 ;;
    --fps) fps="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
if [ -z "$video" ] || [ -z "$key_file" ] || [ -z "$out_dir" ]; then
  echo 'usage: bash scripts/measure-net.sh --video <clip> --key-file <.env> --out-dir <dir> [--fps 30]' >&2
  exit 2
fi
command -v strace >/dev/null || { echo 'strace not found' >&2; exit 2; }

repo="${BUNTAL_REPO:-$(cd "$(dirname "$0")/.." && pwd)}"
mkdir -p -m 700 "$out_dir"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -m 700 "$work/home" "$work/tmp"

touch "$work/marker"
sleep 1
started=$(date -u +%Y-%m-%dT%H:%M:%SZ)
rc=0
# XDG folders are unset (not emptied) so their defaults fall inside the fresh HOME, as on a new account.
env -u XDG_CACHE_HOME -u XDG_CONFIG_HOME -u XDG_DATA_HOME HOME="$work/home" TMPDIR="$work/tmp" \
  strace -f -xx -s 512 -e trace=connect,sendto,sendmmsg,sendmsg -o "$work/strace.log" \
  node "$repo/scripts/file-session.mjs" --video "$video" --out "$out_dir/tape.jsonl" --fps "$fps" \
  --key-file "$key_file" --note 'H5 H6 session' > "$out_dir/session.json" || rc=$?

list() { (cd "$1" && find . -mindepth 1 -printf '%y %s %P\n' | sort) || true; }
list "$work/home" > "$work/new-home.txt"
list "$work/tmp" > "$work/new-tmp.txt"
# Files outside the fresh folders that changed during the run: the SDK package itself, and /tmp in case TMPDIR is
# ignored (other programs on a shared machine can show up there too; the summary keeps them apart).
(find "$repo/node_modules/@smartspectra" -newer "$work/marker" -type f -printf '%P\n' 2>/dev/null || true) | sort > "$work/new-sdk.txt"
(find /tmp -mindepth 1 -maxdepth 2 -user "$(id -u)" -newer "$work/marker" ! -path "$work*" -printf '%y %P\n' 2>/dev/null || true) | sort > "$work/new-systmp.txt"

cp "$work"/new-*.txt "$out_dir/"
node "$repo/scripts/net-summary.mjs" --strace "$work/strace.log" --work "$work" --started "$started" --rc "$rc" \
  --session "$out_dir/session.json" > "$out_dir/h5h6.json"
cat "$out_dir/h5h6.json"
exit "$rc"
