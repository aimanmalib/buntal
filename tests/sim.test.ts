import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import { parseTape, summarizeTape, type MetricsEvent } from '../src/core/tape';
import { createSimSource, keysFrom, scheduleToTape, type SimSchedule } from '../src/input/sim';
import schedules from '../fixtures/sim-schedules.json';

const fixture = (name: string) => readFileSync(new URL(`../fixtures/sim-${name}.jsonl`, import.meta.url), 'utf8');
const all = schedules.schedules as SimSchedule[];
const stableMin = config.engine.rateStableMinConfidence;

function range(events: ReturnType<typeof parseTape>['events'], key: 'upper' | 'lower') {
  const v = events.filter((e): e is MetricsEvent => e.k === 'metrics').flatMap((e) => e[key].map((s) => s.v));
  return Math.max(...v) - Math.min(...v);
}

describe('committed sim fixtures', () => {
  it.each(all.map((s) => s.name))('fixtures/sim-%s.jsonl matches scripts/make-sim.mjs output', (name) => {
    const s = all.find((x) => x.name === name)!;
    expect(fixture(name)).toBe(scheduleToTape(config.sim, s, stableMin));
  });

  it('belly breaths move the lower trace far more than the upper; chest breaths the reverse', () => {
    const belly = parseTape(fixture('belly')).events;
    const chest = parseTape(fixture('chest')).events;
    expect(range(belly, 'lower')).toBeGreaterThan(3 * range(belly, 'upper'));
    expect(range(chest, 'upper')).toBeGreaterThan(3 * range(chest, 'lower'));
  });

  it('carries the same event shape as a real SDK tape, ending complete', () => {
    const { header, events } = parseTape(fixture('session'));
    expect(header.source).toBe('sim');
    const s = summarizeTape(events);
    expect(s.ended).toBe('complete');
    expect(s.upper).toBe(s.lower);
    expect(s.stableRate).toBeGreaterThan(0);
    expect(s.validation).toEqual({ 0: 1 });
    const talked = events.some((e) => e.k === 'metrics' && e.talking.some((t) => t.d));
    expect(talked).toBe(true);
  });

  it('reports about 6 breaths per minute, stable only after enough breaths', () => {
    const rates = parseTape(fixture('belly')).events.flatMap((e) => (e.k === 'metrics' ? e.rate : []));
    expect(rates[0].stable).toBe(false);
    const stable = rates.filter((r) => r.stable);
    expect(stable.length).toBeGreaterThan(0);
    for (const r of stable) expect(r.v).toBeCloseTo(6, 5);
  });
});

describe('createSimSource', () => {
  it('gives the same samples whether time advances in small or large steps', () => {
    const a = createSimSource(config.sim, { seed: 5, stableMinConfidence: stableMin });
    const b = createSimSource(config.sim, { seed: 5, stableMinConfidence: stableMin });
    const small = Array.from({ length: 300 }, () => a.step(10, keysFrom('B'))).flat();
    const big = b.step(3000, keysFrom('B'));
    expect(small).toEqual(big);
    expect(a.elapsedMs()).toBeCloseTo(3000, 6);
  });

  it('marks talking only while T is held', () => {
    const src = createSimSource(config.sim, { seed: 1, stableMinConfidence: stableMin });
    const quiet = src.step(1000, keysFrom('')).filter((e): e is MetricsEvent => e.k === 'metrics');
    const talk = src.step(1000, keysFrom('T')).filter((e): e is MetricsEvent => e.k === 'metrics');
    expect(quiet.flatMap((e) => e.talking).every((t) => !t.d)).toBe(true);
    expect(talk.flatMap((e) => e.talking).every((t) => t.d)).toBe(true);
  });
});
