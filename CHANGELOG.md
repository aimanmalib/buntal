# Changelog

All notable changes to Buntal. Dates are UTC.

## 1.1.0 · 2026-12-25

- Firefly Bend can be played on the chest wave alone. When the camera cannot see the belly, Ready says why Belly mode is
  off and offers Firefly Bend; the tide card says belly breaths were not counted.
- A wave lost mid-round is a pause with its name. The round clock stops until the wave is back.
- A level that starts while its wave is already missing says so too. Before, it stood still without a reason.
- Simulator: `BUNTAL_SIM_FAULT=belly-hidden` starts without a belly wave.
- When the device check says this computer is blocked, Ready warns and offers "Open the camera anyway". Before, live play
  ended there.
- An SDK error on Ready or in calibration names its cause and offers Try again. Before, every error on Ready was blamed on
  another app using the camera.
- The simulation also runs in a browser (`docs/play`, `npm run build:web`), with hold buttons for phones. That page has no
  camera, SDK, key or recorder code in it.
- Firefly Bend counts one slow breath out per breath. Before, the end of a breath out could stop and start the current, and
  the end panel and tide card counted each restart (9 to 16 for 6 breaths in the simulator).
- `scripts/live-fake-camera.mjs` runs the live path with a recorded clip as the camera.
- Windows x64 zip 1.1.0, attached to the GitHub release.

## 1.0.1 · 2026-12-21

- Ready no longer resets the belly clock when an SDK packet carries the chest trace only, or no trace. On real SDK
  output "Belly wave" can now reach 10 s, so Start calibration unlocks (D27).
- Windows x64 zip 1.0.1.

## 1.0.0 · 2026-12-18

- Windows x64 zip 1.0.0.
- Consent and data section (`docs/CONSENT.md`) written from measured network and file runs.
- Consent screen text now says the SDK checks the key and usage, and that the SDK writes small text logs to the temp folder.
- README with a judge quick test, measured results and limits.
- Community files: contributing guide, code of conduct, security policy, issue and pull request templates.

## 0.1.0 · 2026-12-18

- First Windows x64 zip for a real-laptop try.
- Breath engine (chest and belly share per breath), calibration, Level 1 "Belly" and Level 2 "Firefly Bend".
- Four inputs: live camera, video file, tape replay and keyboard simulator.
- Welcome, consent, framing, calibration, tide card and Settings screens in English and Malay.
- Mangrove estuary in three parallax layers, synthesised sound with captions, high contrast and reduced motion.
- Demo recorder (off by default), Export log, Delete everything.
- An input that ends mid-round stops the level and names the cause.
