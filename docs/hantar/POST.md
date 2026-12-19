---
title: "Buntal: a pufferfish that only puffs up when you breathe with your belly"
published: false
tags: devchallenge, presagechallenge, gamedev, a11y
cover_image: COVER_IMAGE_URL
---

*This is a submission for the [Presage SmartSpectra SDK Challenge: Round Two](https://dev.to/challenges/presage-2026-12-09).*

## What I Built

Buntal is a small desktop game. A pufferfish puffs up and rises only when you breathe with your belly, read from an
ordinary webcam through the SmartSpectra SDK. Breathe with your chest and he hiccups and stays down.

"Breathe into your belly" is the most common breathing instruction there is, and most people cannot tell whether they
are doing it. SmartSpectra gives two separate breathing waves from one camera, one for the chest and one for the
abdomen. Buntal turns the gap between them into play. Level 2, "Firefly Bend", is a river in a Malaysian mangrove
estuary at dusk: the current only flows while you breathe out, so a long slow breath out carries him further.

![A chest breath makes Buntal hiccup and stay down, then a belly breath lifts him toward the plankton](https://raw.githubusercontent.com/aimanmalib/buntal/main/docs/media/hook.gif)

*Simulation mode: the C and B keys stand in for a chest breath and a belly breath.*

## Demo

{% embed YOUTUBE_URL %}

You can try it without a camera or an API key. Clone the repo, run `npm ci` and `npm run sim`, then hold B for a
belly breath and C for a chest breath. The README has a five minute judge test and a Windows build.

## Code

{% embed https://github.com/aimanmalib/buntal %}

## How It Responds to Human Signals

| SmartSpectra signal | What happens in the game |
|---|---|
| Chest wave (`breathing.upperTrace`) | Compared with the belly wave on every breath. A chest-led breath gives a hiccup and almost no lift. |
| Belly wave (`breathing.lowerTrace`) | A belly-led breath lifts Buntal toward the glowing plankton. The lift follows the wave as you breathe in. |
| Breathing rate (`breathing.rate`) | Shown only when the SDK marks it `stable`. Otherwise a dash. |
| Talking (`face.talking`) | Play pauses while you talk, so speech never counts as a breath. |

I ask the SDK for those four metrics and nothing else:

```ts
requestedMetrics: metricCodes(cfg.sdk.requestedMetrics, metricType), // chest, belly, rate, talking
enableTelemetry: false,
enableAccumulatedOutput: false,
```

For each breath (trough, peak, trough) the engine measures how far the belly moved and how far the chest moved, and
works out the belly share. A short calibration takes three chest breaths and three belly breaths and puts the line
between them. If the two kinds do not separate enough, the game says so and sends you to Level 2, which only needs to
know when you breathe out. Every threshold is in `config/game.json`.

What I measured so far (all in `docs/MEASUREMENTS.md`):

- The game's own delay, from the belly wave rising to the fish rising: median 500 ms, p90 633 ms over 11 breaths.
- During a session the SDK contacted one host, `cont-api.physiology.presagetech.com`, on port 443.
- I used 4 real SDK runs (8.1 minutes of video) while building. Everything else ran on recorded tapes and a keyboard
  simulator, so I did not burn credits on iteration.
- H1_RESULT: whether chest and belly separate on a real person through a laptop camera.

## Prize Categories

**Best Game or Interactive Experience.** The whole game is one honest rule: your belly lifts the fish, your chest
does not. You feel the difference in the first breath, and the hiccup makes a wrong breath funny instead of a failure.
Level 2 asks for the opposite skill, a long breath out, so the two levels play differently with the same body.

**Best Accessibility or Wellbeing Use.** It is for anyone who wants a three minute break that is also belly breathing
practice, and for people who cannot use a mouse, keyboard or controller: after Start it is played with breath alone.
Every menu works from the keyboard, focus is always visible, there is reduced motion, high contrast at 4.5:1 or more,
captions for every sound, and English and Malay on every screen. There is no timer that hurries you and the pace
never asks for fewer than 6 breaths a minute.

## Consent and Data Handling

Before the camera turns on, Buntal shows a consent screen that lists what it reads. Nothing starts until you press
"Turn on camera". Esc or Stop turns the camera off at any time.

**What is measured:** a chest-movement wave, an abdomen-movement wave, breathing rate and a yes or no talking flag.
Buntal does not request pulse, HRV, expressions or any other signal. A unit test fails if anything else is added.

**Where it runs:** the SDK processes frames on your computer. Buntal never saves or uploads video from a normal
session. Presage's Telemetry and Privacy docs say the SDK sends no raw frames or measured vitals.

**Network:** telemetry is off in code (`enableTelemetry: false`) and there is no switch for it. Buntal never calls
`requestInsight`, and the SDK's Insights feature needs cardio metrics it never requests, so no insight snapshot is made. In my
measured sessions the SDK contacted only `cont-api.physiology.presagetech.com` over HTTPS, to check the API key and
usage. It checks during the session too, so if the network drops the level stops and says why.

**Storage and retention:** Buntal saves nothing during a session. Calibration lives in memory. Settings and the API
key (encrypted with Electron safeStorage) stay in the app profile. Save card, Export log and the demo recorder only
write when you choose, to your own folders, with no video of you except in the recorder, which is off by default and
shows a red REC marker. The SDK writes small text log files (under 1 KB in my runs) to the system temp folder. Their
names include the computer name and user name. They hold no video, images or measurements.

**Deletion:** Settings › Delete everything removes your settings and saved key. Cards, logs and recordings are
ordinary files you can delete. The SDK's temp logs can be deleted from the temp folder.

**Sharing:** none. No account, no analytics, no crash reporting. It only measures the person who pressed Start.

Buntal is a game. It does not diagnose, treat or give health advice. The full version is in `docs/CONSENT.md`.
