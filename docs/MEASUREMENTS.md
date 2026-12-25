# Buntal: measurements

Every number in the README, the post and the video comes from this file. Each row says how it was measured.
Rows marked "pending" have not been measured yet.

## H1 · Belly and chest breaths separate (gate G1)

Status: **pending owner clip.** H1 needs a guided clip of me: quiet sitting, then chest breaths and belly breaths in turn.

Method: `node scripts/g1-analyse.mjs --video <clip> --out <tape> --offset <s>` runs the clip once through the SDK at 1x
(file mode), then replays the tape through the same breath engine the game uses. Breaths that overlap talking are left out.
The first 3 breaths of the chest segment and of the belly segment calibrate the threshold; every later breath in those
segments is a test breath. Pass = test accuracy at least 0.80 and belly share difference at least 0.10.
Segment windows, the 5 s settle time at each switch and the thresholds live in `config/game.json` under `g1`. A clip with
its own order (chest and belly in turn, more than once) brings its windows in a file: `--segments <file.json>`.

| Input | Verdict | Breaths (clean) | Accuracy | Share difference | AUC |
|---|---|---|---|---|---|
| synthetic dry run, guided layout (keyboard simulator, no person) | pass | 40 (40) | 1.00 (n 14) | 0.744 | 1.00 |

The stock clip (S1) cannot be used for H1 because its presenter talks throughout the clip. The synthetic row only
checks the layout and the arithmetic; it says nothing about real bodies.

## H4 · Breathing rate against a pacer

Status: **not measured.** It needs a clip with a 6 breaths per minute audio pacer, and the guided clip for H1 has no
pacer. The same script reports it when there is one: absolute error of `stable` breathing-rate readings only, no pass mark.

## H2 · Latency from breath to fish

Method: `node scripts/h2-latency.mjs --tape <tape>` splits the delay in two.

- SDK stage, wall clock: time between processed frames, speed (content seconds per wall second), and how far each
  packet falls behind the least-delayed packet of the session.
- Engine stage, signal time: the tape goes through the same breath engine and Level 1 spring the game uses. For every
  breath it times the halfway point of the rise (raw belly trace, filtered belly trace, fish height) and reports the
  gaps. Halfway timing is used because a breath held at the top has no clear peak time. Search windows: `config/game.json` `h2`.

Run 2 (stock clip S1, first 180 s, file mode on the build server, CPU only):

| Stage | Median | p90 | n |
|---|---|---|---|
| SDK: wall time between processed frames | 72 ms | 126 ms | 5321 |
| SDK: speed | 0.469 x real time | | |
| SDK: first frame report to first trace sample | 1140 ms | | |
| Engine: raw belly rise to filtered rise | 133 ms | 267 ms | 11 breaths |
| Engine: raw belly rise to fish height rise | 500 ms | 633 ms | 11 breaths |

What this shows: the game's own part (filter plus spring) adds about half a second, inside the 1.0 s target, so no
tuning (PRD R5) is needed for it. What it does not show: the full delay on a laptop. The build server is shared and
has no GPU, so it ran the SDK at 0.47 x real time and packets queued up (median 60 s behind by the end). A live
session needs a frame every 33 ms or less. The same script reads a live session from Export log, so the owner's
laptop try (K2) gives the full number. Status: **engine stage measured; full delay pending the K2 log.**

## H3 · Live camera

Status on a laptop webcam: **not measured.** It needs my first live session on the Windows laptop.

What is measured is the live path run by a script, with a recorded clip as the camera (not a webcam session):
`node scripts/live-fake-camera.mjs --video <clip> --out <new folder>` starts the real app in live mode on Linux, with
Chromium's fake camera playing my own clip from 15 December (14.7 s, 406×720, looped). The script clicks through
consent and the device check, then reads the app's own Export log.

| | Run 7 (standard window) | Run 8 (no GPU emulation, small window, reduced motion) |
|---|---|---|
| Packets | 60 in 10.7 s | 75 in 9.5 s |
| Chest and belly samples | 41 and 37 | 62 and 58 |
| Talking readings | 28 | 39 |
| Median time between chest samples | 198 ms (about 5 a second) | 107 ms (about 9 a second) |
| Packets behind the picture at the end | 2.5 s | 0.4 s |
| ValidationStatus | OK 28, frame rate too low 20 | OK 35, no face 1, frame rate too low 32 |
| End | SDK error 14 | SDK error 14 |

