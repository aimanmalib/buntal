# Buntal: design decisions

Each record is append-only. A record that replaces an earlier one carries a `Replaces: <ID>` line.

## D1 · No web-app starter (D257) · 12 Dec 2026

Buntal is an Electron desktop game with no hosted web surface: judges run it locally (Windows zip, or `npm start` on macOS/Linux)
or in keyboard-driven simulation mode without a camera or API key. The web-app starter kit is therefore not used; the app is
built from the official SmartSpectra Electron pattern (renderer owns the camera, main process binds the SDK over IPC).

## D2 · Internal planning notes stay out of git · 12 Dec 2026

The repository will be public. Planning notes and personal recordings are kept outside version control (`.gitignore`);
the public record of design choices is this file plus `docs/MEASUREMENTS.md` and `docs/CONSENT.md`.

## D3 · Repository scaffold and license · 18 Dec 2026

The project starts from an empty repository created inside the Entry Period. It is licensed MIT so judges and the sponsor
can read, run and reuse it. Planning notes stay local (D2). Personal recordings live in a private folder outside the
repository and are never committed. A short clip that arrived early (14.7 s) is not long enough for the planned breathing
comparison, which needs a guided session of about four and a half minutes, so it is not treated as that session.

## D4 · Banned-claims gate covers Malay and avoids false hits · 18 Dec 2026

`scripts/kata-larangan.mjs` runs first in `npm test` and scans `lang/`, `README.md` and `docs/hantar/` with the patterns in
`config/banned-words.json`. The English list follows the product brief. Two refinements: "heal" does not match "health"
(the disclaimer and settings may say "health advice"), and the reduce/lower stress pattern also catches "reduces stress".
Because the app ships a Malay translation, the same claims are blocked in Malay (terapi, sembuh, rawat, panik, kebimbangan,
stres). The only allowed sentences are the exact disclaimer in English and Malay. Rollback: edit the JSON list; no code change.

## D5 · Toolchain versions for the skeleton · 18 Dec 2026

Electron 45.8.2 (current stable), TypeScript 5.9, esbuild 0.28, Vitest 3.2.4 and `@smartspectra/node-sdk` pinned to exactly
3.5.0 (`.npmrc` saves exact versions). Vitest 4 was tried first; npm 10 failed to resolve its peer set, so 3.2.4 is used until
that is fixed upstream. The renderer runs with `contextIsolation: true` and `nodeIntegration: false`; the renderer sandbox
is off because the SDK's Electron preload bridge needs `require` in the preload, as in the official Electron sample.
Camera permission is granted only to pages loaded from the app's own folder. The "no reading" placeholder for breathing
rate is an en dash, because public text avoids the long dash.

## D6 · File mode, tapes and the keyboard simulator · 18 Dec 2026

File mode (`src/input/file.ts`) plays a recorded clip through the SDK in the main process at 1x
(`interframeDelayMs = 1000 / fps`), with exactly one listener per SDK event. End of file is an idle status seen after a
running status, so an idle status before playback cannot end the session early. The SDK is injected, so the logic is
tested without native code; the same module runs in plain Node for measurement scripts (`scripts/file-session.mjs`).
SDK options are built in one place (`src/input/sdk-options.ts`): only chest breathing, abdomen breathing, breathing rate
and talking can be requested, and telemetry and accumulated output are fixed off in code, not in config.

A tape is JSON Lines: a version-1 header, then `metrics`, `validation`, `status`, `error` and `end` events. A metrics event
keeps only the two breathing traces, breathing rate (value, confidence, stable) and talking; every other decoded field is
dropped before anything is written. Tapes of real sessions stay outside the repository; only synthetic tapes are committed.

The simulator (`src/input/sim.ts`) is deterministic for a seed. Hold B = belly inhale, hold C = chest inhale, release =
exhale, hold T = talk. Its scale and rate cadence follow the first real file-mode tape (traces about ±10 to 20, a rate
reading about every 3 s). The simulator's rate window is 30 s so that a slow pace of 6 breaths per minute still collects
three breaths. Packets are batched every 200 ms to keep fixtures small; the real SDK sends one or two samples per packet.
Committed fixtures are checked byte for byte against `scripts/make-sim.mjs` output in the tests.
Rollback: the simulator values live in `config/game.json` under `sim`; schedules live in `fixtures/sim-schedules.json`.

## D7 · Simulator schedules live in config · 18 Dec 2026
Overrides: D6 (location of the schedules file only).
`fixtures/` holds synthetic `sim-*.jsonl` tapes and nothing else, so the schedule source moved to
`config/sim-schedules.json`. `scripts/make-sim.mjs` and the fixture test read it from there; tapes are unchanged.
Rollback: move the file back and update the two paths.

## D8 · Breath engine details the PRD leaves open · 18 Dec 2026
The engine (`src/core/breath.ts`, `segment.ts`, `signal.ts`, `talk.ts`, `calib.ts`) follows PRD 4.3 steps 1 to 9. Where
the PRD is silent, the simplest choice was taken; each value lives in `config/game.json` under `engine`.
- Resampling uses an absolute 30 Hz grid (index = time × 30), so chest and belly line up by index. A jump between
  samples longer than `gapMaxS` (1 s) is not bridged: filters and the breath in progress reset, breath history stays.
- Breaths are segmented only after `warmupS` (4 s) of samples, so the rolling statistics have settled.
- Trough and peak are confirmed with a zigzag hysteresis of `segmentHysteresisZ` on s = z(upper) + z(lower). It is 1.5,
  not smaller: when one trace barely moves (belly-only breathing), its z-score is mostly noise, and a 0.4 to 0.8
  hysteresis split noisy breaths into pieces in the synthetic noise test. A clean breath spans about 5.6 on s.
- Breath amplitude on s = peak minus the mean of its two troughs; the 25 % rule compares it with the median of the last
  six accepted breaths.
- A_up and A_low are max minus min of the smoothed, baseline-removed traces inside the breath window.
- Live lift is measured from the belly value at the trough that opened the breath. Because a trough is confirmed only
  once s has risen by the hysteresis (about 0.8 s into a 5 s breath), classification and lift start then; the spring
  smooths the step.
- Calibration scales "5 of 6" to the configured breath counts. A breath that overlaps a talking pause is flagged, and
  callers leave it out of calibration and scoring.
- The engine reports no lead and no lift until a calibration has passed, which is what routes play to Level 2.
Rollback: every threshold is a config value; the segmenter is one class and can be swapped without touching callers.

## D9 · G1 analysis, and play without the owner clip for now · 18 Dec 2026
`src/core/g1.ts` scores H1 and H4 from a tape; `scripts/g1-analyse.mjs` is the command line around it (tape in, or one
real file-mode run then the tape). Choices the PRD leaves open, all in `config/game.json` under `g1`:
- Segment windows are seconds from the first guide beep; `--offset` says where that beep sits in the clip, so a clip
  that starts early still lines up.
- The first 5 s after each switch are skipped (`settleS`), so the breath that straddles a beep counts for neither kind.
- A breath counts for a segment only when it starts and ends inside the window, and only when it does not overlap talking.
- Test breaths are classified against the calibration midpoint theta with no hysteresis: each test breath is judged alone.
- G1 is "not measurable", not "fail", when calibration lacks breaths or either kind has fewer than 3 test breaths.
- H4 uses `stable` readings at or above the confidence floor that fall inside the paced segment.
The owner clip has not arrived. Following PRD section 11, Level 2 "Firefly Bend" is the main mode for now and no KP2
status changes. When the clip arrives the same script runs on it and KP2 is recorded with its numbers.
Rollback: the analysis is one pure module; windows and thresholds are config values.

## D10 · Live input, input selector and API key storage · 18 Dec 2026
- Live mode follows the official Electron pattern: the renderer opens the camera (`getUserMedia`, sizes in
  `config/game.json` `live.camera`, no audio) and hands the stream to the renderer SDK with `useMediaStream`; the main
  process calls `bindSmartSpectraIpc` only in live mode, so sim and tape sessions never load the SDK's native library.
