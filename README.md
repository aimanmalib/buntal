<p align="center"><img src="brand/logo-512.png" width="112" height="112" alt="Buntal"></p>

<h1 align="center">Buntal</h1>

<p align="center"><img src="https://img.shields.io/badge/license-MIT-12261F" alt="License MIT"> <img src="https://img.shields.io/badge/SmartSpectra%20SDK-3.5.0-E8A23A" alt="SmartSpectra SDK 3.5.0"> <img src="https://img.shields.io/badge/Electron-45-12261F" alt="Electron 45"></p>

<p align="center"><b>A pufferfish that only puffs up when you breathe with your belly</b> · <i>Ikan buntal yang kembung hanya bila kau bernafas dengan perut</i><br>
<a href="https://youtu.be/Y41pw8I2V7o">▶︎ Video, 148 s</a> · <a href="#judging-quick-start">Try the demo without a camera</a> · <a href="docs/deck.pdf">Deck (PDF, 12 slides)</a> · <a href="#run-it">Run it</a> · <a href="#limits">Limits</a> · <a href="#bahasa-melayu">Bahasa Melayu</a><br>
Built in Malaysia by <a href="https://aimanmalib.com">Aiman Malib</a>, solo founder of <a href="https://sasateguh.com">Sasa Teguh</a></p>

Built for the Join the Presage SmartSpectra SDK Challenge: Round Two! $3,000 in Prizes Across 10 Winners.

<p align="center">The game adds about 0.5 s between a belly breath and the fish rising, and the SDK talks to one Presage host only.</p>

<p align="center"><img src="docs/media/welcome.jpg" width="820" alt="Buntal's welcome screen: the pufferfish in a mangrove estuary at dusk, with a Start button"></p>

## What it is

"Breathe into your belly" is a very common breathing instruction, and it is hard to tell from the inside whether you are
doing it. A breathing app plays an animation and hopes. A chest strap measures one place. A microphone hears air, not
which part of you moved.

The SmartSpectra SDK gives two separate breathing waves from one ordinary webcam: one for the chest and one for the
abdomen. Buntal turns the gap between them into a game. Buntal the pufferfish lives in a Malaysian mangrove estuary at
dusk. When you breathe in with your belly, he puffs up and rises to the glowing plankton. When you breathe in with
your chest, he hiccups and stays down. Level 2, "Firefly Bend", is a river: the current only flows while you breathe
out, and a long slow breath out carries Buntal further than a sharp one.

After a few button presses to start, each round is hands free. Every menu works from the keyboard alone. The app runs in English or
Malay, with a switch on every screen.

<p align="center"><img src="docs/media/belly.jpg" width="410" alt="Level 1: a belly breath lifts Buntal toward the plankton; the chest and belly waves are drawn in the bottom right"> <img src="docs/media/hiccup.jpg" width="410" alt="Level 1: a chest breath makes Buntal hiccup instead of rising"></p>

## How it reads your breathing

| Signal from the SDK | What Buntal does with it |
|---|---|
| `breathing.upperTrace` (chest wave) | Compared with the belly wave on every breath. A chest-led breath gives a hiccup and almost no lift. |
| `breathing.lowerTrace` (belly wave) | A belly-led breath lifts Buntal. The lift follows the belly wave as you breathe in. If it is missing, Belly mode is off and Firefly Bend plays on the chest wave alone. |
| `breathing.rate` | Shown only when the SDK marks the reading `stable`. Otherwise a dash. |
| `face.talking` | Talking pauses play, so speech never counts as a breath. |

Buntal asks the SDK for those four metrics and nothing else, with telemetry and accumulated output off:

```ts
requestedMetrics: metricCodes(cfg.sdk.requestedMetrics, metricType), // chest, belly, rate, talking
enableTelemetry: false,
enableAccumulatedOutput: false,
```

The engine (`src/core/breath.ts`) smooths both waves, removes their slow drift, and splits the signal into breaths
(trough, peak, trough). For each breath it compares how far the belly moved with how far the chest moved: the belly
share. A short calibration asks for three chest breaths and three belly breaths and sets the line between them. If
the two kinds do not separate well enough, the game says so honestly and sends you to Level 2, which only needs to
know when you breathe out. Every threshold lives in `config/game.json`.

## Judging quick start

