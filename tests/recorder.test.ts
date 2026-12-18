import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import { config } from '../src/core/config';
import { asBytes, checkDemoNames, DemoTake, takeNames, type RecFs } from '../src/main/demo-take';
import { takeTime } from '../src/renderer/rec-dock';
import { pickMime } from '../src/renderer/recorder';

// Demo recorder (PRD 4.5): fixed file names (the owner's upload check looks for buntal-demo-*), one take at a time,
// writes only between start and stop, a size cap, and tape lines that stay one JSON object per line.
const when = new Date(2026, 11, 20, 9, 5);

function memFs(): RecFs & { files: Map<string, Uint8Array[]>; open: RecFs['open']; closed: number[] } {
  const files = new Map<string, Uint8Array[]>();
  const fds = new Map<number, string>();
  const closed: number[] = [];
  let next = 3;
  return {
    files,
    closed,
    mkdir: () => undefined,
    exists: (p) => files.has(p),
    open: (p) => {
      if (files.has(p)) throw new Error('exists');
      files.set(p, []);
      fds.set(next, p);
      return next++;
    },
    append: (fd, data) => files.get(fds.get(fd) as string)?.push(data),
    close: (fd) => void closed.push(fd),
  };
}
const join = (a: string, b: string) => `${a}/${b}`;
const text = (parts: Uint8Array[] | undefined) => new TextDecoder().decode(Buffer.concat(parts ?? []));

describe('demo recorder files', () => {
  it('names a take buntal-demo-<YYYYMMDD-HHMM>.webm with the tape beside it, and -2 for a second take that minute', () => {
    expect(takeNames(config.recorder, when, () => false)).toEqual({ video: 'buntal-demo-20261220-0905.webm', tape: 'buntal-demo-20261220-0905.jsonl' });
    const taken = new Set(['buntal-demo-20261220-0905.webm']);
    expect(takeNames(config.recorder, when, (n) => taken.has(n)).video).toBe('buntal-demo-20261220-0905-2.webm');
    for (const n of Object.values(takeNames(config.recorder, when, () => false))) expect(n).toMatch(/^buntal-demo-/);
  });

  it('writes chunks and tape lines only between start and stop', () => {
    const fs = memFs();
    const take = new DemoTake(config.recorder, fs, '/v', join);
    expect(take.chunk(new Uint8Array([1]))).toBe(false);
    expect(take.stop()).toEqual({ ok: false });
    expect(take.start(when)).toEqual({ ok: true, name: 'buntal-demo-20261220-0905.webm' });
    expect(take.chunk(new Uint8Array([0x1a, 0x45]))).toBe(true);
    expect(take.chunk(new Uint8Array([0xdf, 0xa3]).buffer)).toBe(true);
    expect(take.tape(['{"k":"header"}', '{"k":"metrics"}'])).toBe(true);
    expect(take.stop()).toEqual({ ok: true, name: 'buntal-demo-20261220-0905.webm', bytes: 4, full: false });
    expect(fs.closed).toHaveLength(2);
    expect(take.chunk(new Uint8Array([1]))).toBe(false);
    expect(Buffer.concat(fs.files.get('/v/buntal-demo-20261220-0905.webm') ?? []).toString('hex')).toBe('1a45dfa3');
    expect(text(fs.files.get('/v/buntal-demo-20261220-0905.jsonl'))).toBe('{"k":"header"}\n{"k":"metrics"}\n');
  });

  it('refuses what is not bytes, tape lines that would break the JSONL, and stops writing at maxBytes', () => {
    const fs = memFs();
    const take = new DemoTake({ ...config.recorder, maxBytes: 5 }, fs, '/v', join);
    take.start(when);
    expect(take.chunk('not bytes')).toBe(false);
    expect(take.tape(['{"a":1}\n{"b":2}'])).toBe(false);
    expect(take.tape('line')).toBe(false);
    expect(take.chunk(new Uint8Array(4))).toBe(true);
    expect(take.chunk(new Uint8Array(4))).toBe(false);
    expect(take.chunk(new Uint8Array(1))).toBe(false);
    expect(take.stop()).toMatchObject({ ok: true, bytes: 4, full: true });
  });

  it('a second take in the same minute does not overwrite the first', () => {
    const fs = memFs();
    const take = new DemoTake(config.recorder, fs, '/v', join);
    take.start(when);
    take.stop();
    expect(take.start(when)).toEqual({ ok: true, name: 'buntal-demo-20261220-0905-2.webm' });
    expect([...fs.files.keys()]).toHaveLength(4);
  });

  it('a failing folder leaves no take open', () => {
    const fs = { ...memFs(), mkdir: () => { throw new Error('no access'); } };
    const take = new DemoTake(config.recorder, fs, '/v', join);
    expect(take.start(when)).toEqual({ ok: false });
    expect(take.active).toBe(false);
  });

  it('accepts IPC buffers as Uint8Array or ArrayBuffer only', () => {
    expect(asBytes(new Uint8Array(2))?.length).toBe(2);
    expect(asBytes(new ArrayBuffer(3))?.length).toBe(3);
    expect(asBytes([1, 2])).toBeNull();
  });
});

describe('demo recorder renderer helpers', () => {
  it('picks the first encoder in the config order (VP9 first)', () => {
    expect(config.recorder.mimeTypes[0]).toBe('video/webm;codecs=vp9');
    expect(pickMime(config.recorder.mimeTypes, () => true)).toBe('video/webm;codecs=vp9');
    expect(pickMime(config.recorder.mimeTypes, (m) => m === 'video/webm')).toBe('video/webm');
    expect(pickMime(config.recorder.mimeTypes, () => false)).toBeNull();
  });

  it('shows the take time as m:ss', () => {
    expect(takeTime(0)).toBe('0:00');
    expect(takeTime(61_900)).toBe('1:01');
    expect(takeTime(-5)).toBe('0:00');
  });
});

describe('demo name contract', () => {
  const prefix = 'buntal-demo-';
  it('accepts the shipped templates', () => {
    expect(() => checkDemoNames(config.recorder, prefix)).not.toThrow();
  });
  it('rejects a template that drops the prefix or the stamp', () => {
    const ok = config.recorder;
    expect(() => checkDemoNames({ ...ok, fileTemplate: 'take-{YYYYMMDD-HHMM}.webm' }, prefix)).toThrow();
    expect(() => checkDemoNames({ ...ok, tapeTemplate: 'buntal-demo-tape.jsonl' }, prefix)).toThrow();
  });
  it('main/recorder.ts registers with the fixed buntal-demo- prefix', () => {
    const src = readFileSync(joinPath(__dirname, '..', 'src', 'main', 'recorder.ts'), 'utf8');
    expect(src).toMatch(/DEMO_PREFIX = 'buntal-demo-'/);
    expect(src).toMatch(/checkDemoNames\(cfg, DEMO_PREFIX\)/);
  });
});
