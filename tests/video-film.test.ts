import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cardHtml } from '../video/b/cards.mjs';
import { talkRuns } from '../video/b/plan.mjs';

// The fallback demo film (D23): its data files agree with each other, so a voice line, a cut or a take step can be
// changed in one place without leaving the film half-wired. Shapes only; the texts are free to change.
const root = resolve(__dirname, '..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');
const film = JSON.parse(read('video/filem.json'));
const script = JSON.parse(read('video/skrip.json'));
const take = JSON.parse(read('video/take.json'));
const real = JSON.parse(read('video/nyata.json'));
const tmpl = read('video/index.tmpl');
// The film's pictures in order: the first shot, then every entry of the crossfade list with its second.
const cues = [{ id: 's-hook-chest', at: 0 }, ...[...tmpl.matchAll(/\["#([\w-]+)", ([\d.]+)\](?=[,\]])(?=[^\n]*\.forEach\(\(\[id, at\], i, all\))/g)].map((m) => ({ id: m[1], at: +m[2] }))];
/** The videos inside one picture. */
const videos = (id: string) =>
  [...(tmpl.match(new RegExp(`<div id="${id}" class="(?:shot|over)[\\s\\S]*?(?=<div id=)`))?.[0] ?? '').matchAll(/<video[^>]*src="([^"]+)" data-start="([\d.]+)" data-duration="([\d.]+)" data-media-start="([\d.]+)"/g)].map((m) => ({
    src: m[1], start: +m[2], dur: +m[3], media: +m[4],
  }));

describe('fallback demo film', () => {
  it('voices every script line once, in order, inside the film length', () => {
    const ids = script.baris.map((b: { id: string }) => b.id);
    expect(film.suara.map((s: { id: string }) => s.id)).toEqual(ids);
    const starts = film.suara.map((s: { mula: number }) => s.mula);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    expect(Math.max(...starts)).toBeLessThan(film.tempoh);
  });

  it('labels the simulator as a simulation, and my own clip as a file-mode recording and never as live', () => {
    expect(film.teks.label).toMatch(/^Simulation/);
    // The simulator label sits outside the shot stack and is never faded out; only the layers above can cover it.
    expect(tmpl).toMatch(/<div id="label" class="top"[^>]*>\{\{label\}\}<\/div>/);
    expect(tmpl).not.toMatch(/#label["']?\s*,\s*\{\s*opacity:\s*0/);
    expect(film.teks.label_klip).toMatch(/^My own clip from 15 December, .*in file mode$/);
    // The own-clip layer carries its label and its note itself, and neither is ever faded on its own.
    const layer = /<div id="s-real" class="over">[\s\S]*?\n {6}<\/div>/.exec(tmpl)?.[0] ?? '';
    expect(layer).toMatch(/<div class="top own"[^>]*>\{\{label_klip\}\}<\/div>/);
    expect(layer).toContain('<div class="note">{{nota_klip}}</div>');
    expect(tmpl).not.toMatch(/tl\.\w+\("[^"]*\.(own|note)/);
    const clipWords = [film.teks.label_klip, film.teks.nota_klip, script.baris.find((b: { id: string }) => b.id === 'real').sari].join(' ');
    expect(clipWords).not.toMatch(/\blive\b/i);
    for (const v of tmpl.matchAll(/<video[^>]*>/g)) expect(v[0]).toContain(' muted ');
  });

  it('plays my clip and the app on the same clip second, with the waves scrolling at that speed', () => {
    const [clip, game] = videos('s-real');
    const { dari, tempoh, saat_gelombang } = real.potongan;
    expect([clip.src, game.src]).toEqual(['assets/nyata-klip.mp4', 'assets/nyata-app.mp4']);
    for (const v of [clip, game]) expect([v.media, v.dur]).toEqual([dari, tempoh]);
    expect(clip.start).toBe(game.start);
    const scroll = /"#s-real \.waves img", \{ x: 0 \}, \{ x: (-[\d.]+), duration: ([\d.]+)[^}]*\}, ([\d.]+)\)/.exec(tmpl)!.slice(1).map(Number);
    expect(scroll[0]).toBeCloseTo((-tempoh * real.jalur.lebar) / saat_gelombang, 1);
    expect(scroll.slice(1)).toEqual([tempoh, clip.start]);
  });

  it('draws talking from the samples as they are: a no ends a stretch, and so does a hole in the samples', () => {
    const t = (s: number, d: boolean) => ({ k: 'metrics', talking: [{ t: s * 1e6, d }] });
    expect(talkRuns([t(2, true), t(2.1, true), t(2.2, false), t(2.3, true), t(4, true), t(4.1, true)], 1)).toEqual([[1, expect.closeTo(1.2)], [expect.closeTo(1.3), expect.closeTo(1.3)], [3, expect.closeTo(3.1)]]);
  });

  it('the code and terminal cards say what the code and the recorded commands say', () => {
    expect(tmpl).toContain(`<div id="s-kod" class="over card c-kod">${cardHtml('kod', root, null)}</div>`);
    expect(tmpl).toContain(`<div id="s-terminal" class="over card c-terminal">${cardHtml('terminal', root, JSON.parse(read('video/b/terminal.json')))}</div>`);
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
    const fade = +(tmpl.match(/opacity: 1, duration: ([\d.]+)/)?.[1] ?? NaN);
    expect(fade).toBe(film.pudar);
    expect(cues.length).toBeGreaterThan(15);
    expect(cues.map((c) => c.at)).toEqual(cues.map((c) => c.at).sort((x, y) => x - y));
    // Every picture drawn in the template is on the crossfade list, once.
    const drawn = [...tmpl.matchAll(/<div id="([\w-]+)" class="(?:shot|over)/g)].map((m) => m[1]);
    expect(cues.map((c) => c.id).filter((id) => id !== 'close').sort()).toEqual(drawn.sort());
    cues.forEach(({ id, at }, i) => {
      for (const v of videos(id)) {
        expect(v.start, id).toBe(at);
        expect(v.start + v.dur, id).toBeGreaterThanOrEqual(cues[i + 1].at + film.pudar - 1e-9);
        if (v.src === 'assets/take.mp4') expect(v.media + v.dur, id).toBeLessThanOrEqual(film.ambilan_tempoh);
      }
    });
    expect(cues.filter((c) => videos(c.id).length).length).toBeGreaterThan(10);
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
    const kinds = ['mark', 'wait', 'press', 'focus', 'until', 'hold', 'click'];
    for (const s of [...take.steps, ...real.steps]) expect(kinds.filter((k) => k in s)).toHaveLength(1);
    const marks = take.steps.filter((s: { mark?: string }) => s.mark).map((s: { mark: string }) => s.mark);
    expect(new Set(marks).size).toBe(marks.length);
    expect(take.env.BUNTAL_INPUT).toBe('sim');
    // The own-clip take replays the tape: nobody holds a breath key in it.
    expect(real.env.BUNTAL_INPUT).toBe('tape');
    expect(real.steps.some((s: { hold?: string }) => s.hold)).toBe(false);
    expect(real.steps.map((s: { mark?: string }) => s.mark)).toContain(real.siap);
  });
});
