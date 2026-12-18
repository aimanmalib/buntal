import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BreathEngine, displayRate, type Breath, type Frame, type MetricsInput } from '../src/core/breath';
import { calibrate } from '../src/core/calib';
import { config } from '../src/core/config';
import { parseTape, type MetricsEvent } from '../src/core/tape';
import { waves, type WaveSpec } from './helpers/waves';

const BELLY = { periodS: 5, up: 1.5, low: 10 };
const CHEST = { periodS: 5, up: 10, low: 1.2 };
const MIXED = { periodS: 5, up: 6, low: 6 };

function run(input: MetricsInput[] | WaveSpec, engine = new BreathEngine()) {
  const packets = Array.isArray(input) ? input : waves(input);
  const frames: Frame[] = [];
  const breaths: Breath[] = [];
  for (const p of packets) {
    const out = engine.push(p);
    frames.push(...out.frames);
    breaths.push(...out.breaths);
  }
  return { frames, breaths, engine };
}
const only = (b: typeof BELLY, durationS = 60, extra: Partial<WaveSpec> = {}) =>
  run({ durationS, segments: [{ ...b, forS: durationS }], ...extra });
const shares = (bs: Breath[]) => bs.map((b) => b.share);

describe('breath segmentation and share (PRD 4.3 steps 1-4)', () => {
  it('belly-only breathing: one breath per period, share near 1', () => {
    const { breaths } = only(BELLY);
    expect(breaths.length).toBeGreaterThanOrEqual(9);
    breaths.forEach((b) => expect(Math.abs(b.durationS - BELLY.periodS)).toBeLessThan(1));
    shares(breaths).forEach((s) => expect(s).toBeGreaterThan(0.8));
  });

  it('chest-only breathing: share near 0', () => {
    const { breaths } = only(CHEST);
    expect(breaths.length).toBeGreaterThanOrEqual(9);
    shares(breaths).forEach((s) => expect(s).toBeLessThan(0.2));
  });

  it('mixed breathing: share near 0.5', () => {
    const { breaths } = only(MIXED);
    expect(breaths.length).toBeGreaterThanOrEqual(9);
    shares(breaths).forEach((s) => expect(Math.abs(s - 0.5)).toBeLessThan(0.1));
  });

  it('noisy belly breathing still segments and still reads as belly', () => {
    const { breaths } = only(BELLY, 60, { noise: 2, seed: 7 });
    expect(breaths.length).toBeGreaterThanOrEqual(8);
    expect(breaths.length).toBeLessThanOrEqual(13);
    const sorted = shares(breaths).sort();
    expect(sorted[sorted.length >> 1]).toBeGreaterThan(0.65);
  });

  it('a gap longer than gapMaxS is flagged once and no breath spans it', () => {
    const gap: [number, number] = [30, 33];
    const { frames, breaths } = only(BELLY, 70, { gaps: [gap] });
    expect(frames.filter((f) => f.gap)).toHaveLength(1);
    const g0 = 1e6 + gap[0] * 1e6;
    const g1 = 1e6 + gap[1] * 1e6;
    breaths.forEach((b) => expect(b.endUs <= g0 || b.startUs >= g1).toBe(true));
    expect(breaths.some((b) => b.startUs >= g1)).toBe(true);
    const after = frames.find((f) => f.gap)!;
    expect(after.warm).toBe(false);
  });

  it('talking pauses play after 0.5 s and resumes 1.5 s after it stops; those breaths are marked', () => {
    const talk: [number, number] = [20, 30];
    const { frames, breaths } = only(BELLY, 50, { talk: [talk] });
    const at = (s: number) => frames.find((f) => f.t >= 1e6 + s * 1e6)!;
    expect(at(19.5).paused).toBe(false);
    expect(at(21).paused).toBe(true);
    expect(at(29.9).paused).toBe(true);
    expect(at(30.5).paused).toBe(true);
    expect(at(32).paused).toBe(false);
    const during = breaths.filter((b) => b.endUs > 21e6 && b.startUs < 31e6);
    expect(during.length).toBeGreaterThan(0);
    during.forEach((b) => expect(b.talking).toBe(true));
    breaths.filter((b) => b.endUs < 20e6).forEach((b) => expect(b.talking).toBe(false));
    frames.filter((f) => f.paused).forEach((f) => expect(f.exhaling).toBe(false));
  });
});

/** Calibrates on 30 s chest then 30 s belly breathing (skipping warm-up breaths), then plays `then`. */
function calibrated(then: typeof BELLY, thenS = 30) {
  const spec: WaveSpec = {
    durationS: 70 + thenS,
    segments: [
      { ...CHEST, forS: 35 },
      { ...BELLY, forS: 35 },
      { ...then, forS: thenS },
    ],
  };
  const packets = waves(spec);
  const engine = new BreathEngine();
  const frames: Frame[] = [];
  const breaths: Breath[] = [];
  let done = false;
  for (const p of packets) {
    const out = engine.push(p);
    breaths.push(...out.breaths);
    if (!done && p.upper[0].t >= 1e6 + 70e6) {
      const inside = (a: number, b: number) => breaths.filter((x) => x.startUs >= 1e6 + a * 1e6 && x.endUs <= 1e6 + b * 1e6);
      engine.calibration = calibrate(inside(10, 35), inside(45, 70));
      done = true;
    }
    if (done) frames.push(...out.frames);
  }
  return { engine, frames };
}