Error 14 is "SmartSpectra stopped because the frame rate stayed too low to measure reliably."

What this shows: getUserMedia, the SDK in the window, its bridge to the main process and both breathing waves work
together, and the app stops with the right reason when the SDK gives up. A live packet has the same fields as a file
packet; talking often comes in a packet of its own. What it does not show: a round played live. The build server is
shared, has no GPU and runs the SDK at about half speed (H2), so both runs ended on Ready before calibration.

The device check that runs first (`checkDeviceReadiness`) answered "blocked: input unavailable" on this server, because
it opens a camera of its own from the main process and the server has none. The app used to stop there (D38).

### A border around the picture

One try of the same clip in file mode, shrunk to 75% inside a plain border (run 9), against the full picture (run 5).

| Picture | Frames in the clip | Chest samples | Belly samples | Belly per chest sample |
|---|---|---|---|---|
| Full (run 5) | 441 | 337 | 327 | 0.97 |
| 75% with a border (run 9) | 441 | 403 | 397 | 0.99 |

Both waves were there at full size, so there was no lost belly wave to bring back. One run each on a busy server does not
separate the border from the load, so the app does not add one.

## H5 · Network

Method: `bash scripts/measure-net.sh --video <clip> --key-file <.env> --out-dir <dir>` runs one file-mode session
under `strace -f -e trace=connect,sendto,sendmmsg,sendmsg`. It keeps the address and port of every connection and the
question name of every DNS lookup; the raw trace is deleted once read. Buntal's settings in these runs are the app's:
telemetry off, accumulated output off, four metrics (chest trace, belly trace, breathing rate, talking).

| Run | Content | DNS names looked up | Remote connections |
|---|---|---|---|
| 3 | 180 s, complete | `cont-api.physiology.presagetech.com` | not read (a parser fault, fixed with a test) |
| 4 | 65.8 s, ended by SDK error 5 | `cont-api.physiology.presagetech.com` | `15.197.69.23:443` and `76.223.65.59:443`, both addresses of that name |

The only other connection is the local DNS resolver on the same machine (127.0.0.53). Result: in these sessions the
SDK contacted one host, Presage's `cont-api.physiology.presagetech.com`, over HTTPS (port 443). Nothing else.

What the SDK's own log lines say about that traffic: "Usage verification failed" from its auth client is the line
that ended run 4, so the SDK checks usage with that server during a session and stops with error 5 when it cannot reach
it. On Linux it also logs "Unable to resolve configured model path. Falling back to remote delivery if available."

## H6 · Files left on the computer

Method: the same runs start with an empty HOME and an empty TMPDIR, then list what is there afterwards.
The SDK package folder is checked too.

| Where | What appeared | Size |
|---|---|---|
| HOME `.cache/SmartSpectraSDK/` | an empty folder | 0 bytes |
| HOME `.cache/mesa_shader_cache/` | Mesa's compiled GPU shader cache (Linux graphics driver, not SDK data) | 1.3 MB index + 5 files under 1 KB |
| TMPDIR | SDK log files `SmartSpectra.<computer>.<user>.log.INFO`, `.WARNING` and, in run 4, `.ERROR`, plus links to them | 348 to 540 bytes each |
| SDK package folder | nothing | |

The log files are text. In run 4 they held the log header (time, computer name, line format), the model path line and
the two "Usage verification failed" lines. No video, no images, no measurements. Their names include the computer
name and the user name, which is how this kind of log (glog) names files. Buntal itself writes nothing during a session.

## H7 · Real SDK runs (credit use)

Development runs on recorded tapes (`BUNTAL_INPUT=tape`) and the keyboard simulator, so real SDK runs stay few.
One row per run of the real SDK. "Content" is the length of video the SDK processed.

| # | Date (UTC) | Mode | Input | Content | Wall time | Result |
|---|---|---|---|---|---|---|
| 1 | 2026-12-18 | file, 1x, Linux x64, plain Node | stock clip S1, 60 s, 810×1080, 30 fps | 1.0 min | 149.5 s | complete, 0 errors |
| 2 | 2026-12-18 | file, 1x, Linux x64, under strace | stock clip S1, 180 s, 810×1080, 30 fps | 3.0 min | 395.0 s | complete, 0 errors; tape used for H2. Its network and file lists were lost to a script fault (fixed), so runs 3 and 4 repeat them |
| 3 | 2026-12-18 | file, 1x, Linux x64, under strace, fresh HOME and TMPDIR | same 180 s clip | 3.0 min | 390.6 s | complete, 0 errors; H5 DNS names, H6 files |
| 4 | 2026-12-18 | same as run 3 | same 180 s clip | 1.1 min (65.8 s) | 340.3 s | SDK error 5 "A network error occurred" after 5 min of wall time; H5 addresses |

