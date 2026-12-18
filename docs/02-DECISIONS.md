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
