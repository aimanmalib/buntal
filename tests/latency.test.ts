import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import { engineStage, quantile, riseAt, sdkStage, stat } from '../src/core/latency';
import type { MetricsEvent, TapeEvent } from '../src/core/tape';
import { waves } from './helpers/waves';

function toEvents(spec: Parameters<typeof waves>[0]): TapeEvent[] {
  return waves(spec).map((p, i): MetricsEvent => ({
    k: 'metrics',
    at: i * 66,
    ts: p.upper[0]?.t ?? 0,
    upper: [...p.upper],
    lower: [...p.lower],
    rate: [],
    talking: [...(p.talking ?? [])],
  }));
}

describe('quantile / stat', () => {
  it('interpolates and handles empty input', () => {
    expect(quantile([], 0.5)).toBeNull();
    expect(quantile([3, 1, 2], 0.5)).toBe(2);
    expect(quantile([0, 10], 0.9)).toBe(9);
    expect(stat([1, 2, 3, 4])).toEqual({ n: 4, median: 2.5, p90: expect.closeTo(3.7, 6) });
  });
});

describe('sdkStage', () => {
  it('reads frame interval, speed, relative lag and start-up from the tape', () => {
    // 10 frames 33.3 ms apart in content time, processed 50 ms apart on the wall clock (speed 0.667).
    const ev: TapeEvent[] = [];
    for (let i = 0; i < 10; i++) {
      const ts = Math.round(i * 33333.3);
      ev.push({ k: 'validation', at: 1000 + i * 50, ts, code: 0 });
      if (i >= 2) ev.push({ k: 'metrics', at: 1002 + i * 50, ts, upper: [{ t: ts, v: 1 }], lower: [{ t: ts, v: 1 }], rate: [], talking: [] });
    }
    const s = sdkStage(ev);
    expect(s.frameIntervalMs).toEqual({ n: 9, median: 50, p90: 50 });
    expect(s.speed).toBeCloseTo(0.667, 2);
    expect(s.firstSampleMs).toBe(102);
    expect(s.queueLagMs.n).toBe(8);
    expect(s.queueLagMs.median).toBeGreaterThan(0); // falls behind: later packets lag more
  });

  it('gives nulls on a tape without frames', () => {
    const s = sdkStage([]);
    expect(s).toEqual({ frameIntervalMs: { n: 0, median: null, p90: null }, speed: null, queueLagMs: { n: 0, median: null, p90: null }, firstSampleMs: null });
  });
});

describe('engineStage', () => {
  it('puts the fish rise after the filtered rise, after the raw belly rise, within a second', () => {
    const ev = toEvents({ durationS: 60, segments: [{ periodS: 5, up: 1.5, low: 10, forS: 60 }] });
    const r = engineStage(ev);
    expect(r.breaths).toBeGreaterThanOrEqual(8);
    expect(r.filterDelayMs.n).toBeGreaterThanOrEqual(8);
    expect(r.filterDelayMs.median!).toBeGreaterThanOrEqual(0);
    expect(r.fishDelayMs.median!).toBeGreaterThan(r.filterDelayMs.median!);
    expect(r.fishDelayMs.median!).toBeLessThan(1000);
  });

  it('a slower spring (smaller omega in config) gives a longer fish delay', () => {
    const ev = toEvents({ durationS: 60, segments: [{ periodS: 5, up: 1.5, low: 10, forS: 60 }] });
    const slow = { ...config, level1: { ...config.level1, springOmegaRadS: config.level1.springOmegaRadS / 3 } };
    expect(engineStage(ev, slow).fishDelayMs.median!).toBeGreaterThan(engineStage(ev).fishDelayMs.median!);
  });
});

describe('riseAt', () => {
  const pts = (vs: number[]) => vs.map((v, i) => ({ t: i * 100, v }));
  it('times the halfway crossing, so a flat top does not move it', () => {
    // rises 0 -> 10 over t = 200..400, then a flat top whose highest sample (10.1) comes late, at t = 700
    const flat = pts([0, 0, 2, 6, 10, 10, 10, 10.1, 10, 4, 0]);
    expect(riseAt(flat, 0, 700, 1000)).toBe(300); // halfway level 5.05 is first reached at t = 300, not at the late top
  });
  it('returns null without a rise', () => {
    expect(riseAt(pts([5, 5, 5]), 0, 200, 200)).toBeNull();
    expect(riseAt([], 0, 0, 0)).toBeNull();
  });
});
