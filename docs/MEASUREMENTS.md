# Buntal: measurements

Every number in the README, the post and the video comes from this file. Each row says how it was measured.
Rows marked "pending" have not been measured yet.

## H1 · Belly and chest breaths separate (gate G1)

Status: **pending owner clip.** H1 needs the guided 4 min 30 s clip (normal, chest, belly, belly at 6 breaths per minute).

Method: `node scripts/g1-analyse.mjs --video <clip> --out <tape> --offset <s>` runs the clip once through the SDK at 1x
(file mode), then replays the tape through the same breath engine the game uses. Breaths that overlap talking are left out.
The first 3 breaths of the chest segment and of the belly segment calibrate the threshold; every later breath in those
segments is a test breath. Pass = test accuracy at least 0.80 and belly share difference at least 0.10.
Segment windows, the 5 s settle time at each switch and the thresholds live in `config/game.json` under `g1`.

| Input | Verdict | Breaths (clean) | Accuracy | Share difference | AUC |
|---|---|---|---|---|---|
| stock clip S1 tape (run 1) | not measurable | 10 (0) | — | — | — |
| synthetic dry run, guided layout (keyboard simulator, no person) | pass | 40 (40) | 1.00 (n 14) | 0.744 | 1.00 |

The stock clip shows the script end to end on real SDK output, but the presenter talks through every breath, so no
breath is clean and nothing is scored. The synthetic row only checks the layout and the arithmetic; it says nothing
about real bodies.

## H4 · Breathing rate against a pacer

Status: **pending owner clip** (segment 4, belly breathing with a 6 breaths per minute audio pacer). Reported by the same
script: absolute error of `stable` breathing-rate readings only, no pass mark.

## H7 · Real SDK runs (credit use)

Development runs on recorded tapes (`BUNTAL_INPUT=tape`) and the keyboard simulator, so real SDK runs stay few.
One row per run of the real SDK. "Content" is the length of video the SDK processed.

| # | Date (UTC) | Mode | Input | Content | Wall time | Result |
|---|---|---|---|---|---|---|
| 1 | 2026-12-18 | file, 1x, Linux x64, plain Node | stock clip S1, 60 s, 810×1080, 30 fps | 1.0 min | 149.5 s | complete, 0 errors |

Total so far: 1 run, 1.0 min of content.

### Run 1 · what the SDK returned (stock clip S1)

`node scripts/file-session.mjs --video <clip> --out <tape> --fps 30` with the four requested metrics
(chest breathing, abdomen breathing, breathing rate, talking), telemetry off, accumulated output off.

| Field | Count |
|---|---|
| metrics packets | 1684 |
| chest trace samples (`upperTrace`) | 1686 |
| belly trace samples (`lowerTrace`) | 1626 |
| span of trace timestamps | 59.3 s |
| breathing rate readings | 21 (8 marked `stable`) |
| talking detections | 1496 (1273 detected) |
| validation status OK | 1634 of 1720 |

Shape notes used by the simulator and the breathing engine: trace samples arrive one or two per packet, 33.3 ms apart
(30 fps); trace values ranged from about −17 to +22 on this clip; a breathing rate reading arrives about every 3 s.
The presenter in this clip talks almost the whole minute, so it shows that the talking signal arrives, not that the
belly and chest waves separate. That comparison (H1) needs the guided owner session.

## Builds

Windows x64 zips from `scripts/build-win.sh` (electron-builder, no installer, unsigned). The script's check lists the
SDK's win32-x64 runtime (`smartspectra_capi.dll`, `smartspectra.dll`, OpenCV, Vulkan loader, graph and models) and
koffi's win32_x64 binding inside the zip.

| Version | Commit | File | Size | SHA-256 |
|---|---|---|---|---|
| 0.1.0 | `34fa981` | `buntal-win-x64-0.1.0.zip` | 200,547,426 bytes (326 entries) | `0c0eee2ed085d652d5bd0a5f6cd4328947ad2c40f6635f507d5ee303ec282e83` |

0.1.0 is a first try on a real Windows laptop. Its app folder also boots in simulation on Linux with the same Electron
version; the live camera path is untested on Windows until that try.

## Sources

| ID | Clip | License | Use |
|---|---|---|---|
| S1 | "Deep Belly Breathing for Relaxation - 10 Minute Daily Routines" by Brain Education TV, via Wikimedia Commons (`File:Deep_Belly_Breathing_for_Relaxation_-_10_Minute_Daily_Routines.webm`) | CC BY 3.0 | First 60 s (seated, waist visible), cropped to 810×1080 around the presenter. Processed locally for run 1. Not redistributed in this repository. |

Synthetic tapes in `fixtures/sim-*.jsonl` come from `scripts/make-sim.mjs` and contain no person or camera data.
