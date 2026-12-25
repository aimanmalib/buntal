// G1 / H1 / H4 (PRD 3): scores how well chest-led and belly-led breaths separate on the guided clip.
// Usage:
//   node scripts/g1-analyse.mjs --tape tape.jsonl [--offset 0] [--json]
//   node scripts/g1-analyse.mjs --video clip.mov --out tape.jsonl [--offset 0] [--key-file .env]   (one real SDK run)
//   ... [--segments segments.json]   the clip's own order, e.g. 20 s quiet, 8 chest, 10 belly, 8 chest, 10 belly:
//       { "segments": [{ "kind": "quiet", "fromS": 0, "toS": 20 }, { "kind": "chest", "fromS": 20, "toS": 60 }, ...] }
//       kinds: quiet, chest, belly, paced; times are seconds into the clip (plus --offset). Read off the clip's frames.
// --offset = seconds into the clip where the first guide beep sounds. Default windows and all thresholds: config/game.json `g1`.
// Prints a Markdown block for docs/MEASUREMENTS.md, or the full report with --json. Exit 0 on any verdict, 2 on bad input.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadTs, repoRoot } from './lib/load-ts.mjs';

const { values: a } = parseArgs({
  options: {
    tape: { type: 'string' }, video: { type: 'string' }, out: { type: 'string' }, offset: { type: 'string', default: '0' },
    fps: { type: 'string', default: '30' }, 'key-file': { type: 'string' }, json: { type: 'boolean', default: false }, segments: { type: 'string' },
  },
});
const usage = 'usage: node scripts/g1-analyse.mjs --tape <tape.jsonl> | --video <clip> --out <tape.jsonl> [--offset s] [--segments file.json] [--json]';
const offset = Number(a.offset);
if ((!a.tape && !(a.video && a.out)) || !Number.isFinite(offset)) {
  console.error(usage);
  process.exit(2);
}
const { analyseG1, parseLayout } = await loadTs('src/core/g1.ts');
// Read before the SDK run, so a mistake in the file does not cost a run.
let layout;
if (a.segments) {
  try {
    layout = parseLayout(JSON.parse(readFileSync(a.segments, 'utf8')));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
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
const { events } = parseTape(readFileSync(tapePath, 'utf8'));
const r = analyseG1(events, offset, undefined, undefined, layout);

if (a.json) {
  console.log(JSON.stringify(r, null, 2));
  process.exit(0);
}
const f = (x, d = 3) => (x === null || x === undefined ? '—' : x.toFixed(d));
const named = (s) => `${s.right} of ${s.total}, median belly share ${f(s.medianShare)}`;
const sd = (s) => `${f(s.mean)} (SD ${f(s.sd)}, n ${s.n})`;
console.log(`Verdict: **${r.verdict}**${r.reasons.length ? ` (${r.reasons.join('; ')})` : ''}

| Measure | Value |
|---|---|
| beep offset | ${offset} s |
| breaths found / overlapping talking | ${r.breaths.total} / ${r.breaths.talking} |
| clean breaths in chest / belly segment | ${r.breaths.chestSegment} / ${r.breaths.bellySegment} |
| calibration (first ${r.calibration.total} breaths) | ${r.calibration.pass ? 'pass' : `not passed: ${r.calibration.failure}`}, theta ${f(r.calibration.theta)}, ${r.calibration.correct} of ${r.calibration.total} correct |
| chest test breaths named correctly | ${named(r.score.chest)} |
| belly test breaths named correctly | ${named(r.score.belly)} |
| belly share, chest test breaths | ${sd(r.test.chest)} |
| belly share, belly test breaths | ${sd(r.test.belly)} |
| difference of means | ${f(r.test.difference)} |
| accuracy (n ${r.test.n}) | ${f(r.test.accuracy, 2)} |
| AUC | ${f(r.test.auc, 2)} |
${layout && !layout.paced ? '| H4 | no paced segment in this clip |' : `| H4 stable rate readings vs ${r.h4.pacer}/min pacer | n ${r.h4.n}, mean abs error ${f(r.h4.meanAbsError, 2)}, median ${f(r.h4.medianAbsError, 2)} |`}`);
