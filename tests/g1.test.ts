import { describe, expect, it } from 'vitest';
import { analyseG1, auc, stats } from '../src/core/g1';
import { config } from '../src/core/config';
import type { MetricsEvent, RateSample } from '../src/core/tape';
import { waves, type WaveSpec } from './helpers/waves';

// A synthetic version of the guided clip: 60 s normal, 60 s chest, 60 s belly, 60 s belly at 6 breaths/min.
const normal = { forS: 60, periodS: 5, up: 8, low: 8 };
const chest = { forS: 60, periodS: 5, up: 12, low: 2 };
const belly = { forS: 60, periodS: 5, up: 2, low: 12 };
const paced = { forS: 60, periodS: 10, up: 2, low: 12 };

function tape(spec: Partial<WaveSpec> = {}, rate: RateSample[] = []): MetricsEvent[] {
  const packets = waves({ durationS: 240, segments: [normal, chest, belly, paced], noise: 0.3, startUs: 0, ...spec });
  return packets.map((p, i) => ({
    k: 'metrics',
    at: i * 67,
    ts: p.upper[0].t,
    upper: [...p.upper],
    lower: [...p.lower],
    rate: i === 0 ? rate : [],
    talking: [...(p.talking ?? [])],
  }));
}

describe('G1 analysis', () => {
  it('passes when chest and belly breaths separate', () => {
    const r = analyseG1(tape());
    expect(r.verdict).toBe('pass');
    expect(r.reasons).toEqual([]);
    expect(r.calibration.pass).toBe(true);
    expect(r.test.accuracy!).toBeGreaterThanOrEqual(config.g1.passAccuracy);
    expect(r.test.difference!).toBeGreaterThanOrEqual(config.g1.passShareDifference);
    expect(r.test.auc!).toBeGreaterThan(0.9);
    expect(r.test.chest.n).toBeGreaterThanOrEqual(config.g1.minTestBreathsPerKind);
    expect(r.test.belly.n).toBeGreaterThanOrEqual(config.g1.minTestBreathsPerKind);
    expect(r.test.n).toBe(r.test.chest.n + r.test.belly.n);
  });

  it('fails when the segments are swapped (the analysis is not blind to labels)', () => {
    const g1 = { ...config.g1, chestSegmentS: config.g1.bellySegmentS, bellySegmentS: config.g1.chestSegmentS };
    const r = analyseG1(tape(), 0, g1);
    expect(r.verdict).toBe('fail');
    expect(r.test.difference!).toBeLessThan(0);
  });

  it('fails when both segments breathe the same way', () => {
    const r = analyseG1(tape({ segments: [normal, { ...normal }, { ...normal }, paced] }));
    expect(r.verdict).toBe('fail');
    expect(r.reasons.join(' ')).toMatch(/share difference/);
  });

  it('is not measurable when the person talks through the segments', () => {
    const r = analyseG1(tape({ talk: [[0, 240]] }));
    expect(r.verdict).toBe('not-measurable');
    expect(r.breaths.talking).toBe(r.breaths.total);
    expect(r.test.accuracy).toBeNull();
  });

  it('shifts the segment windows by the beep offset', () => {
    // The same clip with 60 s of extra lead-in: without the offset the windows land on the wrong breathing.
    const lead = { forS: 60, periodS: 5, up: 8, low: 8 };
    const t = tape({ durationS: 300, segments: [lead, normal, chest, belly, paced] });
    expect(analyseG1(t, 60).verdict).toBe('pass');
    expect(analyseG1(t, 0).verdict).not.toBe('pass');
  });

  it('reports H4 from stable readings in the paced segment only', () => {
    const r = (sec: number, v: number, stable: boolean): RateSample => ({ t: sec * 1e6, v, c: stable ? 80 : 20, stable });
    const rates = [r(100, 20, true), r(200, 6.5, true), r(210, 5, true), r(220, 30, false)];
    const h4 = analyseG1(tape({}, rates)).h4;
    expect(h4.n).toBe(2);
    expect(h4.pacer).toBe(config.g1.pacerBreathsPerMin);
    expect(h4.meanAbsError).toBeCloseTo(0.75);
    expect(h4.medianAbsError).toBeCloseTo(0.75);
  });
});

describe('G1 statistics', () => {
  it('computes AUC with ties counted half', () => {
    expect(auc([0.8, 0.9], [0.1, 0.2])).toBe(1);
    expect(auc([0.1], [0.9])).toBe(0);
    expect(auc([0.5], [0.5])).toBe(0.5);
    expect(auc([], [0.5])).toBeNull();
  });

  it('computes mean and sample SD', () => {
    expect(stats([1, 2, 3])).toEqual({ n: 3, mean: 2, sd: 1 });
    expect(stats([])).toEqual({ n: 0, mean: null, sd: null });
  });
});
