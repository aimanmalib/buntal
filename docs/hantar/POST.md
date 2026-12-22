---
title: "Buntal: a pufferfish that only puffs up when you breathe with your belly"
published: false
tags: devchallenge, presagechallenge, gamedev, a11y
cover_image: COVER_IMAGE_URL
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09).*

## What I Built

Buntal is the Malay word for pufferfish. It is also a small desktop game with one rule: the fish puffs up and rises only when you breathe in with your belly. Breathe in with your chest and he hiccups and stays where he is.

"Breathe into your belly" must be the most repeated breathing instruction there is, and almost nobody can tell whether they are doing it. An app plays an animation and hopes. A microphone hears air, not which part of you moved. I wanted something that could see the difference and would not be polite about it.

Most breathing games read how fast or how deep you breathe. Buntal reads where the breath goes. The SmartSpectra SDK returns two breathing waves from one ordinary webcam, one for the chest and one for the abdomen, and the whole game sits on the gap between them.

There are two levels. In Level 1 a belly breath lifts Buntal toward the glowing plankton and a chest breath gets a hiccup. Level 2, "Firefly Bend", is a river in a mangrove estuary at dusk, the kind of place in Malaysia where you take a small boat out at night to watch fireflies. The current only flows while you breathe out, so a long slow breath out carries him further than a sharp one.

