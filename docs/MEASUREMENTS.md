# Buntal: measurements

Every number in the README, the post and the video comes from this file. Each row says how it was measured.
Rows marked "pending" have not been measured yet.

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

## Sources

| ID | Clip | License | Use |
|---|---|---|---|
| S1 | "Deep Belly Breathing for Relaxation - 10 Minute Daily Routines" by Brain Education TV, via Wikimedia Commons (`File:Deep_Belly_Breathing_for_Relaxation_-_10_Minute_Daily_Routines.webm`) | CC BY 3.0 | First 60 s (seated, waist visible), cropped to 810×1080 around the presenter. Processed locally for run 1. Not redistributed in this repository. |

Synthetic tapes in `fixtures/sim-*.jsonl` come from `scripts/make-sim.mjs` and contain no person or camera data.
