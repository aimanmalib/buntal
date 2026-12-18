import { describe, expect, it } from 'vitest';
import { springStep } from '../src/core/breath';
import { Segmenter } from '../src/core/segment';
import { ChannelFilter, Ema, median, Resampler, RollingStats } from '../src/core/signal';

describe('Resampler', () => {
  it('interpolates linearly onto the absolute 30 Hz grid', () => {
    const r = new Resampler(30, 1);
    const us = 1e6 / 30;
    const out = r.push([
      { t: 0, v: 0 },
      { t: 3 * us, v: 3 },
    ]);
    expect(out.map((p) => p.n)).toEqual([0, 1, 2, 3]);
    out.forEach((p) => expect(p.v).toBeCloseTo(p.n, 9));
  });

  it('does not bridge a gap longer than gapMaxS and restarts after it', () => {
    const r = new Resampler(30, 1);
    const a = r.push([{ t: 0, v: 0 }, { t: 100_000, v: 1 }]);
    const b = r.push([{ t: 2_100_000, v: 5 }, { t: 2_200_000, v: 6 }]);
    expect(a.at(-1)!.n).toBe(3);
    expect(b[0].n).toBeGreaterThanOrEqual(63);
    expect(b.every((p) => p.v >= 5)).toBe(true);
  });

  it('drops duplicate and out-of-order timestamps', () => {
    const r = new Resampler(30, 1);
    const out = r.push([{ t: 0, v: 0 }, { t: 0, v: 9 }, { t: 66_667, v: 2 }, { t: 50_000, v: 9 }]);
    expect(out.map((p) => p.n)).toEqual([0, 1, 2]);
  });
});

describe('filters', () => {
  it('EMA reaches 63 % of a step after one time constant', () => {
    const e = new Ema(150, 30);
    e.step(0);
    let v = 0;
    for (let i = 0; i < Math.round(0.15 * 30); i++) v = e.step(1);
    expect(v).toBeGreaterThan(0.55);
    expect(v).toBeLessThan(0.72);
  });

  it('rolling stats forget values outside the window', () => {
    const r = new RollingStats(3);
    [10, 10, 10, 1, 2, 3].forEach((x) => r.push(x));
    expect(r.mean()).toBeCloseTo(2, 9);
    expect(r.sd()).toBeCloseTo(Math.sqrt(2 / 3), 9);
    expect(median([3, 1, 2, 10])).toBe(2.5);
  });

  it('channel filter removes a constant offset', () => {
    const f = new ChannelFilter(30, 150, 8, 20, 0.001);
    let last = { d: 0, z: 0 };
    for (let i = 0; i < 300; i++) last = f.step(42);
    expect(Math.abs(last.d)).toBeLessThan(1e-9);
    expect(last.z).toBe(0);
  });
});

describe('Segmenter', () => {
  const p = { hz: 30, hysteresis: 1.5, breathMinS: 1.5, breathMaxS: 15, minAmplitudeOfMedian: 0.25, medianBreaths: 6 };
  const run = (periodS: number, seconds: number, amp = 2) => {
    const s = new Segmenter(p);
    const out = [];
    for (let n = 0; n < seconds * 30; n++) {
      const seg = s.step(n, -amp * Math.cos((2 * Math.PI * n) / 30 / periodS));
      if (seg) out.push(seg);
    }
    return out;
  };

  it('finds one breath per period, trough to trough', () => {
    const segs = run(5, 60);
    expect(segs.length).toBeGreaterThanOrEqual(10);
    segs.forEach((g) => expect((g.end.n - g.start.n) / 30).toBeCloseTo(5, 0));
  });

  it('rejects breaths shorter than breathMinS or longer than breathMaxS', () => {
    expect(run(1, 30)).toHaveLength(0);
    expect(run(20, 90)).toHaveLength(0);
  });

  it('rejects a breath smaller than a quarter of the recent median', () => {
    const shape = (n: number) => (1 - Math.cos((2 * Math.PI * n) / 150)) / 2; // 5 s breaths, troughs at -5
    const count = (smallAt: number | null) => {
      const s = new Segmenter(p);
      const amps: number[] = [];
      for (let n = 0; n < 60 * 30; n++) {
        const amp = Math.floor(n / 150) === smallAt ? 3 : 20;
        const seg = s.step(n, -5 + amp * shape(n));
        if (seg) amps.push(seg.amp);
      }
      return amps;
    };
    const normal = count(null);
    const withSmall = count(8);
    expect(withSmall).toHaveLength(normal.length - 1);
    expect(Math.min(...withSmall)).toBeGreaterThan(0.25 * 20);
  });
});

describe('springStep', () => {
  it('settles on the target without overshoot (critically damped)', () => {
    let st = { x: 0, v: 0 };
    let max = 0;
    for (let i = 0; i < 90; i++) {
      st = springStep(st.x, st.v, 1, 6, 1 / 30);
      max = Math.max(max, st.x);
    }
    expect(max).toBeLessThanOrEqual(1 + 1e-9);
    expect(st.x).toBeGreaterThan(0.99);
  });
});