![A chest breath makes Buntal hiccup and stay down, then a belly breath lifts him toward the plankton](https://raw.githubusercontent.com/aimanmalib/buntal/main/docs/media/hook.gif)

*My own breathing, read by the SmartSpectra SDK: chest breaths first, then belly breaths.*

## Demo

{% embed YOUTUBE_URL %}

This is my own breathing. I filmed myself on my phone doing chest breaths and then belly breaths, ran that file through the SmartSpectra SDK in file mode, and the game plays the SDK output back at normal speed next to the footage. The label on screen says so. It is real SDK output from a real person, but it is not a live webcam session, and I would rather say that here than leave you to work it out.

You can also try it with no camera and no API key. Clone the repo, run `npm ci` and `npm run sim`, then hold B for a belly breath and C for a chest breath. The README has a five minute test for judges and a Windows build.

## Code

{% embed https://github.com/aimanmalib/buntal %}

MIT licensed. It is an Electron app in TypeScript with one runtime dependency, the SmartSpectra Node SDK 3.5.0. The camera path follows the Electron pattern in Presage's Node docs: `useMediaStream` in the renderer and `bindSmartSpectraIpc` in the main process. The font is Figtree by Erik Kennedy. The estuary is drawn on a canvas and the sound is made with WebAudio, so there are no art or audio packs to credit. The full credits are at the bottom of the README.

## How It Responds to Human Signals

| SmartSpectra signal | What happens in the game |
|---|---|
| Chest wave (`breathing.upperTrace`) | Compared with the belly wave on every breath. A chest-led breath gives a hiccup and almost no lift. |
| Belly wave (`breathing.lowerTrace`) | A belly-led breath lifts Buntal. The lift follows the wave while you are still breathing in. |
| Breathing rate (`breathing.rate`) | Shown only when the SDK marks the reading `stable`. Otherwise a dash. I would rather show nothing than a number I cannot stand behind. |
| Talking (`face.talking`) | Play pauses while you talk, so speech never counts as a breath. |

Those four are all Buntal asks the SDK for:

```ts
requestedMetrics: metricCodes(cfg.sdk.requestedMetrics, metricType), // chest, belly, rate, talking
enableTelemetry: false,
enableAccumulatedOutput: false,
```

In a camera session nothing but your breathing moves the fish. The keyboard only works the menus. For each breath (trough, peak, trough) the engine measures how far the belly moved and how far the chest moved, and works out the belly share. A short calibration asks for three chest breaths and three belly breaths and puts the line between them for your body, your shirt and your chair. If the two kinds do not separate well enough, the game says so and sends you to Level 2, which only needs to know when you are breathing out. Every threshold is in `config/game.json`.

What has been measured, with the method for each in `docs/MEASUREMENTS.md`:

- Chest against belly on a real person: on my own recording, [[n]] of [[N]] breaths landed on the right side of the line after a calibration of three and three. The belly share was [[x]] on belly breaths and [[y]] on chest breaths.
- The game's own delay, from the belly wave rising to the fish rising: median 500 ms, p90 633 ms over 11 breaths.
- During a session the SDK contacted one host, `cont-api.physiology.presagetech.com`, on port 443, and nothing else.
- Building it took 4 real SDK runs, 8.1 minutes of video in total. Everything else ran on recorded signal tapes and a keyboard simulator, which kept the iteration off the API credits.

What has not been measured: a live webcam session on Windows, the full camera-to-screen delay (the build server has no GPU and ran the SDK at 0.47 × real time, so it could only measure the game's own share), and anything on macOS.

## Prize Categories

**Best Game or Interactive Experience.** The live signal is the only controller. Your belly lifts the fish and your chest does not, and the screen tells you which was which on every breath. What makes it fun is the hiccup: a wrong breath is funny instead of a failure, so the natural thing to do is try again. Level 2 asks for the opposite skill, one long breath out, so the two levels play differently with the same body. A round ends on a tide card that counts your belly-led breaths out of all your breaths.

**Best Accessibility or Wellbeing Use.** Who it is for: anyone who wants a three minute break that is also belly breathing practice, and people who cannot hold a controller. Once Start is pressed, the whole round is played with breath alone. The need it addresses: practice that can tell you whether you did the thing, with nothing to wear. How I tried to make it usable and respectful: every menu works from the keyboard, focus is always visible, there is a reduced motion setting, contrast is 4.5:1 or better, every sound has a caption, and every screen is in English and Malay. There is no timer that hurries you, and the pace never asks for fewer than 6 breaths a minute. It keeps no video unless you turn the recorder on.

## Consent and Data Handling

Before the camera turns on, Buntal shows a consent screen that lists what the camera sees, what Buntal reads, where the processing happens and what leaves the computer. Nothing starts until you press "Turn on camera". Esc or Stop turns the camera off from any screen.

**What is measured:** a chest-movement wave, an abdomen-movement wave, breathing rate and a yes or no talking flag. Buntal does not request pulse, HRV, expressions or any other signal. The list is fixed in code and a unit test fails if anything else is added.

**Where it runs:** the SDK processes camera frames on your computer. Buntal never saves or uploads video from a normal session. Presage's Telemetry and Privacy docs say the SDK sends no raw frames and no measured vitals.

**SDK telemetry and network:** telemetry is off in code (`enableTelemetry: false`) and there is no switch that turns it on. In the measured sessions the SDK contacted only `cont-api.physiology.presagetech.com` over HTTPS, to check the API key and usage. It checks during the session too, so if the network drops the level stops and says why.

**Optional SDK services:** none. Buntal never calls `requestInsight`, and the SDK's Insights feature needs cardio metrics that Buntal never requests, so no insight snapshot is made.

**Storage and retention:** Buntal saves nothing during a session. Calibration lives in memory and is gone when you close the app. Settings and the API key (encrypted with Electron safeStorage) stay in the app profile. Save card, Export log and the demo recorder write only when you choose, to your own folders. None of them holds video of you except the recorder, which is off by default and shows a red REC marker while it runs. The SDK writes small text log files (under 1 KB in the measured runs) to the system temp folder. Their names include the computer name and user name. They hold no video, images or measurements.

**Deletion:** Settings › Delete everything removes your settings and saved key. Cards, logs and recordings are ordinary files you can delete. The SDK's temp logs can be deleted from the temp folder.

**Sharing:** none. No account, no analytics, no crash reporting.

**The demo footage:** the person in the video is me. I recorded it for this entry. The raw recording is not in the repository.

Buntal is a game. It does not diagnose, treat or give health advice. The full version of this section is in `docs/CONSENT.md`.
