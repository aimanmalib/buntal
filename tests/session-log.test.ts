import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import { SessionLog } from '../src/core/session-log';
import { parseTape, type TapeEvent } from '../src/core/tape';
import { buildLogZip, isLogPayload, KEY_MASK, logFileName } from '../src/main/log-export';
import { buildZip, crc32 } from '../src/main/zip';

const metrics = (at: number, lower = 1): TapeEvent => ({
  k: 'metrics', at, ts: at * 1000,
  upper: [{ t: at * 1000, v: 1 }], lower: Array.from({ length: lower }, () => ({ t: at * 1000, v: 2 })),
  rate: [{ t: at * 1000, v: 12, c: 50, stable: at > 500 }], talking: [],
});

/** Reads a stored-only zip back by its central directory (independent of the writer's local offsets maths). */
function readZip(buf: Uint8Array): Record<string, string> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const endAt = buf.length - 22;
  expect(dv.getUint32(endAt, true)).toBe(0x06054b50);
  const count = dv.getUint16(endAt + 10, true);
  let p = dv.getUint32(endAt + 16, true);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    expect(dv.getUint32(p, true)).toBe(0x02014b50);
    const crc = dv.getUint32(p + 16, true);
    const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const local = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    expect(dv.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + dv.getUint16(local + 26, true);
    const data = buf.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    out[name] = new TextDecoder().decode(data);
    p += 46 + nameLen;
  }
  return out;
}

describe('SessionLog', () => {
  it('counts packets, empty belly traces, ValidationStatus and frame-rate warnings for H3', () => {
    const log = new SessionLog(config.log);
    expect(log.isEmpty).toBe(true);
    log.begin('live', new Date('2026-12-19T10:00:00Z'));
    log.push(metrics(0));
    log.push(metrics(1000, 0));
    log.push({ k: 'validation', at: 1000, ts: 1, code: config.log.okCode });
    log.push({ k: 'validation', at: 1100, ts: 2, code: config.log.frameRateTooLowCode });
    log.push({ k: 'validation', at: 1200, ts: 3, code: config.log.okCode });
    log.push({ k: 'error', at: 1300, code: 5, message: 'boom' });
    log.push({ k: 'end', at: 2000, reason: 'stopped' });
    const s = log.payload().summary.sessions[0];
    expect(s).toMatchObject({
      mode: 'live', metricsPackets: 2, lowerEmptyPackets: 1, upperSamples: 2, samplesPerSecond: 2, rateReadings: 2,
      rateStable: 1, frameRateTooLow: 1, validationOkShare: 0.67, end: 'stopped', durationS: 2, errors: [{ code: 5, message: 'boom' }],
    });
  });

  it('keeps a replayable tape per session and drops the oldest past maxSessions', () => {
    const log = new SessionLog({ ...config.log, maxSessions: 2, maxTapeLinesPerSession: 3 });
    for (const mode of ['sim', 'file', 'live'] as const) {
      log.begin(mode, new Date());
      for (let i = 0; i < 4; i++) log.push(metrics(i * 100));
    }
    const p = log.payload();
    expect(p.summary.sessions.map((s) => s.mode)).toEqual(['file', 'live']);
    expect(p.summary.sessions[1].tapeTruncated).toBe(true);
    const tape = parseTape(p.tapes[1]);
    expect(tape.header.source).toBe('sdk-live');
    expect(tape.events).toHaveLength(2);
    expect(isLogPayload(p)).toBe(true);
  });

  it('records a failed start and the calibration verdict', () => {
    const log = new SessionLog(config.log);
    log.startFailed('ignored before begin');
    log.begin('live', new Date());
    log.startFailed('no-key');
    log.calibration({ pass: false, shareChest: 0.4, shareBelly: 0.5, difference: 0.1, theta: 0.5, correct: 2, total: 6, k: 0, failure: 'difference-too-small' });
    const s = log.payload().summary.sessions[0];
    expect(s.startFailed).toBe('no-key');
    expect(s.calibration).toEqual({ pass: false, shareChest: 0.4, shareBelly: 0.5, difference: 0.1, correct: 2, total: 6, failure: 'difference-too-small' });
  });

  it('records where play was when the input ended on its own, next to the SDK error (P3e)', () => {
    const log = new SessionLog(config.log);
    log.begin('live', new Date());
    log.push({ k: 'error', at: 65800, code: 5, message: 'A network error occurred' });
    log.push({ k: 'end', at: 65800, reason: 'error' });
    log.interrupted('l1', 'network');
    log.begin('sim', new Date());
    const [first, second] = log.payload().summary.sessions;
    expect(first.errors).toEqual([{ code: 5, message: 'A network error occurred' }]);
    expect(first.end).toBe('error');
    expect(first.interrupted).toEqual({ screen: 'l1', cause: 'network' });
    expect(second.interrupted).toBeNull();
  });
});

describe('Export log zip', () => {
  const meta = { app: '0.1.0', sdk: '3.5.0', electron: '45', os: { platform: 'win32', release: '10', arch: 'x64' } };
  const key = 'FAKE'.repeat(6); // a stand-in API key, built at runtime

  it('writes summary.json and one tape per session, text only, with the API key scrubbed', () => {
    const log = new SessionLog(config.log);
    log.begin('live', new Date());
    log.push(metrics(0));
    log.push({ k: 'error', at: 5, code: 1, message: `auth failed for ${key}` });
    const zip = buildLogZip(log.payload(), meta, [key, null, 'short'], new Date(2026, 11, 19, 21, 5));
    const files = readZip(zip);
    expect(Object.keys(files)).toEqual(['summary.json', 'tape-1.jsonl']);
    const all = Object.values(files).join('\n');
    expect(all).not.toContain(key);
    expect(all).toContain(KEY_MASK);
    expect(JSON.parse(files['summary.json'])).toMatchObject({ schema: 1, sdk: '3.5.0', os: { platform: 'win32' } });
    expect(Buffer.from(zip).includes(Buffer.from(key))).toBe(false);
  });

  it('names the file buntal-log-YYYYMMDD-HHMM.zip and rejects payloads of the wrong shape', () => {
    expect(logFileName(config.log.filePrefix, new Date(2026, 11, 9, 7, 3))).toBe('buntal-log-20261209-0703.zip');
    expect(isLogPayload({ summary: { schema: 1, sessions: [{}] }, tapes: [] })).toBe(false);
    expect(isLogPayload({ summary: { schema: 2, sessions: [] }, tapes: [] })).toBe(false);
    expect(isLogPayload(null)).toBe(false);
  });

  it('stores entries a standard reader accepts (crc32 check value, UTF-8 names)', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const files = readZip(buildZip([{ name: 'nafas-é.txt', data: new TextEncoder().encode('hi\n') }], new Date(2026, 0, 1)));
    expect(files).toEqual({ 'nafas-é.txt': 'hi\n' });
  });
});
