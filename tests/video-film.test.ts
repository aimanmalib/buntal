import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The fallback demo film (D23): its data files agree with each other, so a voice line, a cut or a take step can be
// changed in one place without leaving the film half-wired. Shapes only; the texts are free to change.
const root = resolve(__dirname, '..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');
const film = JSON.parse(read('video/filem.json'));
const script = JSON.parse(read('video/skrip.json'));
const take = JSON.parse(read('video/take.json'));
const tmpl = read('video/index.tmpl');

describe('fallback demo film', () => {
  it('voices every script line once, in order, inside the film length', () => {
    const ids = script.baris.map((b: { id: string }) => b.id);
    expect(film.suara.map((s: { id: string }) => s.id)).toEqual(ids);
    const starts = film.suara.map((s: { mula: number }) => s.mula);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    expect(Math.max(...starts)).toBeLessThan(film.tempoh);
  });

  it('says it is a simulation on screen for the whole film', () => {
    expect(film.teks.label).toMatch(/^Simulation/);
    // The label sits outside the shot stack and is never faded out.
    expect(tmpl).toMatch(/<div id="label" class="top">\{\{label\}\}<\/div>/);
    expect(tmpl).not.toMatch(/#label["']?\s*,\s*\{\s*opacity:\s*0/);
  });

  it('every {{key}} in the template has a text in filem.json', () => {
    const keys = [...tmpl.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).filter((k) => k !== 'tempoh');
    for (const k of keys) expect(film.teks).toHaveProperty(k);
  });

  it('cuts stay inside the film and the take', () => {
    const shots = [...tmpl.matchAll(/data-start="([\d.]+)" data-duration="([\d.]+)" data-media-start="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
    expect(shots.length).toBeGreaterThan(5);
    for (const [start, dur] of shots) expect(start + dur).toBeLessThanOrEqual(film.tempoh);
  });

  it('every shot is still playing under the crossfade into the next one, and stays inside the take', () => {
    // Regression: shots used to end exactly on the cut, so each 0.35 s fade-in came up from black.
    const shots = [...tmpl.matchAll(/<div id="(s-[\w-]+)" class="shot"[^>]*><video[^>]*data-start="([\d.]+)" data-duration="([\d.]+)" data-media-start="([\d.]+)"/g)].map(
      (m) => ({ id: m[1], start: +m[2], dur: +m[3], media: +m[4] }),
    );
    const fades = new Map([...tmpl.matchAll(/\["#([\w-]+)", ([\d.]+)\]/g)].map((m) => [m[1], +m[2]]));
    const fade = +(tmpl.match(/opacity: 1, duration: ([\d.]+)/)?.[1] ?? NaN);
    expect(fade).toBe(film.pudar);
    expect(shots.length).toBeGreaterThan(5);
    const order = [...fades.keys()];
    expect(order.slice(0, shots.length - 1)).toEqual(shots.slice(1).map((s) => s.id));
    shots.forEach((s, i) => {
      // The next picture fades in at its own cue (the next shot, or the held still after the last shot).
      const nextAt = fades.get(order[i])!;
      if (i + 1 < shots.length) expect(nextAt).toBe(shots[i + 1].start);
      expect(s.start + s.dur).toBeGreaterThanOrEqual(nextAt + film.pudar - 1e-9);
      expect(s.media + s.dur).toBeLessThanOrEqual(film.ambilan_tempoh);
    });
  });

  it('no shot starts or ends within potong_jarak of a real screen change in the take (ambilan_potong)', () => {
    // Regression (D25): shot edges were picked from marks.json, which drifts from the picture, so a shot could open on
    // the last frames of the previous screen (Start before Settings) or end on the first frames of the next one.
    const cuts: number[] = film.ambilan_potong;
    const gap: number = film.potong_jarak;
    const inside: Record<string, number[]> = film.ambilan_dalam_syot ?? {};
    expect(cuts.length).toBeGreaterThanOrEqual(5);
    expect(gap).toBeGreaterThan(0);
    const shots = [...tmpl.matchAll(/<div id="(s-[\w-]+)" class="shot"[^>]*><video[^>]*data-duration="([\d.]+)" data-media-start="([\d.]+)"/g)].map(
      (m) => ({ id: m[1], dur: +m[2], media: +m[3] }),
    );
    expect(shots.length).toBeGreaterThan(5);
    const bad: string[] = [];
    for (const s of shots) {
      const allowed = inside[s.id] ?? [];
      for (const c of cuts) {
        if (allowed.includes(c)) continue;
        const clear = c <= s.media - gap + 1e-9 || c >= s.media + s.dur + gap - 1e-9;
        if (!clear) bad.push(`${s.id} [${s.media}, ${+(s.media + s.dur).toFixed(3)}] vs cut ${c}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('take steps are all of a known kind and name each mark once', () => {
    const kinds = ['mark', 'wait', 'press', 'focus', 'until', 'hold'];
    for (const s of take.steps) expect(kinds.filter((k) => k in s)).toHaveLength(1);
    const marks = take.steps.filter((s: { mark?: string }) => s.mark).map((s: { mark: string }) => s.mark);
    expect(new Set(marks).size).toBe(marks.length);
    expect(take.env.BUNTAL_INPUT).toBe('sim');
  });
});