- The renderer SDK takes the API key in its constructor, so in live mode the main process passes the key to the app's
  own page over IPC. Every IPC handler checks that the caller is the app's `file://` page.
- The key is stored only as Electron `safeStorage` ciphertext (`api-key.bin` in the app data folder). When the OS has no
  encryption the key is refused, never written in plain text. `SMARTSPECTRA_API_KEY` wins over the saved key and is
  never written.
- `BUNTAL_INPUT` picks the source. Live and sim run in the renderer; file (`BUNTAL_FILE`, `BUNTAL_FILE_FPS`) and tape
  (`BUNTAL_TAPE`) run in the main process and stream tape events to the renderer. All four emit the same tape events.
- SDK callbacks become tape events in one shared module used by file and live, with one listener per event.
- The permission handler grants only `media`, only to the app's pages; a matching permission check handler was added.
- Live mode does not start from the welcome screen: the camera turns on only after the consent screen (S1, next slice).
- End-to-end tests use Playwright's `_electron` (no browser download); they cover sim and tape, not live (no camera in CI).
Rollback: each source is its own module behind `createInputController`; removing one leaves the others working.

## D11 · Welcome, consent, framing and calibration screens · 18 Dec 2026
- Consent (S1) comes before every session, not only live play. In simulation and replays the main button reads
  "Continue with the camera off" and a note says the camera stays off, so a judge in simulation still reads the data
  notes. Esc on Consent means "Not now"; once a session runs, Esc or Stop ends it and returns to Welcome.
- The renderer SDK has no `checkDeviceReadiness()`; the Node SDK does, and only for a camera configured with
  `useCamera()`. In live mode the main process builds a short-lived Node SDK (telemetry and accumulated output off,
  pinned at the constructor), runs the check before the renderer opens the camera, then destroys it. `blocked` stops
  the screen with the SDK's reason and offers simulation; `limited` shows the reason and continues; `inconclusive`
  is silent. Which verdicts are shown is config (`ready.warnVerdicts`).
- The S2 gate (`src/core/ready.ts`) uses the event clock. "Flowing" means samples keep arriving and their range over
  `ready.flatWindowS` (2 s) is above `ready.flatRange` (0.05 SDK units); an empty or flat belly trace while the chest
  flows for 3 s shows the waistline message. Once passed, the gate stays passed for that session.
- When live mode has no key yet, the framing screen asks for it (stored with `safeStorage`, as in D10). The full
  Settings screen arrives later; this keeps the owner's first Windows run possible.
- Calibration (`src/core/calib-run.ts`) counts a breath for the current phase only when it starts after the phase
  began and does not overlap talking. A phase that waits longer than `calibration.phaseTimeoutS` (45 s) ends the run
  as "too few breaths", shown honestly with Redo. A pass hands theta and the lift gain to the engine for Level 1.
- The screens are plain TypeScript and DOM, one module per screen, with text keys from `lang/*.json` translated in
  place on a language switch. Live regions only change when their text changes.
- Look: the estuary is drawn procedurally in SVG from a seeded generator (no image assets); Figtree (SIL OFL 1.1,
  licence in `assets/fonts/`) is bundled. Motion is transform and opacity only. The page CSP stays strict
  (`style-src 'self'`), so firefly rhythms are CSS classes, not inline styles.
- The level screens are a placeholder that names the chosen level until the games land.
Rollback: each screen is one module behind the router in `src/renderer/main.ts`; the readiness check is one IPC
handler and can be removed without touching play.

## D12 · Level 1 "Belly" and Level 2 "Firefly Bend" · 18 Dec 2026
- Both levels are pure, frame-driven classes in `src/core/game/` (`l1.ts`, `l2.ts`, `common.ts`). The game clock
  advances one engine frame (1/30 s) at a time, so a replayed tape plays the same game every time and a stalled input
  freezes play instead of running the clock out. The renderer replays frames at 30 per second through a short queue
  (`src/renderer/frame-player.ts`, `ui.playbackLagFrames`, `ui.maxLagFrames`) because inputs arrive in bursts.
- Pauses: talking (engine), a ValidationStatus other than OK for `level1.pauseInvalidS`, no frames for
  `ui.stalledInputS`, or the player (Pause button or P). Esc keeps the promise made on the consent screen: it stops
  the session and turns the camera off from any screen, so it is not reused as a game pause. Note: PRD 4.1 S4 lists
  Esc among the pauses; stopping also pauses, and P is the in-game pause.
- Level 1 pace: clusters of `clusterSize` plankton arrive every median(last `paceBreaths` breath lengths) x 1.15,
  kept between `fastestPaceS` and 60 / 6 = 10 s (KP7). Before any breath the pace is `startPaceS`. Plankton sit at
  0.55 to 0.85 of a full belly breath (the calibrated median), so a full belly breath reaches them and a chest breath
  (lift x 0.15) never does. There is no countdown on screen (KP7: no timer that hurries the player); the round ends
  after `durationS` of play.
- Level 2 tuning on the committed synthetic session tape: with `currentGain` 1 the current sat at its cap on more
  than half of all out-breath frames, so a fast breath out went as far as a slow one. `currentGain` 0.6 puts the
  median out-breath just under the cap and lets a long, slow breath out travel further than a sharp one (unit test).
  Root arches every `gateEvery` units: met with a current above `gateSoftCurrent` (0.95), Buntal bounces back
  `bounceBack` units with a caption; nothing fails. On the mixed synthetic session (talking, chest and belly) a round
  covers about two thirds of the river. P3d retunes these numbers on real tapes.
- `BUNTAL_ROUND_S` (config `input.roundSecondsEnvVar`) shortens both rounds for demos, the judge quick test and the
  end-to-end tests. It can only shorten, never lengthen.
- In play the world slides up so the water fills most of the window and Buntal stays under the surface. Motion is
  transform and opacity only; no filters.
- The end panel shows plankton (or distance), belly-led breaths n/N (or slow breaths out) and the next level. It is
  the interim end of a round until the Tide card (S6) arrives.
Rollback: the levels are two screens behind the router; removing them returns the calibration screen's button to a
placeholder without touching the engine.
- Review fix (P2c): when a round ends the shared play shell owns the end state (`finish()`). It clears the caption
  together with its translation key, so a language switch on the end panel cannot bring back a stale "breathing out"
  line, and it hides Pause and the P hint until the next round starts. The chest-breath unit test now also checks
  that chest breaths are not counted as belly-led, which locks the n/N line on the end panel.

## D13 · Windows zip v0.1 and an early Export log · 18 Dec 2026

- The Windows build is a plain zip from `electron-builder --win zip --x64`, made on Linux without wine:
  `signAndEditExecutable: false`, so no installer, no signing and the stock Electron icon. Windows SmartScreen shows
  "More info, Run anyway" on first start; the setup note says so.
- `asar: false`. koffi loads the SDK runtime (`smartspectra_capi.dll` and the DLLs beside it) with LoadLibrary, which
  needs a real file path; a path inside an asar archive is virtual. An unpacked app folder avoids the
  `SMARTSPECTRA_CAPI_PATH` override entirely. Only the win32-x64 SDK payload and koffi's win32_x64 binding ship; the
  Linux and macOS payloads (hard dependencies of the SDK) are filtered out of the zip.
- `scripts/build-win.sh` builds and then checks the zip: the SDK DLLs, graph file, koffi binding, app bundle and
  `Buntal.exe` must be listed, and other platform runtimes, source maps and anything named like a key must not be.
  `--check <zip>` runs the check alone. The build runs off the shared host.
