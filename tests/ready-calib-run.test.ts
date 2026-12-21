import { describe, expect, it } from 'vitest';
import { BreathEngine } from '../src/core/breath';
import { CalibrationRun } from '../src/core/calib-run';
import { config } from '../src/core/config';
import { ReadyGate } from '../src/core/ready';
import type { MetricsEvent, TapeEvent } from '../src/core/tape';
import { createSimSource, type SimKeys } from '../src/input/sim';

const ready = { ...config.ready, validationOkSeconds: 5, lowerTraceFlowingSeconds: 10, lowerTraceMissingSeconds: 3, flatWindowS: 2, flatRange: 0.05 };
const metrics = (at: number, upper: number[], lower: number[]): MetricsEvent => ({
  k: 'metrics',
  at,
  ts: at * 1000,
  upper: upper.map((v, i) => ({ t: at * 1000 + i, v })),
  lower: lower.map((v, i) => ({ t: at * 1000 + i, v })),
  rate: [],
  talking: [],
});
const wave = (at: number) => [Math.sin(at / 700) * 5, Math.sin(at / 700 + 0.1) * 5];

describe('ReadyGate (PRD 4.1 S2)', () => {
  it('passes only after OK for 5 s and a flowing belly trace for 10 s', () => {
    const g = new ReadyGate(ready);
    g.push({ k: 'validation', at: 0, ts: 0, code: 0 });
    let s = g.status();
    for (let at = 0; at <= 9800; at += 200) s = g.push(metrics(at, wave(at), wave(at)));
    expect(s.okS).toBeGreaterThan(5);
    expect(s.passed).toBe(false);
    for (let at = 10000; at <= 10400; at += 200) s = g.push(metrics(at, wave(at), wave(at)));
    expect(s.passed).toBe(true);
  });

  it('restarts the OK clock when the picture turns invalid', () => {
    const g = new ReadyGate(ready);
    g.push({ k: 'validation', at: 0, ts: 0, code: 0 });
    for (let at = 0; at <= 4000; at += 200) g.push(metrics(at, wave(at), wave(at)));
    g.push({ k: 'validation', at: 4100, ts: 0, code: 12 });
    const s = g.push({ k: 'validation', at: 4200, ts: 0, code: 0 });
    expect(s.okS).toBe(0);
    expect(s.code).toBe(0);
  });

  it('says the waistline is missing when chest flows and belly is empty for 3 s', () => {
    const g = new ReadyGate(ready);
    let s = g.status();
    for (let at = 0; at <= 2800; at += 200) s = g.push(metrics(at, wave(at), []));
    expect(s.waistMissing).toBe(false);
    for (let at = 3000; at <= 3400; at += 200) s = g.push(metrics(at, wave(at), []));
    expect(s.waistMissing).toBe(true);
    expect(s.flowingS).toBe(0);
  });

  it('passes on SDK-shaped packets where some carry the chest trace only or no trace at all', () => {
    const g = new ReadyGate(ready);
    g.push({ k: 'validation', at: 0, ts: 0, code: 0 });
    let s = g.status();
    for (let at = 0; at <= 11000; at += 100) {
      const kind = (at / 100) % 4;
      s = g.push(metrics(at, kind === 3 ? [] : wave(at), kind === 1 || kind === 3 ? [] : wave(at)));
    }
    expect(s.flowingS).toBeGreaterThan(10);
    expect(s.passed).toBe(true);
  });

  it('says the waistline is missing once the belly trace stops for good while the chest flows', () => {
    const g = new ReadyGate(ready);
    let s = g.status();
    for (let at = 0; at <= 3000; at += 200) s = g.push(metrics(at, wave(at), wave(at)));
    expect(s.waistMissing).toBe(false);
    for (let at = 3200; at <= 9000; at += 200) s = g.push(metrics(at, wave(at), []));
    expect(s.waistMissing).toBe(true);
    expect(s.flowingS).toBe(0);
  });

  it('treats a flat belly line as missing, not flowing', () => {
    const g = new ReadyGate(ready);
    let s = g.status();
    for (let at = 0; at <= 4000; at += 200) s = g.push(metrics(at, wave(at), [3, 3]));
    expect(s.flowingS).toBe(0);
    expect(s.waistMissing).toBe(true);
  });

  it('keeps passed once reached, even if the picture later turns invalid', () => {
    const g = new ReadyGate({ ...ready, validationOkSeconds: 0.2, lowerTraceFlowingSeconds: 0.2 });
    g.push({ k: 'validation', at: 0, ts: 0, code: 0 });
    for (let at = 0; at <= 1000; at += 200) g.push(metrics(at, wave(at), wave(at)));
    expect(g.push({ k: 'validation', at: 1100, ts: 0, code: 5 }).passed).toBe(true);
  });
});

