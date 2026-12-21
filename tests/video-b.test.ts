// Variant-B demo film (video/b/): the clip, the tape and the game must stay on one clock, shots stay off real screen
// changes, and the film says where its picture comes from for its whole length.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { planShots, wavePaths } from '../video/b/plan.mjs';
import { retime } from '../video/b/retime.mjs';

const root = resolve(__dirname, '..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');
const papan = JSON.parse(read('video/b/papan.json'));
const take = JSON.parse(read('video/b/take.json'));
const tmpl = read('video/b/index.tmpl');

// A file-mode tape the way the SDK writes it on a slow machine: `at` runs far behind the media clock `ts`.
const slowTape = [
  { k: 'header', v: 1, source: 'sdk-file' },
  { k: 'status', at: 6000, status: 1 },
  { k: 'status', at: 7000, status: 2 },
  ...Array.from({ length: 200 }, (_, i) => ({ k: 'metrics', at: 8000 + i * 70, ts: i * 33333, upper: [{ t: i * 33333, v: Math.sin(i / 20) }], lower: i % 3 ? [] : [{ t: i * 33333, v: Math.cos(i / 20) }], rate: [], talking: [] })),
  { k: 'validation', at: 9000, ts: 100000, code: 0 },
  { k: 'end', at: 30000, reason: 'complete' },
];

describe('variant-B film: tape on the clip clock', () => {
  it('fires each event at lead + (ts - from), in order, inside the chosen span', () => {
    const out = retime(slowTape, 2, 5, 1500);
    expect(out[0].k).toBe('header');
    const timed = out.filter((e) => typeof e.ts === 'number');
    expect(timed.length).toBeGreaterThan(50);
    for (const e of timed) {
      expect(e.ts).toBeGreaterThanOrEqual(2e6);
      expect(e.ts).toBeLessThanOrEqual(5e6);
      expect(e.at).toBe(Math.round(1500 + (e.ts - 2e6) / 1000));
    }
    const ats = out.slice(1).map((e) => e.at);
    expect([...ats].sort((x, y) => x - y)).toEqual(ats);
    expect(out[out.length - 1]).toEqual({ k: 'end', at: ats[ats.length - 2] + 500, reason: 'complete' });
  });

  it('keeps only the status changes after "starting", before the first data', () => {
    const out = retime(slowTape, 0, 10, 1500);
    const status = out.filter((e) => e.k === 'status');
    expect(status.map((e) => e.status)).toEqual([2]);
    expect(status[0].at).toBeLessThan(1500);
  });
});

describe('variant-B film: shots', () => {
  const f = { ...papan.filem, syot: [
    { id: 's-a', dari: ['calib', 0], hingga: ['calib-result', 2] },
    { id: 's-b', dari: ['level', 0], tempoh: 10 },
    { id: 's-c', dari: ['settings', 0], tempoh: 5, penuh: true },
  ] };
  const marks = { calib: 30, 'calib-result': 60, level: 70, settings: 120 };
  const cuts = [30.05, 62.3, 70.0, 80.33, 120.02, 140];

  it('moves every edge at least potong_jarak off a real screen change, and each shot outlasts the crossfade', () => {
    const p = planShots({ f, marks, sesi: 14, leadS: 1.5, cuts, takeLen: 140, klipLen: 150 });
    expect(p.moved.length).toBeGreaterThan(0);
    for (const s of p.shots) for (const c of cuts) {
      expect(Math.abs(c - s.media)).toBeGreaterThanOrEqual(f.potong_jarak - 1e-9);
      expect(Math.abs(c - (s.media + s.dur))).toBeGreaterThanOrEqual(f.potong_jarak - 1e-9);
    }
    p.shots.slice(1).forEach((s: { start: number }, i: number) => expect(p.shots[i].start + p.shots[i].dur).toBeGreaterThanOrEqual(s.start + f.pudar - 1e-9));
    expect(p.tempoh).toBeGreaterThanOrEqual(p.close + f.tutup_s);
  });

  it('puts the clip second that matches the take second beside the game, and none on a full-frame shot', () => {
    const p = planShots({ f, marks, sesi: 14, leadS: 1.5, cuts: [140], takeLen: 140, klipLen: 150 });
    expect(p.shots[0].klip).toBeCloseTo(30 - 14 - 1.5, 6);
    expect(p.shots[2].klip).toBeNull();
  });

  it('refuses a shot that needs clip from before the session started', () => {
    expect(() => planShots({ f, marks: { ...marks, calib: 10 }, sesi: 14, leadS: 1.5, cuts: [140], takeLen: 140, klipLen: 150 })).toThrow(/needs clip/);
  });

  it('scrolls the wave strip at the clip speed: one window of seconds = the strip width', () => {
    const w = wavePaths(slowTape, 0, 8, 1784, 188).forRange(2, 6);
    expect(w.x0 - w.x1).toBeCloseTo((4 * 1784) / 8, 1);
    expect(w.upper.startsWith('M')).toBe(true);
    expect(w.lower.length).toBeGreaterThan(10);
  });
});

describe('variant-B film: what it says', () => {
  it('shows the provenance label on its own, above every shot, until the close card', () => {
    expect(papan.teks.label).toBe('My own recording, processed by the SmartSpectra SDK in file mode, replayed at 1×');
    expect(tmpl).toMatch(/<div id="label">\{\{label\}\}<\/div>/);
    expect(tmpl).not.toMatch(/#label["']?\s*,\s*\{\s*opacity:\s*0/);
  });

  it('ends on the game sentence and names the two SDK fields under the waves', () => {
    expect(papan.teks.game).toBe('Buntal is a game. It does not diagnose, treat or give health advice.');
    expect(read('video/b/bina.mjs')).toMatch(/breathing\.upperTrace[\s\S]*breathing\.lowerTrace/);
  });

  it('every {{key}} in the template has a text, and every voice line is anchored to a real shot', () => {
    for (const [, k] of tmpl.matchAll(/\{\{(\w+)\}\}/g)) if (k !== 'tempoh') expect(papan.teks).toHaveProperty(k);
    const ids = new Set([...papan.filem.syot.map((s: { id: string }) => s.id), 'tutup']);
    const lines = JSON.parse(read('video/b/skrip.json')).baris.map((b: { id: string }) => b.id);
    expect(papan.filem.suara.map((v: { id: string }) => v.id)).toEqual(lines);
    for (const v of papan.filem.suara) expect(ids.has(v.syot)).toBe(true);
  });

  it('the take replays a tape, and nobody presses breath keys', () => {
    expect(take.env.BUNTAL_INPUT).toBe('tape');
    expect(take.steps.some((s: { hold?: string }) => s.hold)).toBe(false);
  });
});