- Export log arrives now instead of with the Settings screen (S7), because the first Windows try needs a log to
  measure stability (H3). The session log lives in memory only (`src/core/session-log.ts`): per session the input
  mode, packet and sample counts, empty belly-trace packets, samples per second, rate readings, ValidationStatus counts
  and the OK share, FRAME_RATE_TOO_LOW count, SDK errors, end reason, calibration verdict and the tape JSONL. It is
  written only when the player presses Export log on the Welcome screen (shown once a session ran) as
  `buntal-log-<YYYYMMDD-HHMM>.zip` in Downloads. The zip is text only (`summary.json`, `tape-N.jsonl`); the main
  process checks the payload shape and removes the API key from every byte before writing. A small stored-only zip
  writer (`src/main/zip.ts`) avoids a dependency. Limits (sessions kept, tape lines) are in `config/game.json` `log`.
Rollback: the zip config is one file; Export log is one button and one IPC channel, and S7 will host the same call.

## D14 · The estuary in motion, Buntal's faces and synthesised sound · 18 Dec 2026

- The world keeps the approved dusk estuary (dark brackish teal, amber sun, moss, berembang tree of fireflies) and now
  moves in three parallax layers: the far mangrove line, the near bank with the firefly tree and its reflection in the
  water, and the near prop roots with glowing plankton. Level 2 ties the layers to the river distance (the near roots
  pass at the speed of the root arches); Level 1 drifts at a steady speed, the other screens drift slowly. Depths and
  speeds are in `config/game.json` `ui.parallax`.
- The layers are painted on one canvas, not as moving SVG. A first SVG version translated three wide SVG layers with
  blinking lights inside them, and with software rendering (no GPU, the same path used to record a demo) the app fell
  to about 4 frames a second against about 15 before the change, and a Level 2 round no longer ended on time. Each
  layer tile is now painted once into an offscreen canvas and only copied at an offset; lights are small stamps.
  `renderScale` (0.5) paints at half resolution because the silhouettes are soft; with it the frame rate matched the
  previous build on the same machine (12 to 23 a second under shared load, paint 3 to 8 ms, `#world[data-paint-ms]`).
- Sky and water colours are one CSS gradient with the water line at 64 %; every layer is anchored to the window
  height so the horizon lines up at any window shape. The sun stays as still SVG.
- Buntal morphs from an oval at rest to a full ball at a full belly breath (non-uniform scale), spikes above 70 %
  as before, and has three faces chosen by `data-mood`: calm (with a slow blink), hiccup (after a chest-led breath or a
  bump on a root, for `ui.moodHiccupMs`) and sleepy (while paused for any reason).
- Sound is synthesised with WebAudio in `src/renderer/sound.ts`: an evening pad under both levels, the current's
  hush (filtered noise following the current) while breathing out in Level 2, and short cues: plankton eaten, hiccup
  with bubbles, bump on a root, reaching the firefly tree, round over. Every value is in `config/game.json` `sound`.
  Each meaningful sound shows a caption (`sound.*` in `lang/`) at the bottom left; captions follow the
  `accessibility.soundCaptionsDefault` setting (on). A header switch turns sound off and on and says which it is.
  A machine without an audio device stays silent and keeps the captions.
- The design detector flags the plankton glow as a decorative radial halo. It is kept: glowing plankton are part of
  the brief, the glow is the object, not a page wash.
Rollback: `ui.parallax` speeds at 0 stop the motion; the sound switch or `sound.enabledDefault: false` silences it;
the old static SVG world is in git history before this change.

## D15 · Tide card, Settings and data, and the two display modes · 18 Dec 2026

- The tide card (S6) lives in the end panel of each level, under the line that ends the round, so the round and its
  card are read together and Play again or the next level stay one key away. It shows three plain lines: plankton
  (Level 1) or how far down the river (Level 2); belly-led breaths n of N; and the breathing rate at the start and at
  the end of the round from stable readings only (stable flag and confidence at least
  `engine.rateStableMinConfidence`). Fewer than two stable readings shows "Not enough stable readings" instead of a
  number. Level 1 uses its own n/N; Level 2 counts breaths with a lead and says "not counted" when calibration did not
  pass, rather than guessing. The repeated n/N line under the Level 1 title was removed.
- The chart is the last `card.chartSeconds` (60) of both smoothed waves: chest on top with a solid line, belly below
  with a dotted line, each with a text label, the same coding as the live strip.
- Save card draws the same card as a PNG (1200 x 675, `card.pngWidth/pngHeight`) from the same data and colour tokens
  and sends it with the card JSON. Main checks the PNG signature and size and the card shape, asks for a folder, and
  writes `buntal-card-<YYYYMMDD-HHMM>.png` and `.json`. Without Save the card is dropped when the player leaves. Done
  ends the session (camera off) and goes back to Welcome.
- Settings and data (S7) opens from Welcome. Groups: key and camera (status of the key, save or remove a saved key,
  pick a camera), display and sound (language, reduce motion, high contrast, sound, sound captions), play (calibrate
  again, play from a video file) and your data ("Telemetry: off (fixed in code)" as text with no switch, Export log,
  Delete everything with a confirm step). Export log moved here from Welcome.
- Settings are saved in the app profile (localStorage) and checked field by field on load, so a damaged entry falls
  back to defaults. The system reduced-motion setting turns reduced motion on by default. Tests point the app profile
  at a fresh folder (`prefs.profileDirEnvVar`) so runs never share settings.
- High contrast swaps colour tokens (cream text everywhere, firmer lines, solid panels, a darker veil over the world)
  and repaints the canvas layers. A unit test reads the tokens and checks every text colour at 4.5:1 or more on the
  panel laid over the brightest sky colours, in both modes. Reduce motion stops every CSS animation and transition and
  holds the estuary still; Buntal still moves with the breath, because that is the game.
- The chosen camera is opened by deviceId; when it is gone the default camera is used once instead of failing.
- Play from a video file opens a file dialog in main; main keeps the path and starts the file source for that
  session. The renderer only learns the file name.
- The demo recorder switch is not in this change: it arrives with the recorder itself (P3c), so there is never a switch that does nothing.
Rollback: the card and settings are two renderer modules and two IPC channels; removing `panels.css` and the
Settings button returns the previous screens.

## D16 · The demo recorder · 18 Dec 2026

- Off by default (`recorder.defaultOn`). One saved setting, switched from Consent (S1) or Settings › Play (S7). When it
  is on, every session is recorded from the moment the input starts until the session stops (Stop, Esc or Done). A
  replay inside the same session continues the same take.
- What is recorded: the app's own page only. The renderer calls `getDisplayMedia`; main's display-media handler hands
  back the app window's main frame and refuses any other frame. `display-capture` is now allowed for the app's own
  origin next to `media`; every other permission is still denied. The PRD names `desktopCapturer`; capturing the
  window's own frame meets the same goal (this window and nothing else) without a window list. Under a display
  without a window manager, as in CI, `desktopCapturer` lists no windows at all, so the frame is the only path the
  end-to-end test can prove. No sound is recorded; the narration is added later.
- Encoding: `MediaRecorder`, the first type in `recorder.mimeTypes` this Chromium supports (VP9 first), up to
  1920 x 1080 at 30 fps, `videoBitsPerSecond` from config. Chunks reach main every `timesliceMs` through one ordered
  chain and are appended to `Videos/Buntal/buntal-demo-<YYYYMMDD-HHMM>.webm` (fixed name; a second take in the same
  minute gets `-2`). Files are opened with `wx` (never overwritten). A take stops writing at `maxBytes` and the notice
  says so.
- The session tape goes next to the video as `buntal-demo-<YYYYMMDD-HHMM>.jsonl` (same header as Export log).
- While recording: a red REC marker with the take time sits in the header (steady red, not pulsing, so every frame of
  the video shows it). A dock in the bottom-right corner shows a small mirrored camera preview (live) or "No camera in
  this mode", the two-wave strip (chest on top with a round head, belly below with a square head: the head marks the
  breath right now) and the stable breathing rate or a dash. The screens' own strips step aside so one strip shows at
  a time. On S2 Ready the framing panel already shows camera and strip side by side, so the dock steps aside there;
  on the round-over card the dock steps aside so it never covers the card's buttons (the card has its own chart).
  An end-to-end test checks that the dock covers no button, caption or heading at 1280 x 800 and 1024 x 640.
