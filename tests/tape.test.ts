import { describe, expect, it } from 'vitest';
import { createTapeRecorder, fromDecodedMetrics, parseTape, summarizeTape, TapeFormatError, type TapeEvent } from '../src/core/tape';

const long = (n: number) => ({ toNumber: () => n });

describe('fromDecodedMetrics', () => {
  it('keeps breathing traces, rate and talking, and converts Long timestamps', () => {
    const e = fromDecodedMetrics(
      {
        breathing: {
          upperTrace: [{ value: 1.5, timestamp: long(1000) }],
          lowerTrace: [{ value: -2, timestamp: 2000 }],
          rate: [{ value: 12, confidence: 50, stable: true, timestamp: long(3000) }],
        },
        face: { talking: [{ detected: true, timestamp: long(4000) }] },
        // fields Buntal must never carry into a tape
        cardio: { pulseRate: [{ value: 70 }] },
      } as never,
      5000,
      12,
    );
    expect(e).toEqual({
      k: 'metrics', at: 12, ts: 5000,
      upper: [{ t: 1000, v: 1.5 }], lower: [{ t: 2000, v: -2 }],
      rate: [{ t: 3000, v: 12, c: 50, stable: true }], talking: [{ t: 4000, d: true }],
    });
    expect(JSON.stringify(e)).not.toContain('pulse');
  });

  it('treats missing fields as empty and missing stable as false', () => {
    const e = fromDecodedMetrics({ breathing: { rate: [{ value: 9 }] } }, 1, 2);
    expect(e.upper).toEqual([]);
    expect(e.talking).toEqual([]);
    expect(e.rate[0]).toEqual({ t: 0, v: 9, c: 0, stable: false });
  });
});

describe('tape text', () => {
  it('round-trips through the recorder and parser', () => {
    const lines: string[] = [];
    let clock = 100;
    const rec = createTapeRecorder((l) => lines.push(l), { source: 'sim', note: 'x' }, () => clock);
    clock = 150;
    const ev: TapeEvent = { k: 'validation', at: rec.elapsed(), ts: 7, code: 0 };
    rec.record(ev);
    rec.record({ k: 'end', at: rec.elapsed(), reason: 'complete' });
    const { header, events } = parseTape(lines.join('\n') + '\n');
    expect(header).toEqual({ k: 'header', v: 1, source: 'sim', note: 'x' });
    expect(events).toEqual([ev, { k: 'end', at: 50, reason: 'complete' }]);
    expect(ev.at).toBe(50);
  });

  it('rejects empty tapes, missing headers, other versions, unknown kinds and broken lines', () => {
    const h = '{"k":"header","v":1,"source":"sim"}';
    expect(() => parseTape('')).toThrow(TapeFormatError);
    expect(() => parseTape('{"k":"end","at":0,"reason":"complete"}')).toThrow(/header/);
    expect(() => parseTape('{"k":"header","v":2,"source":"sim"}')).toThrow(/version/);
    expect(() => parseTape(`${h}\n{"k":"video"}`)).toThrow(/unknown kind/);
    expect(() => parseTape(`${h}\n{oops`)).toThrow(/line 2/);
  });
});

describe('summarizeTape', () => {
  it('counts samples, stable rates, validation codes and the trace span', () => {
    const s = summarizeTape([
      { k: 'metrics', at: 0, ts: 0, upper: [{ t: 0, v: 1 }], lower: [{ t: 0, v: 1 }], rate: [], talking: [] },
      { k: 'metrics', at: 1, ts: 2e6, upper: [{ t: 2e6, v: 1 }], lower: [{ t: 2e6, v: 1 }], rate: [{ t: 2e6, v: 6, c: 50, stable: true }, { t: 2e6, v: 6, c: 10, stable: false }], talking: [{ t: 2e6, d: false }] },
      { k: 'validation', at: 1, ts: 0, code: 5 },
      { k: 'validation', at: 2, ts: 0, code: 5 },
      { k: 'error', at: 3, code: 2, message: 'auth' },
      { k: 'end', at: 4, reason: 'error' },
    ]);
    expect(s).toMatchObject({ packets: 2, upper: 2, lower: 2, rate: 2, stableRate: 1, talking: 1, errors: 1, traceSeconds: 2, ended: 'error' });
    expect(s.validation).toEqual({ 5: 2 });
  });
});
