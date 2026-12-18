import { describe, expect, it } from 'vitest';
import type { Breath, Frame } from '../src/core/breath';
import { config } from '../src/core/config';
import { isTideCard, thin, TideTracker } from '../src/core/tide';

const frame = (i: number): Frame => ({ t: i * 33333, up: Math.sin(i / 10), low: 2 * Math.cos(i / 10), s: 0, phase: 'in', lead: null, sharePartial: null, lift: 0 }) as unknown as Frame;
const breath = (talking = false): Breath => ({ startUs: 0, peakUs: 1, endUs: 2, durationS: 5, amp: 1, aUp: 1, aLow: 2, share: 0.66, talking });
const rate = (v: number, stable: boolean, c = 80) => ({ t: 0, v, c, stable });
const when = new Date('2026-12-18T12:00:00Z');

describe('tide card (S6)', () => {
  it('keeps only the last chartSeconds of both waves, thinned to chartPoints', () => {
    const tr = new TideTracker(config);
    const hz = config.engine.resampleHz;
    const total = (config.card.chartSeconds + 30) * hz;
    tr.frames(Array.from({ length: total }, (_, i) => frame(i)));
    const card = tr.card({ level: 'l1', plankton: 3 }, when);
    expect(card.chart.seconds).toBe(config.card.chartSeconds);
    expect(card.chart.chest).toHaveLength(config.card.chartPoints);
    expect(card.chart.belly).toHaveLength(config.card.chartPoints);
    // The newest frame is the last point; the oldest kept one is chartSeconds back, not the start of the round.
    expect(card.chart.chest.at(-1)).toBeCloseTo(Math.sin((total - 1) / 10), 3);
    expect(card.chart.chest[0]).toBeCloseTo(Math.sin((total - config.card.chartSeconds * hz) / 10), 3);
  });

  it('uses stable readings only for the rate, and says so when fewer than two arrived', () => {
    const tr = new TideTracker(config);
    tr.rate([rate(30, false), rate(14.04, true), rate(5, true, config.engine.rateStableMinConfidence - 1)]);
    expect(tr.card({ level: 'l2', distancePct: 40 }, when).rate).toBeNull();
    tr.rate([rate(20, false), rate(9.96, true)]);
    expect(tr.card({ level: 'l2', distancePct: 40 }, when).rate).toEqual({ start: 14, end: 10, readings: 2 });
  });

  it('counts belly-led breaths without talking ones, and reports none when no breath had a lead', () => {
    const tr = new TideTracker(config);
    tr.breaths([breath(), breath()], null);
    expect(tr.card({ level: 'l2' }, when).belly).toBeNull();
    tr.breaths([breath(), breath(true)], 'belly');
    tr.breaths([breath()], 'chest');
    expect(tr.card({ level: 'l2' }, when).belly).toEqual({ n: 1, total: 4 });
    // Level 1 passes its own count, which wins.
    expect(tr.card({ level: 'l1', belly: { n: 5, total: 6 } }, when).belly).toEqual({ n: 5, total: 6 });
  });

  it('starts clean after reset and makes a card the main process accepts', () => {
    const tr = new TideTracker(config);
    tr.frames([frame(1), frame(2)]);
    tr.rate([rate(12, true), rate(12, true)]);
    tr.reset();
    const card = tr.card({ level: 'l1', plankton: 0 }, when);
    expect(card.chart.chest).toEqual([]);
    expect(card.rate).toBeNull();
    expect(card.endedAt).toBe(when.toISOString());
    expect(isTideCard(card)).toBe(true);
    expect(isTideCard({ ...card, schema: 2 })).toBe(false);
    expect(isTideCard({ ...card, chart: { seconds: 60, chest: ['x'], belly: [] } })).toBe(false);
  });

  it('thins evenly and keeps both ends', () => {
    expect(thin([1, 2, 3], 5)).toEqual([1, 2, 3]);
    expect(thin([0, 1, 2, 3, 4, 5, 6, 7, 8], 3)).toEqual([0, 4, 8]);
  });
});