describe('calibration and real-time Level 1 (PRD 4.3 steps 5-6)', () => {
  it('chest then belly calibration passes with theta between the two shares', () => {
    const c = calibrated(BELLY).engine.calibration!;
    expect(c.pass).toBe(true);
    expect(c.difference).toBeGreaterThan(0.5);
    expect(c.theta).toBeGreaterThan(c.shareChest);
    expect(c.theta).toBeLessThan(c.shareBelly);
    expect(c.correct).toBe(6);
  });

  it('belly breaths after calibration: belly-led, lift reaches the top, no hiccup', () => {
    const { frames } = calibrated(BELLY);
    const late = frames.slice(5 * 30);
    expect(late.filter((f) => f.lead === 'belly').length).toBeGreaterThan(0.9 * late.length);
    expect(Math.max(...late.map((f) => f.lift))).toBeGreaterThan(0.8);
    expect(late.some((f) => f.hiccup)).toBe(false);
  });

  it('chest breaths after calibration: chest-led, lift stays low, one hiccup per breath', () => {
    const { frames } = calibrated(CHEST);
    const late = frames.slice(5 * 30);
    expect(late.filter((f) => f.lead === 'chest').length).toBeGreaterThan(0.9 * late.length);
    expect(Math.max(...late.map((f) => f.lift))).toBeLessThanOrEqual(config.level1.chestLiftFactor + 1e-9);
    const hiccups = late.filter((f) => f.hiccup).length;
    expect(hiccups).toBeGreaterThanOrEqual(4);
    expect(hiccups).toBeLessThanOrEqual(6);
  });

  it('a failed calibration gives no lead and no lift (Level 2 takes over)', () => {
    const { breaths } = only(MIXED, 40);
    const engine = new BreathEngine();
    engine.calibration = calibrate(breaths.slice(1, 4), breaths.slice(4, 7));
    expect(engine.calibration.pass).toBe(false);
    const { frames } = run({ durationS: 30, segments: [{ ...BELLY, forS: 30 }] }, engine);
    expect(frames.every((f) => f.lead === null && f.lift === 0)).toBe(true);
  });
});

describe('Level 2, rate and the synthetic fixtures (PRD 4.3 steps 7, 9)', () => {
  it('exhale drives the current; inhale does not', () => {
    const { frames } = only(BELLY, 40);
    const warm = frames.filter((f) => f.warm && f.phase !== 'unknown');
    const ex = warm.filter((f) => f.exhaling);
    expect(ex.length).toBeGreaterThan(0.2 * warm.length);
    ex.forEach((f) => expect(f.current).toBeGreaterThan(0));
    warm.filter((f) => !f.exhaling).forEach((f) => expect(f.current).toBe(0));
    // Ground truth from the generator: the first half of each 5 s period is the inhale.
    const fraction = (f: Frame) => (((f.t - 1e6) / 1e6 / BELLY.periodS) % 1 + 1) % 1;
    const midInhale = warm.filter((f) => fraction(f) > 0.1 && fraction(f) < 0.4);
    expect(midInhale.filter((f) => f.exhaling)).toHaveLength(0);
  });

  it('shows a rate only when the SDK marks it stable with enough confidence', () => {
    const min = config.engine.rateStableMinConfidence;
    expect(displayRate([], min)).toBeNull();
    expect(displayRate([{ t: 1, v: 12, c: 80, stable: true }], min)).toBe(12);
    expect(displayRate([{ t: 1, v: 12, c: 80, stable: true }, { t: 2, v: 30, c: 20, stable: false }], min)).toBeNull();
    expect(displayRate([{ t: 1, v: 12, c: 40, stable: true }], min)).toBeNull();
  });

  it('the committed belly fixture reads as more belly than the chest fixture', () => {
    const tape = (name: string) =>
      parseTape(readFileSync(new URL(`../fixtures/sim-${name}.jsonl`, import.meta.url), 'utf8'))
        .events.filter((e): e is MetricsEvent => e.k === 'metrics');
    const mean = (bs: Breath[]) => bs.reduce((a, b) => a + b.share, 0) / bs.length;
    const belly = run(tape('belly')).breaths;
    const chest = run(tape('chest')).breaths;
    expect(belly.length).toBeGreaterThan(2);
    expect(chest.length).toBeGreaterThan(2);
    expect(mean(belly)).toBeGreaterThan(0.7);
    expect(mean(chest)).toBeLessThan(0.3);
  });
});
