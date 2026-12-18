// Renders fixtures/sim-schedules.json into fixtures/sim-<name>.jsonl (synthetic tapes, safe to commit).
// Usage: node scripts/make-sim.mjs        (tests fail when a committed fixture differs from this output)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadTs, repoRoot } from './lib/load-ts.mjs';

const { scheduleToTape } = await loadTs('src/input/sim.ts');
const cfg = JSON.parse(readFileSync(join(repoRoot, 'config', 'game.json'), 'utf8'));
const { schedules } = JSON.parse(readFileSync(join(repoRoot, 'fixtures', 'sim-schedules.json'), 'utf8'));
for (const s of schedules) {
  const file = join('fixtures', `sim-${s.name}.jsonl`);
  const text = scheduleToTape(cfg.sim, s, cfg.engine.rateStableMinConfidence);
  writeFileSync(join(repoRoot, file), text);
  console.log(`${file}: ${text.split('\n').length - 2} events`);
}
