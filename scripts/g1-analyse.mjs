// G1 / H1 / H4 (PRD 3): scores how well chest-led and belly-led breaths separate on the guided clip.
// Usage:
//   node scripts/g1-analyse.mjs --tape tape.jsonl [--offset 0] [--json]
//   node scripts/g1-analyse.mjs --video clip.mov --out tape.jsonl [--offset 0] [--key-file .env]   (one real SDK run)
// --offset = seconds into the clip where the first guide beep sounds. Segment windows and thresholds: config/game.json `g1`.
// Prints a Markdown block for docs/MEASUREMENTS.md, or the full report with --json. Exit 0 on any verdict, 2 on bad input.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadTs, repoRoot } from './lib/load-ts.mjs';

const { values: a } = parseArgs({
  options: {
    tape: { type: 'string' }, video: { type: 'string' }, out: { type: 'string' }, offset: { type: 'string', default: '0' },
    fps: { type: 'string', default: '30' }, 'key-file': { type: 'string' }, json: { type: 'boolean', default: false },
  },
});
const usage = 'usage: node scripts/g1-analyse.mjs --tape <tape.jsonl> | --video <clip> --out <tape.jsonl> [--offset s] [--json]';
const offset = Number(a.offset);
if ((!a.tape && !(a.video && a.out)) || !Number.isFinite(offset)) {
  console.error(usage);
  process.exit(2);
}

let tapePath = a.tape;
if (a.video) {
  const args = [join(repoRoot, 'scripts', 'file-session.mjs'), '--video', a.video, '--out', a.out, '--fps', a.fps, '--note', 'guided clip'];
  if (a['key-file']) args.push('--key-file', a['key-file']);
  const run = spawnSync(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  if (run.status !== 0) {
    console.error(`file session failed (exit ${run.status}); see output above`);
    process.exit(1);
  }
  console.error(`file session: ${run.stdout.trim()}`);
  tapePath = a.out;
}
if (!existsSync(tapePath)) {
  console.error(`no tape at ${tapePath}`);
  process.exit(2);
}

const { parseTape } = await loadTs('src/core/tape.ts');
const { analyseG1 } = await loadTs('src/core/g1.ts');
const { events } = parseTape(readFileSync(tapePath, 'utf8'));
const r = analyseG1(events, offset);

if (a.json) {
  console.log(JSON.stringify(r, null, 2));
  process.exit(0);
}
const f = (x, d = 3) => (x === null || x === undefined ? '—' : x.toFixed(d));
const sd = (s) => `${f(s.mean)} (SD ${f(s.sd)}, n ${s.n})`;
console.log(`Verdict: **${r.verdict}**${r.reasons.length ? ` (${r.reasons.join('; ')})` : ''}

| Measure | Value |
|---|---|
| beep offset | ${offset} s |
| breaths found / overlapping talking | ${r.breaths.total} / ${r.breaths.talking} |
| clean breaths in chest / belly segment | ${r.breaths.chestSegment} / ${r.breaths.bellySegment} |
| calibration (first ${r.calibration.total} breaths) | ${r.calibration.pass ? 'pass' : `not passed: ${r.calibration.failure}`}, theta ${f(r.calibration.theta)}, ${r.calibration.correct} of ${r.calibration.total} correct |
| belly share, chest test breaths | ${sd(r.test.chest)} |
| belly share, belly test breaths | ${sd(r.test.belly)} |
| difference of means | ${f(r.test.difference)} |
| accuracy (n ${r.test.n}) | ${f(r.test.accuracy, 2)} |
| AUC | ${f(r.test.auc, 2)} |
| H4 stable rate readings vs ${r.h4.pacer}/min pacer | n ${r.h4.n}, mean abs error ${f(r.h4.meanAbsError, 2)}, median ${f(r.h4.medianAbsError, 2)} |`);
