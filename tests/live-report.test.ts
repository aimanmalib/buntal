import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import { haltCause } from '../src/core/halt';
import { cameraFilter, summarizeLive } from '../src/core/live-report';

const packet = (at: number, us: number, upper: number[], lower: number[] = [], talking = 0) => ({
  k: 'metrics', at, ts: us, upper: upper.map((t) => ({ t, v: 1 })), lower: lower.map((t) => ({ t, v: 1 })), rate: [],
  talking: Array.from({ length: talking }, () => ({ t: us, d: true })),
});
const tape = (...lines: object[]) => [{ k: 'header', v: 1, source: 'sdk-live' }, ...lines].map((l) => JSON.stringify(l)).join('\n');

describe('live path report', () => {
  it('counts packets by shape, validation codes, errors and the end', () => {
    const r = summarizeLive(tape(
      packet(1000, 0, [0], [0]), packet(1100, 33_000, [33_000]), packet(1200, 66_000, [], [], 1),
      { k: 'validation', at: 1200, ts: 0, code: 0 }, { k: 'validation', at: 1300, ts: 0, code: 11 }, { k: 'validation', at: 1400, ts: 0, code: 11 },
      { k: 'error', at: 1500, code: 14, message: 'slow' }, { k: 'end', at: 1500, reason: 'error' },
    ));
    expect(r.shapes).toEqual({ 'chest+belly': 1, chest: 1, talking: 1 });
    expect(r).toMatchObject({ packets: 3, chestSamples: 2, bellySamples: 1, talkingReadings: 1, validation: { 0: 1, 11: 2 }, errors: ['14: slow'], end: 'error' });
  });

  it('reads the sample gap in picture time and how far the packets fall behind', () => {
    // Pictures every 100 ms, packets every 200 ms: 10 packets later they are 1 s behind.
    const r = summarizeLive(tape(...Array.from({ length: 11 }, (_, i) => packet(500 + i * 200, i * 100_000, [i * 100_000]))));
    expect(r).toMatchObject({ sampleGapMs: 100, wallS: 2, contentS: 1, lagS: 1 });
  });

  it('is empty, not broken, for a session without packets', () => {
    expect(summarizeLive(tape({ k: 'end', at: 5, reason: 'error' }))).toMatchObject({ packets: 0, sampleGapMs: null, lagS: 0, end: 'error' });
  });

  it('keeps the camera size and shrinks only the picture inside it', () => {
    expect(cameraFilter(406, 720, 1, 30)).toContain('scale=406:720:');
    const small = cameraFilter(406, 720, 0.75, 30);
    expect(small).toContain('scale=304:540:');
    expect(small).toContain('pad=406:720:');
    for (const bad of [0, 1.2, NaN]) expect(() => cameraFilter(406, 720, bad, 30)).toThrow();
  });
});

describe('halt cause', () => {
  it('names configured SDK codes, says other for the rest, and stays silent without a code', () => {
    for (const [code, name] of Object.entries(config.ui.halt.causeByCode)) expect(haltCause(config, Number(code))).toBe(name);
    expect(haltCause(config, 99)).toBe('other');
    expect(haltCause(config, null)).toBeNull();
    expect(haltCause(config, -1)).toBeNull();
  });
});
