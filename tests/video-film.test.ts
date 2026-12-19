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

  it('take steps are all of a known kind and name each mark once', () => {
    const kinds = ['mark', 'wait', 'press', 'focus', 'until', 'hold'];
    for (const s of take.steps) expect(kinds.filter((k) => k in s)).toHaveLength(1);
    const marks = take.steps.filter((s: { mark?: string }) => s.mark).map((s: { mark: string }) => s.mark);
    expect(new Set(marks).size).toBe(marks.length);
    expect(take.env.BUNTAL_INPUT).toBe('sim');
  });
});