/** Drives the real simulator through the engine and the calibration run, holding keys per the plan (seconds). */
function runSim(plan: Array<[keyof SimKeys | null, number]>, cfg = config.calibration) {
  const src = createSimSource(config.sim, { seed: 3, stableMinConfidence: config.engine.rateStableMinConfidence });
  const engine = new BreathEngine();
  const run = new CalibrationRun(cfg);
  let at = 0;
  let nowUs: number | null = null;
  let p = run.progress();
  const tick = 50;
  const feed = (keys: SimKeys) => {
    for (const e of src.step(tick, keys) as TapeEvent[]) {
      if (e.k !== 'metrics') continue;
      const out = engine.push(e);
      if (out.frames.length) nowUs = out.frames[out.frames.length - 1].t;
      p = run.push(out.breaths, nowUs, at);
    }
    at += tick;
  };
  for (const [key, s] of plan) {
    const keys: SimKeys = { belly: key === 'belly', chest: key === 'chest', talk: key === 'talk' };
    for (let i = 0; i < (s * 1000) / tick; i++) feed(keys);
  }
  return p;
}

const breaths = (kind: keyof SimKeys, n: number): Array<[keyof SimKeys | null, number]> =>
  Array.from({ length: n }, () => [[kind, 2.5], [null, 3]] as Array<[keyof SimKeys | null, number]>).flat();

describe('CalibrationRun (PRD 4.1 S3)', () => {
  it('collects 3 chest then 3 belly breaths from the simulator and passes', () => {
    const p = runSim([[null, 6], ...breaths('chest', 4), ...breaths('belly', 4)]);
    expect(p.phase).toBe('done');
    expect(p.result?.pass).toBe(true);
    expect(p.result?.difference).toBeGreaterThanOrEqual(config.calibration.minShareDifference);
  });

  it('fails honestly when chest and belly breaths look the same', () => {
    const p = runSim([[null, 6], ...breaths('belly', 4), ...breaths('belly', 4)]);
    expect(p.phase).toBe('done');
    expect(p.result?.pass).toBe(false);
    expect(p.result?.failure).toBe('difference-too-small');
  });

  it('ends as too-few-breaths when a phase times out', () => {
    const p = runSim([[null, 6], ...breaths('chest', 1), [null, 12]], { ...config.calibration, phaseTimeoutS: 15 });
    expect(p.phase).toBe('done');
    expect(p.result?.failure).toBe('too-few-breaths');
  });

  it('ignores breaths that overlap talking', () => {
    const p = runSim([[null, 6], ['talk', 3], [null, 1], ['chest', 2.5], ['talk', 3], [null, 3]]);
    expect(p.chest).toBeLessThan(2);
  });

  it('never counts a breath flagged as talking, even when it is clean otherwise', () => {
    const b = (startUs: number, talking: boolean) => ({
      startUs, peakUs: startUs + 1e6, endUs: startUs + 2e6, durationS: 2, amp: 1, aUp: 2, aLow: 0.5, share: 0.2, talking,
    });
    const run = new CalibrationRun(config.calibration);
    run.push([], 0, 0);
    const talked = run.push([b(1e6, true), b(4e6, true), b(7e6, true)], 9e6, 9000);
    expect(talked.chest).toBe(0);
    expect(talked.phase).toBe('chest');
    const clean = run.push([b(10e6, false)], 12e6, 12000);
    expect(clean.chest).toBe(1);
  });
});
