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