| 5 | 2026-12-25 | file, 1x, Linux x64, plain Node | my own clip from 15 December, 14.7 s, 810×1440, 30 fps | 0.2 min | 64.8 s | complete, 0 errors |
| 6 | 2026-12-25 | live, run by a script | same clip as the camera | none | about 8 s | device check only: "blocked", the app stopped there (D38) |
| 7 | 2026-12-25 | live, run by a script | same clip as the camera | 0.1 min | 10.7 s | SDK error 14, H3 |
| 8 | 2026-12-25 | live, run by a script | same clip as the camera | 0.2 min | 9.5 s | SDK error 14, H3 |
| 9 | 2026-12-25 | file, 1x, Linux x64, plain Node | same clip at 75% inside a border | 0.2 min | 51.1 s | complete, 0 errors |

Total so far: 9 runs, 8.9 min of content.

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
| talking readings | 1496 |
| validation status OK | 1634 of 1720 |

Shape notes used by the simulator and the breathing engine: trace samples arrive one or two per packet, 33.3 ms apart
(30 fps); a breathing rate reading arrives about every 3 s. These rows count what the SDK delivered. They say nothing
about how the person in the clip breathes, and those values are not published here.

## Builds

Windows x64 zips from `scripts/build-win.sh` (electron-builder, no installer, unsigned). The script's check lists the
SDK's win32-x64 runtime (`smartspectra_capi.dll`, `smartspectra.dll`, OpenCV, Vulkan loader, graph and models) and
koffi's win32_x64 binding inside the zip.

| Version | Commit | File | Size | SHA-256 |
|---|---|---|---|---|
| 0.1.0 | `34fa981` | `buntal-win-x64-0.1.0.zip` | 200,547,426 bytes (326 entries) | `0c0eee2ed085d652d5bd0a5f6cd4328947ad2c40f6635f507d5ee303ec282e83` |
| 1.0.0 | `f64363f` (tag `v1.0.0`) | `buntal-win-x64-1.0.0.zip` | 200,572,525 bytes (328 entries) | `82d2099acc39021c329bcb8c36b04bf4ce31bb3ae3faf28826d137a77b947875` |
| 1.0.1 | `5322880` (tag `v1.0.1`) | `buntal-win-x64-1.0.1.zip` | 200,572,620 bytes (328 entries) | `c47fcc63af4860025bb5bc5b0c1d3f9f5a521339e08706c75f14965d67eafdfe` |
| 1.1.0 | `4e0869d` (tag `v1.1.0`) | `buntal-win-x64-1.1.0.zip` | 200,575,777 bytes (328 entries) | `88f6a7c9c9a9f8b240011af54d9f06ce8581b5b2e75b1c9d4089b92718ccd0df` |

0.1.0 is a first try on a real Windows laptop. Its app folder also boots in simulation on Linux with the same Electron
version; the live camera path is untested on Windows until that try.

1.0.0 was never published. Its app folder ran 25 s in simulation on Linux with the same Electron version
without an error in the log; the live camera path on Windows is still untested.

1.0.1 carries the Ready fix (D27) and replaced 1.0.0 as the zip handed out for the final live demo.

1.1.0 is attached to the GitHub release and is the zip for the final live demo. The tagged commit passed `npm ci` and `npm test`
(293 tests) in a fresh clone. The built app code in the zip is byte for byte what that clone builds. On Linux with the same
Electron version, the zip's app folder booted as 1.1.0 and reached calibration in simulation with no page error. The live camera path on
Windows is still untested.

## Sources

| ID | Clip | License | Use |
|---|---|---|---|
| S1 | "Deep Belly Breathing for Relaxation - 10 Minute Daily Routines" by Brain Education TV, via Wikimedia Commons (`File:Deep_Belly_Breathing_for_Relaxation_-_10_Minute_Daily_Routines.webm`) | CC BY 3.0 | First 60 s (seated, waist visible), cropped to 810×1080 around the presenter. Processed locally for run 1. Not redistributed in this repository. |

Synthetic tapes in `fixtures/sim-*.jsonl` come from `scripts/make-sim.mjs` and contain no person or camera data.