- Stopping writes the last chunk and tape lines before main closes both files; the Welcome notice names the file.
- Not yet proven: the camera preview tile with a real camera (no camera on the build host). The owner's recorded
  take (K3) is the first real check.
Rollback: remove the recorder switch from Consent and Settings and the `rec.css` link; the main handlers do nothing
until the renderer asks.

## D17 · The demo name prefix is a contract, not a setting · 18 Dec 2026

- The owner's upload check matches `buntal-demo-*`. The file and tape templates stay in `config/game.json`, but
  `src/main/recorder.ts` now holds the fixed prefix `buntal-demo-` and refuses to start the recorder (throws at
  registration) when either template drops that prefix or the `{YYYYMMDD-HHMM}` stamp. A config edit can no longer
  rename takes away from what the upload check finds.
Rollback: remove the `checkDemoNames` call in `registerRecorderIpc`.


## D18 · Measuring latency, network and local files (H2, H5, H6) · 18 Dec 2026

- H2 is split in two stages because the build server cannot run the SDK in real time (shared, no GPU: 0.47 x).
  The engine stage (filter plus Level 1 spring) is deterministic and measured on a real SDK tape: about 0.5 s median,
  inside the 1.0 s target, so PRD R5 (shorter smoothing, phase prediction) is not applied. The full delay on a laptop
  comes from the same script run on a live tape from Export log (K2). `src/core/latency.ts` holds the arithmetic,
  `scripts/h2-latency.mjs` prints the table; search windows live in `config/game.json` `h2`.
- Breath timing uses the halfway point of the rise, not the peak: a held breath has a flat top and its peak time jumps
  (the synthetic belly tape gave negative delays with peaks).
- H5 uses strace (connect and send calls, DNS question names) rather than polling sockets: it also catches
  short connections. The raw trace is deleted after reading; only addresses, ports and names are kept.
  H6 starts the session with an empty HOME and TMPDIR, so every file the SDK leaves is visible.
- One extra SDK run was spent because the first network run's lists were lost (the script was edited while bash was
  still reading it). The script now says to run a copy, and saves its lists before summarising.
- Findings that change later text: the SDK talks to one Presage host during a session and stops with error 5 when the
  usage check cannot reach it; it writes small log files (named with the computer and user name) to the temp folder.
  The Consent section (P4a) says both. During a level, an input that ends with an error currently leaves the fish
  still with no message; that gets its own slice (P3e) instead of growing this one.
- Level 2 retuning (D12 said P3d would retune on real tapes) waits for a real player's tape: the presenter in the
  stock clip talks through 94 % of the engine frames of the 180 s tape, so play is paused almost throughout and only
  23 frames read as breathing out. Tuning on that would tune on noise. The K2 log tape is the first usable one.
- Gallery scan (DEV tag `presagechallenge`, one API call on 18 Dec): 63 posts since 25 Nov, 30 of them
  mention breathing in the title or summary (breath games, pacers, calm breaks). One names chest versus diaphragmatic breathing (CareBridge, a
  12 s RMS comparison studio, already known). None plays a game from the split between the chest and belly waves in
  real time. The post should lead with that split, not with "a breathing game", since breathing games are crowded.
Rollback: delete `scripts/measure-net.sh`, `scripts/net-summary.mjs`, `scripts/lib/strace-hosts.mjs`,
`scripts/h2-latency.mjs`, `src/core/latency.ts` and the `h2` config block; no app code uses them.

## D19 · When the input ends mid-round, the level stops and says why · 18 Dec 2026

- Before this, an input that ended with an error during Level 1 or 2 (the SDK stops with error 5 when it cannot reach
  Presage, D18) left Buntal frozen with only the generic "no signal" pause line. Now the level stops at once: the world
  dims, Buntal falls asleep, Pause and the caption go away, the rate reads "no reading", and a small panel
  (`role="alertdialog"`, focus on Try again) names the cause.
- Causes come from the SDK error code through `config/game.json` `ui.halt.causeByCode` (network, key, credit, server,
  camera, frame rate); an unlisted code shows its number. A file or tape that runs out before the round ends shows
  "The recording ended before the round did." The text lives in `lang/*` (EN and BM) as `halt.*`.
- Try again goes to Ready, which starts a fresh session (and from there a fresh calibration), because a new session
  has a new engine without the old calibration. Back to start stops the session with no extra notice. Esc still stops
  everything, as on every screen.
- The Export log summary gains `interrupted: { screen, cause }` next to the SDK errors it already kept, so a K2 log
  shows whether an error cut a round short. Tapes already held the error and end events.
- Test hook: with `BUNTAL_SIM_FAULT=<code>` the sim's fault key (`config` `sim.fault.key`) ends the session with that
  error, the same event order the SDK gives (error, then end). It only exists in sim and only with the env var set.
Rollback: remove the halt panel from `src/renderer/screens/play.ts`, `SIGNAL_CUT` from `art.ts`, the `.halt-*` rules,
the `halt.*` lang keys and config blocks, and `fault` from the sim controller; the levels go back to the stalled pause.

## D20 · Public text: README, consent section, post draft, video script · 18 Dec 2026
- The consent text follows what was measured (H5, H6), not the first draft. The draft said "nothing is stored" and
  that the SDK contacts Presage "to authenticate the API key". Measured: the SDK checks key and usage during the
  session (it stopped with error 5 when the network dropped) and leaves small text logs in the temp folder. The
  consent screen lines `consent.keyCheck` and `consent.nothingSaved` (EN and BM) now say both. Statements with no
  measurement behind them are left out; the network and file findings are marked as Linux file-mode runs.
- `docs/CONSENT.md` is the full section; the post carries a shorter version with the same facts.
- The banned-claims gate now also scans `docs/CONSENT.md`, `docs/VIDEO-SCRIPT.md`, `docs/MEASUREMENTS.md` and
  `CHANGELOG.md`, and a test fails if the public files drop out of the scan list.
