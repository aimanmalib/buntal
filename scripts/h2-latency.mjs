// H2 (PRD 3): latency from a tape (file-mode run on this machine, or a live session from an exported log).
// Usage: node scripts/h2-latency.mjs --tape tape.jsonl [--json]
// Prints a Markdown table for docs/MEASUREMENTS.md: SDK stage on the wall clock, engine stage in signal time.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { loadTs } from './lib/load-ts.mjs';

const { values: a } = parseArgs({ options: { tape: { type: 'string' }, json: { type: 'boolean', default: false } } });
if (!a.tape) {
  console.error('usage: node scripts/h2-latency.mjs --tape <tape.jsonl> [--json]');
  process.exit(2);
}
const { parseTape } = await loadTs('src/core/tape.ts');
const { sdkStage, engineStage } = await loadTs('src/core/latency.ts');
const { header, events } = parseTape(readFileSync(a.tape, 'utf8'));
const r = { source: header.source, sdk: sdkStage(events), engine: engineStage(events) };
if (a.json) {
  console.log(JSON.stringify(r, null, 2));
  process.exit(0);
}
const ms = (x) => (x === null ? '—' : `${Math.round(x)} ms`);
const st = (s) => `${ms(s.median)} / ${ms(s.p90)} (n ${s.n})`;
console.log(`| Stage | Median / p90 |
|---|---|
| SDK: wall time between processed frames | ${st(r.sdk.frameIntervalMs)} |
| SDK: speed (content seconds per wall second) | ${r.sdk.speed ?? '—'} |
| SDK: packet lag behind the least-lagged packet | ${st(r.sdk.queueLagMs)} |
| SDK: first frame report to first trace sample | ${ms(r.sdk.firstSampleMs)} |
| Engine: raw belly mid-rise to filtered mid-rise (${r.engine.breaths} breaths) | ${st(r.engine.filterDelayMs)} |
| Engine: raw belly mid-rise to fish height mid-rise | ${st(r.engine.fishDelayMs)} |`);
