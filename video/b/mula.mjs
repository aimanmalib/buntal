// Helps choose klip.dari: replays the tape through the game's own Ready gate, engine and calibration for every whole
// start second, the way the take would, and prints where calibration opens in the clip and what it says.
//   node video/b/mula.mjs <tape.jsonl> [last start second, default 60]
// The app decides at the player's pace; the take presses Enter `jeda` seconds after Ready passes (video/b/take.json).
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTs } from '../../scripts/lib/load-ts.mjs';
import { retime } from './retime.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const { BreathEngine } = await loadTs('src/core/breath.ts');
const { ReadyGate } = await loadTs('src/core/ready.ts');
const { CalibrationRun } = await loadTs('src/core/calib-run.ts');
const { parseTape } = await loadTs('src/core/tape.ts');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const cfg = read(join(root, 'config', 'game.json'));
const lead = read(join(here, 'papan.json')).pita.lead_ms;
const jeda = read(join(here, 'take.json')).steps.find((s) => s.first).first[0].steps[0].wait + 300;

const { events } = parseTape(readFileSync(process.argv[2], 'utf8'));
const last = Number(process.argv[3] ?? 60);
const endS = Math.max(...events.map((e) => e.ts ?? 0)) / 1e6;
for (let from = 0; from <= last; from++) {
  const engine = new BreathEngine(cfg);
  const gate = new ReadyGate(cfg.ready);
  let run = null;
  let passedAt = null;
  let opened = null;
  let nowUs = null;
  let line = 'Ready never passes';
  for (const e of retime(events, from, endS, lead)) {
    const ready = gate.push(e);
    const out = e.k === 'metrics' ? engine.push(e) : null;
    nowUs = out?.frames.at(-1)?.t ?? nowUs;
    if (ready.passed && passedAt === null) passedAt = e.at;
    const clip = ((e.at - lead) / 1000 + from).toFixed(1);
    if (passedAt !== null && !run && e.at >= passedAt + jeda) {
      run = new CalibrationRun(cfg.calibration);
      opened = clip;
      line = `calibration opens at clip ${opened} s, not finished`;
      continue;
    }
    if (!run || !out) continue;
    const p = run.push(out.breaths, nowUs, e.at);
    if (p.phase !== 'done') continue;
    const r = p.result;
    line = `calibration opens at clip ${opened} s, done at ${clip} s: ${r.pass ? 'PASS' : r.failure}, difference ${r.difference.toFixed(2)}`;
    break;
  }
  console.log(`dari ${from}: ${line}`);
}
