# Buntal: design decisions

Each record is append-only. A record that replaces an earlier one carries a `Replaces: <ID>` line.

## D1 · No web-app starter (D257) · 12 Dec 2026

Buntal is an Electron desktop game with no hosted web surface: judges run it locally (Windows zip, or `npm start` on macOS/Linux)
or in keyboard-driven simulation mode without a camera or API key. The web-app starter kit is therefore not used; the app is
built from the official SmartSpectra Electron pattern (renderer owns the camera, main process binds the SDK over IPC).

## D2 · Internal planning notes stay out of git · 12 Dec 2026

The repository will be public. Planning notes and personal recordings are kept outside version control (`.gitignore`);
the public record of design choices is this file plus `docs/MEASUREMENTS.md` and `docs/CONSENT.md`.
