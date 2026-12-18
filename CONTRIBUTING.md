# Contributing

Thanks for looking. Buntal is a small game, so the rules are short.

## Set up

```bash
npm ci
npm run sim     # play with the keyboard simulator, no camera or key
npm test        # banned-claims gate, TypeScript check, unit tests
npm run gate    # adds the build and the end-to-end tests (Playwright drives Electron)
```

The end-to-end tests need a display. On Linux without one, run them under `xvfb-run -a`.

## Rules for changes

- **No health claims.** Buntal is a game. `npm test` fails on words like diagnosis or therapy in the app text, README
  and post (`config/banned-words.json`).
- **Values live in config.** Thresholds, timings and lists go in `config/game.json`, not in code.
- **Text lives in `lang/`.** Add every new string to both `lang/en.json` and `lang/ms.json`. A test checks that the keys match.
- **Four metrics only.** Do not request cardio or any other SDK metric, do not call `requestInsight`, and keep
  telemetry off. A unit test enforces this.
- **No personal data in the repo.** Tapes and videos of real people stay out of git. Fixtures are synthetic
  (`scripts/make-sim.mjs`).
- **Small files.** Keep source files under 800 lines. Record design decisions in `docs/02-DECISIONS.md` with a rollback.
- Every bug fix comes with a test that fails without the fix.

## Pull requests

Describe what changed and how you tested it. Screenshots help for anything on screen. Run `npm test` before you open it.