- Results not yet measured (H1 on a real person, H3 on the owner's laptop) are shown as "pending" in the README
  table and as limits, never as claims. The post keeps fill-in markers in capitals (`YOUTUBE_URL`, `GIF_6S`,
  `H1_RESULT`, `COVER_IMAGE_URL`) for values that only exist after the video and the owner clip.
- README images are real screenshots of the app in simulation, taken by the end-to-end tests at 1280 × 800 and saved
  as JPEG in `docs/media/`. The logo is the house monogram generated by the README tooling, not a drawn mark.
- The Malay summary sits in a "Bahasa Melayu" section at the end of the README; the post is English only, as the
  rules require for prizes.
- Community files (CHANGELOG, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue and PR templates, Dependabot) are short and
  name no personal contact; reports go through GitHub. Dependabot ignores the SDK, which stays pinned (D5).
- The level end-to-end test waits up to 120 s for a 40 s round to end: the round clock runs on signal frames, so a
  loaded machine plays it slower than wall time, and the old 40 s wait failed twice on a busy host.
Rollback: the text files are independent; the two consent strings are one key each in `lang/*.json`.

## D21 · Version 1.0.0, its Windows zip and the recording-day note · 18 Dec 2026

- 1.0.0 is the build the final demo is recorded with. It carries no new behaviour over the last commits; the version
  number, the changelog and the tag `v1.0.0` mark the state the judges download. The Windows zip is built from the
  tag by `scripts/build-win.sh` off the shared host and attached to a draft GitHub release; its size and SHA-256 go
  in `docs/MEASUREMENTS.md` § Builds. The draft becomes visible when the repository opens.
- One Windows zip at a time is handed to the owner. The first-try note now names the 1.0.0 zip, so both setup notes
  point at the same file.
- `docs/SETUP-K3-BM.md` is the recording-day note (Malay, for the owner): turn on the demo recorder on the consent
  screen, one take follows the video script order (consent, framing, calibration, a chest breath then belly breaths,
  one short spoken line to show the talking pause, Firefly Bend, tide card), 2 to 3 takes, and upload the `.webm`
  with its `.jsonl` tape. The recording stops with the session, so the Settings shot in the script is captured
  separately in simulation.
- Setup notes are printed to PDF by `scripts/kit-pdf.mjs`: pandoc makes the HTML and Electron's own Chromium prints it
  (no separate browser or LaTeX on the build host), with the bundled Figtree font.
Rollback: the tag and the draft release can be deleted; the version field is one line.

## D22 · Judges' deck · 19 Dec 2026

- The deck (`docs/deck.pdf`, 11 slides) is generated by the shared deck engine from `deck/kandungan.json`; `deck/JANA.json`
  records the engine version and the PDF's SHA-256, so a stale copy is detectable. Regenerate after any change to the
  content file; do not edit `deck/index.html` or the PDF by hand.
- Slide chrome names the three official criteria (Use of Underlying Technology, Usability and User Experience,
  Originality and Creativity). Every number on a slide must appear in README, MEASUREMENTS or `config/game.json`; the
  engine's checker enforces it. H1 and H3 stay off the numbers slide until they are measured.
- Colours and type come from the app itself. The engine reads `--paper`, `--ink` and `--accent`, but in the app `--ink`
  is the dark estuary colour, so `deck/tema.css` maps the app's own tokens onto the engine's names instead of copying
  values. The app stylesheet's font paths only resolve in the build output, so `deck/tema.css` also points at the
  bundled Figtree in `assets/fonts` (the engine still warns about the two unresolved app paths; harmless).
- No repository link on the slides while the repository is private: the checker requires every link to answer 2xx or
  3xx. Add it when the repository opens, then regenerate.
- `deck/kandungan.json` is added to the banned-claims scan.
Rollback: delete `deck/` and `docs/deck.pdf`; nothing in the app depends on them.

## D23 · Fallback demo film from a simulated take · 19 Dec 2026

- The video script (`docs/VIDEO-SCRIPT.md`) is written for a live take. Until one exists, the film is cut from one
  take of the real app in simulation mode, and says so on screen for its whole length ("Simulation: keys stand in for
  breaths. No camera and no person in this take."), next to the app's own "Simulation" chip. The narration says it
  too, in its second line. Nothing in the film claims a camera reading.
- The take is recorded, not staged: `video/record.mjs` drives the built app from the keyboard under Xvfb, following
  `video/take.json` (steps, key holds and waits are data, not code), and captures the X display at 30 fps. It writes
  `marks.json` (the second of each named moment) and a still per mark, which is how the cuts in `video/index.tmpl`
  were placed. The last seconds of a capture can be shorter than the marks say (the encoder lags on a busy host), so
  the Settings shot ends on its still.
- Narration lines live in `video/skrip.json` and are spoken by the video kit's voice; both `video/skrip.json` and
  `video/filem.json` are in the banned-claims scan. The live script's numbers stay: the half-second engine delay and
  the one Presage host both come from `docs/MEASUREMENTS.md` (H2, H5). Two lines were added for the simulation cut:
  the signal strip, and the accessibility settings (keyboard, high contrast, reduced motion, sound captions, Malay).
- No app sound in this cut: the take is captured without an audio device. The live take from the in-app recorder
  replaces it when it arrives.
- The header mark in the film is the app's own pufferfish (`MARK` in `src/renderer/art.ts`), written to a standalone
  SVG by `video/assets.mjs`, not the README monogram.
- Rendering runs off the shared host (`video/render.sh`, a Chromium image with a static ffmpeg from npm). The take,
  stills, voice files, generated `index.html` and raw renders are rebuilt, so `video/assets/`, `video/work/`,
  `video/out/` and `video/index.html` are ignored by git.
- The post's six-second GIF (`docs/media/hook.gif`, 640 px, 12 fps) is cut from the same take: a chest breath and the
  hiccup, then a belly breath and the rise. Its caption in the post says it is simulation mode. A live take replaces it
  the same way as the film.
Rollback: delete `video/`; the app does not depend on it.

## D24 · Fallback film: shots overlap their crossfades · 19 Dec 2026

- Each shot cross-fades into the next over 0.35 s. A shot used to end exactly on the cut, so the old picture was gone
  while the new one faded in, and every cut dipped to black. Every shot now runs 0.35 s past the next cut
  (`data-duration` + 0.35 in `video/index.tmpl`).
- The Settings shot starts 0.5 s earlier in the take (264.0 s) so its longer run still ends inside the take.
- `video/filem.json` holds the take length (`ambilan_tempoh`) and the fade length (`pudar`); `tests/video-film.test.ts`
  checks that each shot outlasts the next cue by the fade and stays inside the take.
Rollback: revert the template durations; the film renders as before, with the dips.

## D25 · Fallback film: shot edges come from measured screen changes · 19 Dec 2026

Supersedes the Settings part of D24.
- Shot edges were picked from `marks.json`, which drifts -0.6 to +0.7 s from the picture. The Settings shot started at
  264.0 s in the take while Settings only opens at 264.3 s, so its first frames showed the Start screen and then jumped.
- `node video/potong.mjs` now measures where the picture really changes in the take (ffmpeg scene score above 0.08 on a
  320 px copy) and writes the list to `video/filem.json` (`ambilan_potong`). Every shot keeps at least 0.1 s
  (`potong_jarak`) clear of each change, except events inside a shot that belong to it (`ambilan_dalam_syot`: the end
  panels of both levels). `tests/video-film.test.ts` checks this; on the D24 template it fails with 5 violations.
- Moved: Welcome starts at 1.65 s, Consent ends at 19.55 s (the Ready cue moves to 24.8 s), calibration at 34.85 s,
  Level 2 at 190.95 s, Settings at 264.45 s for 4.8 s, and the held Settings still fades in at 130.45 s.
- `node video/semak-potong.mjs` checks each render before it ships: a contact sheet per cut, the window's mean
  brightness across every cut stays between its two ends (plus or minus 3), and no dark frame in the whole film.
- A new take (J2b) means measuring again before choosing shot edges.
Rollback: revert the template values; the D24 film comes back, with the Start flash before Settings.

## D26 · README head for judges, and a tag for 0.1.0 · 19 Dec 2026

- The quick test heading is now "Judging quick start" (anchor `#judging-quick-start`), so a judge scanning the top of
  the README finds it by name. The steps are unchanged.
- The link row under the title now links the deck PDF with its slide count. `tests/readme-head.test.ts` checks the
  heading sits in the first 60 lines, the deck link sits in the first 25 lines and matches `deck/JANA.json` (file and
  slide count), and every in-page anchor points at a heading.
- The video link joins that row once the video has a public URL (J2b). A link to a simulation film that will be
  replaced would send judges to the wrong cut.
- The changelog names 0.1.0, which had no tag. Tag `v0.1.0` now points at `34fa981`, the commit the 0.1.0 zip was built
  from (`docs/MEASUREMENTS.md`, Windows builds).
Rollback: revert the README lines and delete the test; `git push --delete origin v0.1.0` removes the tag.

## D27 · Ready ignores packets that carry one trace only · 21 Dec 2026

- Real SDK output often carries the chest trace without the belly one. In the 180 s file tape, 1164 of 3977 metrics
  packets have chest samples and no belly samples, and 1077 have neither. Ready cleared its belly buffer on every such
  packet, so "Belly wave" never reached 10 s and Start calibration stayed disabled on SDK data. Simulated input always
  sends both traces, so no test saw it.
- Now an empty packet changes nothing. A trace counts as missing once its newest sample is older than `flatWindowS`
  (2 s). "Waistline missing" can therefore show up to 2 s later than before when the belly trace stops after flowing.
- Test: SDK-shaped packets (chest only, then neither) pass Ready. Red on the old code.
- Shipped as version 1.0.1 with a new Windows zip, so the final live demo runs on the fixed Ready gate.
Rollback: revert `src/core/ready.ts` `track()` and the two tests.

## D28 · Demo film from my own clip (variant B) · 21 Dec 2026

- The film is built in `video/b/`, apart from the simulated fallback film in `video/`, so the fallback stays
  reproducible and the two never share shot lists. Layout: my clip chin to waist on the left, the real app replaying
  that clip's SDK tape on the right, the two traces the game reads below them, the provenance label fixed for the whole
  film, then the close card with the game sentence.
- The SDK ran at 0.47 x real time on the build machine, so a file-mode tape's `at` falls minutes behind the clip. The
  film replays the tape on the clip's own clock (`at = lead + ts - from`, `video/b/retime.mjs`). That is what "replayed
  at 1x" means on the label: the clip plays at normal speed and the game reads each sample at the second it was filmed.
  The game's own delay stays in the picture.
- Clip and game share one clock: `video/record.mjs` writes `sesi`, the second in the take where the session clock
  started, from the wall clock of the take's first frame.
- The waves under the panels are drawn from the same tape (SVG paths, scrolled at the clip speed), not cropped from the
  app's small strip, so they stay sharp at 1080p.
- Shot edges keep 0.1 s off every measured screen change, as in D25, now done by `video/b/plan.mjs`.
- One command: `bash video/b.sh <clip> <tape> <work> [label]`. The SDK tape is made first, once per clip, with
  `scripts/file-session.mjs`. A rehearsal on a stock clip (another person, so it never leaves the build machine) ran
  every step; its label said so.
Rollback: delete `video/b/`, `video/b.sh`, `video/mark.mjs`, `tests/video-b.test.ts`; `video/assets.mjs` and
`video/record.mjs` keep working for the fallback take.

## D29 · Recording-day note: one self-contained note, with the key step in pictures · 22 Dec 2026

Supersedes the take order and the two-note setup in D21.
- The first-try session and the recording session are now one: `docs/SETUP-K3-BM.md` covers unzip, camera permission, key,
  takes and the log. The log lives in memory, so the note asks for Export log before the app is closed.
- The note opens with what to do when the app or the camera does not start. Export log stays disabled until a session has
  begun, so the note also gives the fallback: a screenshot.
- Saving the key is shown as three pictures (`docs/media/k3-*.png`), taken from the real app in simulation with a dummy
  key by `scripts/kit-k3-shots.mjs`. The ring is drawn for the picture only.
- Order in Level 1: four chest breaths first (the fish hiccups and stays low), then belly breaths to the end. The film
  needs that contrast.
- `scripts/kit-pdf.mjs` resolves pictures relative to the note and fails when one is missing.
Rollback: revert the note and the two scripts; the app is not touched.

## D30 · One individual entrant, no third-party body readings, and a new owner clip · 22 Dec 2026

- The README byline reads "Aiman Malib, solo founder of Sasa Teguh". Two names split by a dot could be read as two
  entrants, and the challenge accepts individual entries only. `tests/readme-head.test.ts` checks the wording.
- `docs/MEASUREMENTS.md` no longer carries breathing results from the presenter in stock clip S1 (the H1 row, the trace
  value range, the talking count). The presenter is not part of this project, so readings of their body do not belong in
  its results. System measurements from the same runs stay: delay (H2), network (H5), files (H6), run lengths (H7) and packet counts.
  The clip could not answer H1 anyway, because the presenter talks throughout. The credit for the clip stays.
- `docs/CONSENT.md` now says "AI services: none" in a section of its own. The README links to that document.
- The first request for an owner clip was closed by mistake: an automatic check accepted a 14.7 s video that was too
  short to measure. A new request replaces it: one clip of about three and a half minutes with chest and belly breaths
  in turn. The check now looks at length and framing before H1 is run.
- That clip has no audio pacer, so H4 is "not measured" instead of pending on it.
Rollback: revert the text and the test; the app is not touched.

## D31 · README and post say Insights is not used; the consent document has the detail · 22 Dec 2026

The README and the post state one plain fact: Buntal never calls `requestInsight`, so the SDK's Insights feature never
runs. The reason (Insights needs cardio metrics that Buntal never requests) and the full network, storage and retention
notes stay in `docs/CONSENT.md`, so the detail lives in one place.
Rollback: remove the README sentence; the app is not touched.

## D32 · Full post text and a cover taken from the app · 22 Dec 2026

- `docs/hantar/POST.md` now has the full text under the six template headings. The fields that depend on the final
  recording (`[[...]]`, `YOUTUBE_URL`, `COVER_IMAGE_URL`) stay as marked slots until those facts exist. The Demo paragraph,
  the picture caption and the demo footage paragraph must match the recording that is really used.
- `docs/media/cover.png` (1000x420) is the real welcome screen, captured by `scripts/cover.mjs`. Controls and small print
  are hidden and the title is set larger for the picture only. Nothing is drawn that the app does not draw.
- `tests/post.test.ts` checks the headings, the tags, the cover size and the SDK options quoted in the post.
Rollback: revert the post, the script, the picture and the test; the app is not touched.

## D33 · Dependencies stay pinned until judging ends · 22 Dec 2026

Dependabot opened four version bumps (typescript, @types/node, vitest, cross-env). All four are major versions of build
and test tools, and the app does not ship them. Taking them days before the deadline adds risk and gives the judges
nothing. The four pull requests are closed unmerged and `open-pull-requests-limit` is 0, so no new version bumps open.
The SDK ignore rule from D5 stays.
Rollback: set the limit back to 5 after judging; Dependabot then opens fresh pull requests.

## D34 · Firefly Bend on the chest wave alone, and a lost wave is a named pause · 25 Dec 2026

Before this, the engine gave a frame only when both waves had arrived, and Ready opened only on a flowing belly wave. A
player whose waist was out of the picture had no way into the game except the simulator.
- Ready: the chest flows, the belly is missing for `ready.chestOnlyOfferSeconds` (12) and the picture is valid. Then the
  screen says why Belly mode is off and offers Firefly Bend. The offer goes away when the belly is back.
- Engine: `setChestOnly`. Frames come from the chest alone, `s = z(chest) x engine.chestOnlyGain` (2, because two waves
  add up to about twice one), and there is no lead, lift or belly value. A test holds the two-wave output to a digest
  taken before this change.
- Firefly Bend goes on with the chest if the belly leaves mid-round, and stays on the chest until that round ends. Belly
  stops with a reason and a button to Firefly Bend. No chest wave stops either level, and the round clock waits.
- The card and its JSON carry `chestOnly`, with no belly count and no belly line, also when the belly was seen for part
  of the round.
- A trace still counts as missing only after the times in `ready` (2 s without movement, then 3 s). No frames arrive
  while a wave is absent, so the clock is already still. If samples arrive but are flat, those seconds do run.
- Simulator: `BUNTAL_SIM_FAULT=belly-hidden`, then X and Z hide or show the belly and the chest.
Still four metrics. This has run in the simulator and on synthetic tapes, not on a real person.
Rollback: revert this commit; Ready then waits for the belly wave again.

## D35 · A level that never gets a frame also pauses with a reason · 25 Dec 2026

The end-to-end test for D34 failed twice in CI and passed on a slower machine. The cause was in the app, not in the
test: `FramePlayer` measured silence from the last frame that arrived, so a level that started without a belly wave had
nothing to measure from. It stood still and named no reason. The fast machine hid the belly before the first packet.
- The wait (`ui.stalledInputS`, 1.5 s) now counts from the start of the level, or from the last frame if one came.
  A restarted level also gets its full wait instead of using a time from the round before.
- `tests/frame-player.test.ts` covers both. The end-to-end test hides the belly before Belly starts, so it no longer
  depends on machine speed; the loss in the middle of play is still tested after it.
Rollback: revert this commit.

## D36 · G1 was not measured at tag time; both levels stay on the menu · 25 Dec 2026

G1 not measured at tag time; both levels stay on the menu; calibration decides per player. The gate asks whether chest
and belly breaths separate on a real person, and no recording of me could answer it before the code is frozen for 1.1.0.
Not measured is not the same as failed.
- A player whose two kinds of breath do not separate in calibration is sent to Firefly Bend, and one whose waist is out
  of the picture is offered it (D34). Nobody is held in Level 1 by this decision.
- If a recording arrives after the tag, H1 is reported in the text (README, post, `docs/MEASUREMENTS.md`), pass or fail,
  with the counts. The app does not change after the tag.
Rollback: move Level 1 behind a setting before the tag.

## D37 · The variant-B film and the H1 script take a new clip without new code · 25 Dec 2026

After the tag only documents and `video/` may change, so a late clip must need settings only. This extends D28.
- `video/b/papan.json` holds the defaults. What belongs to one clip (seconds, crop, shots, label, take settings, H1
  counts) goes in a JSON file outside the repo, the fourth argument of `video/b.sh`. A key the defaults do not have stops
  the run. The crop has no default, because a wrong one could show my face; a box outside the picture stops the run too.
- Landscape and upright clips both work. The box is read in the pixels a player shows, after the phone's rotation.
- The take follows what the clip allows: calibration when both waves flow, Firefly Bend on the chest wave when the waist
  is out of the picture, Level 2 after Level 1. Shots and voice lines that need something the take lacks are left out.
  The H1 sentence exists only when the counts are in the clip file.
- The second half now has the consent screen, Settings, the metrics code quoted from this checkout, and a terminal with
  recorded output of `npm ci` and `npm run sim`. The recording label stays for every second of clip and game; the two
  drawn cards cover it.
- A shot edge no longer lets a sliver of the neighbouring screen in: any screen change within 0.8 s inside an edge is cut
  off. Voice lines move later when the one before is still talking.
- `video/record.mjs` waits for the first captured frame before it plays the take, and counts every mark from that frame.
  In rehearsal on a busy machine ffmpeg needed 30 s to open the screen, and every shot pointed 30 s past its picture.
  Two captures at once also fell behind: one take lost its last 55 s and showed a screen 5 s late. The capture is now
  lighter and is stopped only after it has written the last mark, a short or late take is refused, and `video/b.sh` records once more by itself.
- `video/b/mula.mjs` replays the tape through the game's own gate and calibration for every start second, so the start of
  the clip is chosen from a table and not by trial takes.
- `scripts/g1-analyse.mjs --segments <file>` reads the clip's own order (quiet, chest, belly, chest, belly) and prints
  right and total breaths per kind with the median belly share. Without the file the layout in `config/game.json` stands.
Rollback: revert this commit; D28 describes the kit before it.

## D38 · A blocked device check is a warning, and Ready names the SDK's error · 25 Dec 2026

Supersedes the part of D11 where `blocked` stops the screen. `scripts/live-fake-camera.mjs` ran the live path for the first
time, with my own clip from 15 December as Chromium's fake camera, and it hit two faults in the app.
- The device check opens a camera of its own from the main process, while play uses the camera the window opens. The two
  can disagree, and one "input unavailable" ended live play with nothing to press but the simulator. Ready now shows the
  SDK's reason, says the camera is still off, and offers "Open the camera anyway". The camera opens only on that press.
- The SDK then stopped with error 14 (frame rate too low). Ready blamed another app using the camera. The levels already
  named causes from `ui.halt.causeByCode`; Ready and calibration now use the same table (`src/core/halt.ts`) and offer Try
  again. In calibration the Redo button used to restart a run that could never count a breath.
- The live round is not proven: this server cannot feed the SDK fast enough (`docs/MEASUREMENTS.md`, H3). Changing the
  frame times to hide that would test something other than the app, so it was not done.
- One try with a 75% picture inside a border brought nothing back that was lost, so the app adds no border.
- The end-to-end tests replace the check's answer and use the simulator's fault key: no SDK, no camera, no network in CI.
Rollback: revert this commit; a blocked check then ends live play again.

## D39 · The fallback film shows real signals from my own short clip · 25 Dec 2026

The contest asks for a video that shows the SDK and its signals in action, and the fallback film was a simulation from end to
end. This changes the film of D23 to D25; the variant-B film (D37) still replaces it when a longer clip arrives.
- From 0:12 to 0:25 the film shows my own clip of 15 December beside the real app replaying the SDK tape of that clip.
  Clip, app and wave strip share the clip's clock. The strip draws `upperTrace`, `lowerTrace` and `face.talking` as they came
  from the SDK. Buntal drifts a little, then the talking signal pauses the game while I speak.
- The clip lasts 14.7 seconds. Calibration needs six breaths, so the take opens Firefly Bend straight from Ready, and the
  film says that on screen. It is labelled as a file-mode recording and gives no breathing rate and no accuracy number.
- The picture is cut below the chin and the clip has no sound. The crop box, the clip, the tape and the drawn waves stay out of
  the repo; `video/nyata.mjs` builds the three working files from them and refuses a take that missed the clip's start.
- The metrics code and the terminal lines are drawn from the same source as in the variant-B film, and a test keeps the
  template equal to it. The film is now 148 seconds; the simulator's own talking shot is gone, since the real one shows it.
- `video/b.sh` and `video/nyata.mjs` build the app before they record, so an old build cannot be in the film.
Rollback: revert this commit and render again; the simulation-only film comes back.

## D40 · The simulation also runs in a browser page · 25 Dec 2026

The desktop app stays the entry and the only place with a camera. `docs/play` lets someone try the game from a link, on a
phone too, before they clone anything.
- `npm run build:web` builds the app's own renderer from `src/web/main.ts`. Two things differ: a stand-in for the preload
  bridge, and hold buttons that send the simulator's own keys. The rules, screens and languages are the same source.
- The live input, the SDK and the recorder are swapped for a stub at build time (`scripts/web-build.mjs`), so their code is
  not in the page. A unit test searches the built files for camera, screen-recording and SDK calls.
- Controls that need the desktop app (key, camera, video file, recorder, log export, card file) are left out, and the page
  says it is the simulation. The label stays up on every screen. The consent list is shown as what the desktop app says.
- The built files (`*.min.*`, one line each) are committed, because GitHub Pages serves the `docs` folder. A unit test builds them again and compares
  every byte, so a source change without `npm run build:web` fails. `docs/.nojekyll` keeps Pages from processing the folder.
- Addresses and page texts for the social card are in `config/web.json`.
- Hold buttons let go when the page loses focus. Sound starts on the first tap, since phone browsers allow it only there.
Rollback: delete `docs/play`, `docs/.nojekyll`, `src/web`, `scripts/web-build.mjs` and the README line.

## D41 · The post says what exists today · 25 Dec 2026

`docs/hantar/POST.md` is now complete, with no slot left. It describes the 148 second film of D39: my own clip from
15 December in file mode from 0:12 to 0:25, and simulation for the rest. The first row of the results table says "not
measured yet" for chest against belly on a real person.
- The picture in the text is still the simulation, and its caption says so.
- The Demo section links the browser simulation (D40). That address answers once GitHub Pages is on.
- `tests/post.test.ts` fails on a leftover slot, on a run count or delay that differs from `docs/MEASUREMENTS.md`, and on a
  picture or page that is not in the repo.
- If a guided clip arrives, only the footage text and the measured rows change.
Rollback: revert this commit; the earlier draft with open slots comes back.

## D42 · README pictures come from the app as it is, and a breath out counts once · 25 Dec 2026

The top of the README now links the 148 second film. A test keeps the link and the length equal to the post and the film file.
- `scripts/readme-shots.mjs` takes the five README pictures from the app in simulation and builds the logo. Its breaths are
  timed on the signal, not the clock, so a busy machine gives the same pictures. Settings: `config/readme-shots.json`.
- The logo is now the app's own header mark on a tile, not a letter. This replaces the logo line of the README decision of 18 December.
  Replaces: the "house monogram" note in the P4a record.
- Taking the pictures showed a fault: Firefly Bend counted a new breath each time the current stopped and started at the
  end of one breath out. Six simulated breaths came out as 9 to 16. The level now counts again only after the next breath in.
  Distance, bounces and the current are unchanged.
  The film was recorded before this, so its Firefly Bend end panel shows the old count for about four seconds.
- The Limits section said Level 2 was the main mode. Since D36 both levels are on the menu, so the line now says that.
Rollback: revert this commit; the older pictures, the letter logo and the old count come back.

## D43 · The deck says what is measured today · 25 Dec 2026

The deck was built on 18 December, before the live path, the real clip and the browser simulation. It is built again from
`deck/kandungan.json`, now 12 slides.
- "Level 2 is the main mode" is gone: both levels are on the menu (D36). The slide that said both levels play from the live
  camera now says what has run: the simulator to the end, and the live path by script.
- A new slide gives the sample counts of my own 15 December clip, and says the clip gives no accuracy number.
- The run count is 9. The tide card picture is from Level 2, and its caption said Level 1; the captions now name the simulator.
- The cover links the film the post embeds. The browser simulation gets its link on a slide once its address answers.
- `tests/deck.test.ts` fails when the PDF is not the one built from the text, or when a figure differs from
  `docs/MEASUREMENTS.md`.
Rollback: revert this commit; the 11 slide deck comes back.

## D44 · Version 1.1.0 is the build the judges get · 25 Dec 2026

- 1.1.0 holds everything since 1.0.1: Firefly Bend on the chest wave alone (D34), named pauses, the two Ready faults (D38),
  the browser simulation (D40) and one count per breath out (D42).
- The tag `v1.1.0` is made from a commit that passed `npm ci && npm test` in a fresh clone. The Windows zip is built from
  the tag. After the tag only `docs/`, `README.md`, `deck/` and `video/` change, so the app in the repo and in the zip stay the same.
- The checksum can only be known after the build, so it lands in the README and `docs/MEASUREMENTS.md` one commit after the tag.
- The GitHub release `v1.1.0` is not a draft; it becomes visible with the repository. The 1.0.0 draft release is deleted.
  It was never public, and its zip lacks the Ready fix. The tags `v1.0.0` and `v1.0.1` stay.
- The setup notes name the new zip and its dates, and say what to press when Ready offers the two new buttons.
- `tests/release.test.ts` fails when package, lock file, changelog, README zip name or checksum disagree.
Replaces: the 1.0.0 draft release in D21.
Rollback: delete the release and the tag, set the version back to 1.0.1.

## D45 · The post says what other entries do, from their own posts · 25 Dec 2026

The gallery was read again before handing in: 139 posts with the tag `presagechallenge` since 9 December, full text, found
through two list pages that do not return the same posts.
- The post said "Two other entries this round also read both waves". That was wrong. More than ten posts list both the
  chest and the abdomen wave. Most draw them, pick the clearer one or blend them.
- Two posts compare the waves with each other: CareBridge (a balance ratio on a chart) and Breath Map (a belly share, and a
  breathing game with a star for a belly-led breath). In their public code both use fixed limits. The difference the
  post claims is now against those two only: Buntal sets the line for each player, and says so when it cannot.
- This replaces the gallery note in D18, "None plays a game from the split". Breath Map, posted on 22 December, does.
- README and deck said the belly instruction is "the most common there is" and that most people cannot tell. There is no
  source for either, so both now say what the post says: very common, and hard to tell from the inside.
Rollback: revert this commit and build the deck again.

## D46 · The post and the README open with what is measured · 27 Dec 2026

The result table in the post began with "not measured yet", so the first thing a reader met was the gap.
- First row now: the SDK returns both waves from one camera, on my own 15 December clip (run 5: 337 chest and 327 belly samples
  from 441 frames). The row on chest against belly stays, word for word as open, at the end of the table. It says why:
  the clip is 14.7 seconds, too short to calibrate on. The README table has the same order.
- The Demo section names what is missing exactly: a full round played at a live webcam is not in the video. That replaces
  "None of it is a live webcam session".
- A new paragraph says what the live path has done: two runs by script with the same clip as the camera (runs 7 and 8 in
  `docs/MEASUREMENTS.md`), both ended by SDK error 14. It is not called a live session.
- No number is new. All of them were in `docs/MEASUREMENTS.md` already. App, tests and deck do not change.
Rollback: revert this commit.

## D47 · A moving picture of the real SDK output comes first · 27 Dec 2026

The first picture in the post was the simulation. The real SDK output was only inside the video and in the numbers.
- `docs/media/sdk-clip.gif` is now the first picture in the post, and it sits above the result table in the README. It shows
  my own clip of 15 December beside the app, with the chest wave, the belly wave and the talking signal from run 5.
- It is cut from the demo video, 13.1 s to 24.8 s, at 640 px and 12 frames a second. The cut leaves out the fades at both
  ends, where the label "Simulation" shows over the clip. The label for the clip is on screen in every frame, and the
  picture is cropped below my face.
- It is file mode, and the label and caption say so. No new SDK run and no new number.
Rollback: delete the file and the picture with its caption in the post and the README.

## D48 · The deck links the public repository and the browser simulation · 28 Dec 2026

The repository and the simulation page are public now, so the deck can link them. The slide count and every number stay the same.
- The cover and "What's next" link https://github.com/aimanmalib/buntal.
- "Try it without a camera" links the simulation page, for a judge who does not want to install anything.
- No clip of a guided session and no live laptop session arrived before the cut-off, so chest against belly on a real body
  stays "not measured yet" in the post, the README and the deck.
Rollback: revert this commit and build the deck again.

## D49 · Three sentences say exactly what the video and the controls do · 28 Dec 2026

A last read against the video and the app found three places where the text could be read as more than what happens.
- Demo: the post now says where the video shows the SDK options in code (2:03: four metrics requested, telemetry off). The
  sentence that a full round at a live webcam is not in the video stays.
- Deletion: the video says "One button deletes everything". The post now says what that button removes, which is the settings and
  the saved key, not files the player saved.
- Hands free: a player presses a few buttons before a round starts, not only Start. Post, README and deck now say so.
- Text only. No new number, and the app, the tests and the video do not change.
Rollback: revert this commit and build the deck again.

## D50 · The tide card picture comes from a full round · 28 Dec 2026

The old picture of the tide card came from a 28 second round that began after a rest. It said 2 of 2 belly breaths beside
4 breaths out, so a reader could not match the two numbers.
- `docs/media/card.jpg` is now the end of a full 2 minute Level 2 round in the simulator: belly key held 2 s, let go 3 s, with
  no rest between Level 1 and Level 2. The key was pressed 24 times. The card says 24 of 24 belly breaths, 24 slow breaths
  out, and 12 breaths a minute at the start and at the end.
- It was taken with `scripts/readme-shots.mjs` in a temporary copy with `roundSeconds` 120, `breath` 2000 / 3000,
  `maxBreaths` 40, `waitMs` 600000, and Level 1 breathing on until its end panel. The committed script and config stay as
  tagged in v1.1.0, so running them unchanged makes the short round again.
- The picture does not hide the cause. In the simulator, a rest of about 5 seconds or more before a round makes the count
  miss the first one or two breaths. That is now in the README under Limits. The app is not changed after the tag.
- The demo video still shows short rounds. It is not rendered again.
Rollback: revert this commit and build the deck again.