[Try the simulation in your browser](https://aimanmalib.github.io/buntal/play/): hold buttons instead of a camera, on a phone or a laptop.

No camera and no API key needed. This shows the main claim in under five minutes.

```bash
git clone https://github.com/aimanmalib/buntal.git
cd buntal
npm ci
npm run sim
```

Then, in the app:

1. Press Enter on Start, then Enter on "Continue with the camera off", then Enter when Ready says go.
2. Calibration: hold **C** for about 2 s, let go for 3 s, four times (chest breaths). Then do the same with **B**
   (belly breaths). When it says the breaths separate, press Enter.
3. Level 1: hold **B** and Buntal puffs up and rises. Hold **C** and he hiccups and stays down. Hold **T** to talk and
   play pauses.
4. The round ends on a tide card with belly-led breaths n of N. Enter goes to Level 2. Let go of every key to breathe
   out and watch the current carry him.

Rounds are 3 minutes (Level 1) and 2 minutes (Level 2). For a shorter look, set `BUNTAL_ROUND_S=40` before
`npm run sim` (on Windows: `npx cross-env BUNTAL_ROUND_S=40 npm run sim`).

<p align="center"><img src="docs/media/river.jpg" width="410" alt="Level 2 Firefly Bend: breathing out moves the river current"> <img src="docs/media/card.jpg" width="410" alt="The tide card at the end of a round, with the chest and belly waves of the last minute"></p>

## Run it

**Windows (x64):** download `buntal-win-x64-1.1.0.zip` from the
[v1.1.0 release](https://github.com/aimanmalib/buntal/releases/tag/v1.1.0), unzip it and run `Buntal.exe`. The build is not
signed, so SmartScreen asks once: More info, then Run anyway. SHA-256 of the zip:
`88f6a7c9c9a9f8b240011af54d9f06ce8581b5b2e75b1c9d4089b92718ccd0df`

**From source (Windows, macOS, Linux):** Node 20 or newer, then:

```bash
npm ci
npm start        # live camera
npm run sim      # keyboard simulator, no camera
```

**API key:** the live camera needs a free SmartSpectra key. Register at
https://physiology.presagetech.com/auth/register, then paste the key on the framing screen or in Settings. It is
stored with Electron `safeStorage`. For development you can set `SMARTSPECTRA_API_KEY` instead.

**Sit so your waist is in the picture.** The belly wave needs the abdomen in view. Tilt the laptop screen back and sit
about a metre away. The framing screen tells you when the belly wave is missing, and after 12
seconds offers Firefly Bend on your chest wave alone. To see that without a camera, set
`BUNTAL_SIM_FAULT=belly-hidden` before `npm run sim`.

**Other inputs:** Settings › Play › "Play from a video file" runs a recorded clip through the SDK. `BUNTAL_INPUT=tape`
with `BUNTAL_TAPE=fixtures/sim-session.jsonl` replays a recorded signal tape without the SDK.

**Demo recorder:** Settings › Play. Off by default. When on, a red REC marker shows and the app window is saved to
`Videos/Buntal/` with the signal tape beside it.

## Consent and data

The camera turns on only after a consent screen. Telemetry is off in code with no switch. Buntal saves nothing
unless you choose to: a tide card, a log export or a demo recording. In my measured runs the SDK contacted one host,
`cont-api.physiology.presagetech.com`, to check the key and usage, and left small text logs in the temp folder.
Buntal never calls `requestInsight`, so the SDK's Insights feature never runs. The full section, with what is
measured, kept and deleted, is in [the consent document](docs/CONSENT.md).

## Results and tests

Every number here comes from [the measurements file](docs/MEASUREMENTS.md), which says how each was measured.

<p align="center"><img src="docs/media/sdk-clip.gif" width="640" alt="My own clip beside the app: the chest wave, the belly wave and the talking flag come from the SmartSpectra SDK"><br>
<i>Real SDK output from my own clip of 15 December, in file mode. The game pauses because I am talking.</i></p>

| What | Result |
|---|---|
| My own 14.7 s clip through the SDK in file mode (run 5) | 337 chest and 327 belly samples from 441 frames, 0 errors. Too short to calibrate, so it gives no accuracy number |
| Delay the game adds, belly wave rising to fish rising (H2) | median 500 ms, p90 633 ms, 11 breaths. Target was 1.0 s or less |
| Hosts contacted during a session (H5) | one: `cont-api.physiology.presagetech.com`, port 443 |
| Files left on the computer (H6) | SDK text logs of 348 to 540 bytes in temp, an empty SDK cache folder. Buntal writes nothing during a session |
| Real SDK runs while building (H7) | 9 runs, 8.9 minutes of video. Everything else ran on recorded tapes and the simulator |
| Live path run by a script, with a recorded clip as the camera (H3) | both waves reach the app; the build server is too slow, so the SDK stops after about 10 s with error 14 and the app says why |
| Stability on my Windows laptop (H3) | pending: needs my first Windows session log |
| Belly and chest separate on a real person (H1) | pending: needs my guided clip |

Tests:

- `npm test` runs the banned-claims gate (no health claims in the app text, README or post), the TypeScript check and
  the unit tests. The unit tests cover the breath engine on synthetic chest-only, belly-only, mixed, noisy, gapped and
  talking waves, the chest wave alone, calibration, both levels, the SDK options (a test fails if anything beyond the four metrics is
  requested or telemetry is turned on), key storage, the log export (no key, no images) and colour contrast at 4.5:1.
- `npm run gate` adds the build and end-to-end tests with Playwright driving the real Electron app in simulation:
  every screen by keyboard alone, both levels to their end panel, the recorder writing a playable video, an input that
  ends mid-round or before it, a blocked device check, a belly or chest wave that goes missing, and no sideways overflow at the smallest window (1024 × 640).
  The browser simulation is played with its hold buttons in Chromium and in WebKit as an iPhone 13. Those need
  `npx playwright install chromium-headless-shell webkit` once.

## Judging criteria

| Criterion | Where to look |
|---|---|
| Use of Underlying Technology | Two separate SDK waves decide the game, not one. Talking pauses play. Rate shows only when `stable`. Telemetry off, four metrics only. See "How it reads your breathing" and `src/input/sdk-options.ts` |
| Usability and User Experience | Hands free after a few key presses. Keyboard only menus, visible focus, reduced motion, high contrast, sound captions, English and Malay. Honest calibration result with Redo |
| Originality and Creativity | A game built on the gap between the chest and belly waves, in a Malaysian mangrove estuary with fireflies, drawn and voiced in code |

## Limits

- **H1 is not measured on a real person yet.** The engine passes on synthetic waves. Whether chest and belly separate
  well enough on a real body through a laptop camera is the open question. Both levels are on the menu, and when your
  calibration does not separate the two, the game says so and sends you to Level 2.
- **The full delay on a laptop is not measured yet.** The build server has no GPU and ran the SDK at 0.47 × real time,
  so it only measured the game's own share of the delay.
- **The live camera on Windows is not proven yet.** The app inside the Windows zip has booted and run the simulator on
  Linux only; the first session on my Windows laptop is next. A script has run the live path on Linux with a recorded
  clip as the camera. Chest and belly waves arrived, but the server gave the SDK only about 9 readings a second, so it
  stopped with error 14 before calibration. No round has been played live yet.
- **Belly mode needs your waist in the picture.** If the camera sees only your chest, Belly is off and Firefly Bend plays
  on the chest wave alone. Belly breaths are then not counted. So far this has run in the simulator only.
- **The breath count can miss the first one or two breaths after a rest.** In the simulator, a pause of about 5 seconds
  or more before a round lowered the count by one or two. Steady breathing counted correctly, give or take the breath
  still in progress.
- **The two tide cards in the video come from the build before 1.1.0.** Its Level 2 card counts 10 breaths out for 6
  breaths, a fault fixed in 1.1.0 (see [CHANGELOG.md](CHANGELOG.md)). Its Level 1 card misses breaths after a rest, as above.
- macOS is untested. The Windows build is unsigned.
- The SDK needs the network for its key and usage check during a session. If the network drops, the level stops and
  says why.
- Buntal is a game. It does not diagnose, treat or give health advice.

## Project layout

```
src/core/      breath engine, calibration, both levels, tide card, session log (pure TypeScript, unit tested)
src/input/     live camera, video file, tape replay, keyboard simulator; SDK options
src/main/      Electron main: key store, recorder, log export, card save
src/renderer/  screens (DOM), estuary (canvas), sound (WebAudio)
src/web/       the browser simulation: the same screens, hold buttons, no camera code
config/        game.json (every threshold and timing), banned-words.json
lang/          en.json, ms.json
scripts/       measurement scripts (H1, H2, H3, H5), Windows build, README pictures, banned-claims gate
docs/          decisions, measurements, consent; docs/play is the built browser simulation
```

## Credits

- [Presage SmartSpectra SDK](https://github.com/Presage-Security/SmartSpectra) (`@smartspectra/node-sdk` 3.5.0). The
  live camera path follows the Electron pattern in Presage's Node docs: `useMediaStream` in the renderer and
  `bindSmartSpectraIpc` in the main process.
- [Electron](https://www.electronjs.org/), [electron-builder](https://www.electron.build/),
  [esbuild](https://esbuild.github.io/), [TypeScript](https://www.typescriptlang.org/),
  [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/).
- [Figtree](https://github.com/erikdkennedy/figtree) by Erik Kennedy, SIL Open Font License 1.1 (licence in
  `assets/fonts/`).
- Stock clip for development runs: "Deep Belly Breathing for Relaxation" by Brain Education TV, CC BY 3.0, via
  Wikimedia Commons. Processed locally, not included in this repository.

Design decisions and their rollbacks are in [docs/02-DECISIONS.md](docs/02-DECISIONS.md).

## Bahasa Melayu

Buntal ialah permainan desktop kecil. Ikan buntal kembung dan naik hanya bila kau bernafas dengan perut, dibaca dari
kamera web melalui SmartSpectra SDK. Nafas dada membuatnya sedu dan ia tidak naik. Tahap 2 "Firefly Bend": arus sungai
bergerak hanya semasa kau menghembus. App ini dalam bahasa Inggeris dan Melayu, dengan togol di setiap skrin.

Cuba tanpa kamera: `npm ci` kemudian `npm run sim`. Tahan B untuk nafas perut, C untuk nafas dada, T untuk bercakap.
Kamera dihidupkan hanya selepas skrin persetujuan, telemetri dimatikan dalam kod, dan tiada apa disimpan melainkan kau
memilih untuk menyimpannya. Buntal ialah permainan. Ia tidak mendiagnosis, merawat atau memberi nasihat kesihatan.

## License

MIT. See [LICENSE](LICENSE).
