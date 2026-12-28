---
title: "Buntal: a pufferfish that only puffs up when you breathe with your belly"
published: false
tags: devchallenge, presagechallenge, gamedev, a11y
cover_image: https://raw.githubusercontent.com/aimanmalib/buntal/main/docs/media/cover.png
ai_disclosure_level: fully_autonomous
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09).*

## What I Built

Buntal is the Malay word for pufferfish. It is also a small desktop game with one rule: the fish puffs up and rises only when you breathe in with your belly. Breathe in with your chest and he hiccups and stays where he is.

"Breathe into your belly" is a very common breathing instruction, and it is hard to tell from the inside whether you are doing it. A microphone hears air, not which part of you moved. The SmartSpectra SDK returns two breathing waves from one ordinary webcam, one for the chest and one for the abdomen. Buntal plays on the gap between them.

There are two levels. In Level 1 a belly breath lifts Buntal toward the glowing plankton and a chest breath gets a hiccup. Level 2, "Firefly Bend", is a river in a Malaysian mangrove estuary at dusk. The current only flows while you breathe out, so a long slow breath out carries him further than a sharp one.

![My own clip beside the app: the chest wave, the belly wave and the talking flag come from the SmartSpectra SDK](https://raw.githubusercontent.com/aimanmalib/buntal/main/docs/media/sdk-clip.gif)

*Real SDK output from my own clip of 15 December, in file mode. The game pauses because I am talking.*

![A chest breath makes Buntal hiccup and stay down, then a belly breath lifts him toward the plankton](https://raw.githubusercontent.com/aimanmalib/buntal/main/docs/media/hook.gif)

*Simulation: the C and B keys stand in for a chest breath and a belly breath.*

| Question | Measured result |
|---|---|
| Does the SDK return both waves from one camera? | yes, on my own 15 December clip: 337 chest samples and 327 belly samples from 441 frames |
| How much delay does the game add, belly wave to fish? | median 500 ms, p90 633 ms, 11 breaths |
| Who does the SDK talk to during a session? | one host, `cont-api.physiology.presagetech.com`, port 443 |
| How many real SDK runs did building it take? | 9 runs, 8.9 minutes of video. The rest ran on recorded tapes and a simulator |
| Do chest and belly breaths separate on a real person? | not measured yet. That clip is 14.7 seconds, too short to calibrate on |

The pass line for the last row is 80% of breaths on the right side and a belly share gap of 0.10. I committed it on 18 December (`63eae3a`), before any recording for that test existed. The method for every row is in `docs/MEASUREMENTS.md`.

Other entries this round read both waves too, and some compare them. CareBridge charts the balance between them, and Breath Map has a breathing game that gives a star when the belly leads. Buntal does one thing differently from those two: it sets the line between the two for each player, makes that line the rule of Level 1, and says so when your breaths do not separate.

## Demo

{% embed https://youtu.be/Y41pw8I2V7o %}

Two kinds of footage are in this video, and each is labelled on screen. From 0:12 to 0:25 you see my own clip from 15 December, processed by the SmartSpectra SDK in file mode, beside the app replaying the SDK's output. The chest wave, the belly wave and the talking signal there are real, and the game pauses because I am talking. That clip is under 15 seconds, too short for calibration, so it gives no accuracy number. At 2:03 the video shows the SDK options in code: the four metrics requested, with telemetry off.

The rest is simulation mode: the C and B keys stand in for a chest breath and a belly breath, and the label on screen says so the whole time. A full round played at a live webcam is not in this video. The two tide cards in the video come from the build before 1.1.0: its Level 2 card counts 10 breaths out for 6 breaths, a fault fixed in 1.1.0 (see the changelog), and its Level 1 card misses breaths after a rest (see Limits in the README).

The live camera path has run end to end by script, with that same clip as the camera. The SDK in the app window returned both waves, 60 packets in 10.7 seconds and then 75 in 9.5, before it stopped with error 14 because the build server could not keep the frame rate up. Both runs are in `docs/MEASUREMENTS.md`.

You can also try it with no camera and no API key. [Play the simulation in your browser](https://aimanmalib.github.io/buntal/play/), on a phone or a laptop, with hold buttons for the two breaths. Or clone the repo, run `npm ci` and `npm run sim`, then hold B for a belly breath and C for a chest breath. The README has a five minute test for judges and a Windows build.

## Code

{% embed https://github.com/aimanmalib/buntal %}

MIT licensed. It is an Electron app in TypeScript with one runtime dependency, the SmartSpectra Node SDK 3.5.0. The camera path follows the Electron pattern in Presage's Node docs: `useMediaStream` in the renderer and `bindSmartSpectraIpc` in the main process. The font is Figtree by Erik Kennedy. The estuary is drawn on a canvas and the sound is made with WebAudio.

## How It Responds to Human Signals

| SmartSpectra signal | What happens in the game |
|---|---|
| Chest wave (`breathing.upperTrace`) | Compared with the belly wave on every breath. A chest-led breath gives a hiccup and almost no lift. |
| Belly wave (`breathing.lowerTrace`) | A belly-led breath lifts Buntal while you are still breathing in. |
| Belly wave missing | Level 1 is off. Firefly Bend plays on the chest wave alone and counts no belly breaths. |
| Breathing rate (`breathing.rate`) | Shown only when the SDK marks the reading `stable`. Otherwise a dash. |
| Talking (`face.talking`) | Play pauses while you talk, so speech never counts as a breath. |

Those four metrics are all Buntal asks the SDK for:

```ts
requestedMetrics: metricCodes(cfg.sdk.requestedMetrics, metricType), // chest, belly, rate, talking
enableTelemetry: false,
enableAccumulatedOutput: false,
```

In a camera session nothing but your breathing moves the fish. The keyboard only works the menus. For each breath the engine measures how far the belly moved and how far the chest moved, and works out the belly share. A short calibration asks for three chest breaths and three belly breaths and puts the line between them for your body, your shirt and your chair. If the two kinds do not separate well enough, the game says so and sends you to Level 2, which only needs to know when you are breathing out.

**What went wrong:**

- The framing screen could not pass on real SDK data. In a 180 second test, 1164 of 3977 packets carried the chest wave without the belly wave, and each one reset the belly check. The simulator always sent both, so no test saw it. Fixed in 1.0.1, with a test shaped like the real packets.
- The SDK's device check opens a camera of its own. On a machine where only the app's window had one, it answered "blocked" and the app stopped there. It is now a warning with a button to go on.
- When the SDK stopped with error 14 (frame rate too low), the framing screen blamed another app for using the camera. It now gives the real cause.
- The build server has no GPU and ran the SDK at 0.47 × real time, so it could only measure the game's own share of the delay.

What has not been measured: chest against belly on a real person, a live webcam session on Windows, the full camera-to-screen delay, and anything on macOS.

## Prize Categories

**Best Game or Interactive Experience.** The live signal is the only controller. Your belly lifts the fish and your chest does not, and the screen tells you which was which on every breath. A wrong breath gets a hiccup instead of a failure, so you just try again. Level 2 asks for the opposite skill, one long breath out. A round ends on a tide card that counts your belly-led breaths.

**Best Accessibility or Wellbeing Use.** It is for anyone who wants a short break that is also belly breathing practice, and for people who cannot hold a controller: after a few button presses to start, each round is played with breath alone. Every menu works from the keyboard, focus is always visible, there is a reduced motion setting, contrast is 4.5:1 or better, every sound has a caption, and every screen is in English and Malay. The pace never asks for fewer than 6 breaths a minute.

## Consent and Data Handling

Before the camera turns on, Buntal shows a consent screen that lists what the camera sees, what Buntal reads, where the processing happens and what leaves the computer. Nothing starts until you press "Turn on camera". Esc or Stop turns the camera off from any screen.

**What is measured:** a chest-movement wave, an abdomen-movement wave, breathing rate and a yes or no talking flag. No pulse, HRV or expressions. A unit test fails if anything else is added.

**Where it runs:** the SDK processes camera frames on your computer. Buntal never uploads video, and saves none from a normal session. Presage's Telemetry and Privacy docs say the SDK sends no raw frames and no measured vitals.

**SDK telemetry and network:** telemetry is off in code (`enableTelemetry: false`) and no switch turns it on. In the measured sessions the SDK contacted only the host in the table above, over HTTPS, to check the API key and usage. If the network drops, the level stops and says why.

**Optional SDK services:** none. Buntal never calls `requestInsight`, and the SDK's Insights feature needs cardio metrics that Buntal never requests, so no insight snapshot is made.

**Storage and retention:** calibration lives in memory and is gone when you close the app. Settings and the API key (encrypted with Electron safeStorage) stay in the app profile. Save card, Export log and the demo recorder write only when you choose, to your own folders. Only the recorder can hold video of you; it is off by default and shows a red REC marker. The SDK writes small text logs (under 1 KB in the measured runs) to the system temp folder. Their names include the computer and user name. They hold no video, images or measurements.

**Deletion:** Settings › Delete everything removes your settings and saved key. Cards, logs, recordings and the SDK's temp logs are ordinary files you can delete. In the video, "One button deletes everything" means this button: your settings and saved key, not files you saved.

**Sharing:** none. No account, no analytics, no crash reporting.

**The demo footage:** the person in the 15 December clip is me, and the picture is cropped below my face. The raw recording is not in the repository.

Buntal is a game. It does not diagnose, treat or give health advice. The full version of this section is in `docs/CONSENT.md`.
