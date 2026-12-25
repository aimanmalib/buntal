// Variant-B demo film (video/b/): the clip, the tape and the game must stay on one clock, shots stay off real screen
// changes, and the film says where its picture comes from for its whole length.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cardHtml, codeParts } from '../video/b/cards.mjs';
import { checkH1, cropFilter, mergePapan, mergeTake, shownSize } from '../video/b/papan.mjs';
import { lateMarks, placeVoices, planShots, planVoices, wavePaths } from '../video/b/plan.mjs';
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

  it('carries the last validation report into a clip that starts after it', () => {
    const out = retime([...slowTape, { k: 'validation', at: 9500, ts: 1.5e6, code: 4 }, { k: 'validation', at: 30000, ts: 6e6, code: 7 }], 2, 5, 1500);
    expect(out.filter((e) => e.k === 'validation')).toEqual([{ k: 'validation', at: 1500, ts: 2e6, code: 4 }]);
    expect(out.findIndex((e) => e.k === 'validation')).toBeLessThan(out.findIndex((e) => e.k === 'metrics'));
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
      expect(Math.abs(c - s.media!)).toBeGreaterThanOrEqual(f.potong_jarak - 1e-9);
      expect(Math.abs(c - (s.media! + s.dur))).toBeGreaterThanOrEqual(f.potong_jarak - 1e-9);
    }
    p.shots.slice(1).forEach((s: { start: number }, i: number) => expect(p.shots[i].start + p.shots[i].dur).toBeGreaterThanOrEqual(s.start + f.pudar - 1e-9));
    expect(p.tempoh).toBeGreaterThanOrEqual(p.close + f.tutup_s);
  });

  it('puts the clip second that matches the take second beside the game, and none on a full-frame shot', () => {
    const p = planShots({ f, marks, sesi: 14, leadS: 1.5, cuts: [140], takeLen: 140, klipLen: 150 });
    expect(p.shots[0].klip).toBeCloseTo(30 - 14 - 1.5, 6);
    expect(p.shots[2].klip).toBeNull();
  });

  it('leaves a neighbouring screen out when a mark sits up to potong_dekat from the picture', () => {
    // The real change to calib is 0.5 s after its mark, and the next screen comes 0.4 s before the shot would end.
    const p = planShots({ f, marks, sesi: 14, leadS: 1.5, cuts: [30.5, 61.95, 140], takeLen: 140, klipLen: 150 });
    expect(p.shots[0].media).toBeCloseTo(30.6, 6);
    expect(p.shots[0].media! + p.shots[0].dur).toBeCloseTo(61.85, 6);
  });

  it('notices a take whose picture came seconds after its marks', () => {
    // Measured in rehearsal: level opened at 75.1 s, the capture showed it at 79.9 s.
    const m = { consent: 8.5, calib: 32.3, 'calib-result': 66.2, level: 75.1, level2: 145.2 };
    const screens = { consent: 'consent', calib: 'calib', 'calib-result': 'calib', level: 'l1', level2: 'l2' };
    const limits = papan.filem.tanda_lewat;
    expect(lateMarks(m, screens, [9.4, 32.5, 79.9, 190], limits)).toEqual(['level']);
    expect(lateMarks(m, screens, [8.5, 32.5, 75.6, 190], limits)).toEqual([]);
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

const base = { potong_jarak: 0.1, leadS: 1.5, sesi: 10 };
// Three kinds of clip the kit must take without new code: [marks, screens, clip seconds].
const takes = {
  guided: { marks: { consent: 4, calib: 25, 'calib-result': 62, level: 68, 'level-end': 130, level2: 136, settings: 165 }, screens: { level: 'l1', level2: 'l2' }, klipLen: 170 },
  'calibration failed': { marks: { consent: 4, calib: 25, 'calib-result': 62, level: 68, 'level-end': 130, settings: 140 }, screens: { level: 'l2' }, klipLen: 170 },
  'waist out of the picture': { marks: { consent: 4, level: 26, 'level-end': 88, settings: 95 }, screens: { level: 'l2' }, klipLen: 90 },
};
const baris = JSON.parse(read('video/b/skrip.json')).baris;
function film(kind: keyof typeof takes, h1: unknown = null) {
  const { marks, screens, klipLen } = takes[kind];
  const f = papan.filem;
  const facts = { marks, screens, h1 };
  const plan = planShots({ f, ...facts, sesi: base.sesi, leadS: base.leadS, cuts: [200], takeLen: 200, klipLen });
  return { plan, voices: planVoices({ f, baris, shots: plan.shots, close: plan.close, tempoh: plan.tempoh, ...facts }) };
}
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe('variant-B film: one set of defaults for every kind of clip', () => {
  it.each(Object.keys(takes) as (keyof typeof takes)[])('%s: within the length limit, and ends on settings, code, terminal', (kind) => {
    const { plan, voices } = film(kind);
    expect(plan.tempoh).toBeLessThanOrEqual(papan.filem.maks_s);
    expect(ids(plan.shots).slice(-4)).toEqual(['s-consent', 's-settings', 's-kod', 's-terminal']);
    expect(ids(voices.suara)).toEqual(ids(voices.lines));
    for (const v of voices.suara) expect(v.mula).toBeLessThan(v.tamat);
  });

  it('shows and says only what the take has', () => {
    const guided = film('guided');
    expect(ids(guided.plan.shots)).toContain('s-level2');
    expect(ids(guided.voices.lines)).toEqual(expect.arrayContaining(['calib', 'level', 'river2']));
    expect(ids(guided.voices.lines)).not.toContain('river');
    const failed = film('calibration failed');
    expect(ids(failed.plan.shots)).not.toContain('s-level2');
    expect(ids(failed.voices.lines)).toContain('river');
    expect(ids(failed.voices.lines)).not.toContain('level');
    const chest = film('waist out of the picture');
    expect(ids(chest.plan.shots)).not.toContain('s-calib');
    expect(ids(chest.voices.lines)).toEqual(expect.arrayContaining(['two', 'river']));
    expect(ids(chest.voices.lines)).not.toContain('calib');
  });

  it('says the H1 numbers when the clip file has them, and leaves no empty slot when it does not', () => {
    const line = film('guided', { chest: [9, 11], belly: [13, 15] }).voices.lines.find((l: { id: string }) => l.id === 'h1');
    expect(line.sari).toContain('9 of 11 chest breaths and 13 of 15 belly breaths');
    const without = film('guided').voices.lines;
    expect(ids(without)).not.toContain('h1');
    expect(JSON.stringify(without)).not.toContain('{{');
  });

  it('refuses a film longer than maks_s', () => {
    const f = { ...papan.filem, maks_s: 60 };
    expect(() => planShots({ f, ...takes.guided, h1: null, sesi: 10, leadS: 1.5, cuts: [200], takeLen: 200 })).toThrow(/maks_s/);
  });

  it('moves a voice line behind the one before it, and refuses one pushed out of its shot', () => {
    const lines = [{ id: 'a', mula: 1, tamat: 10 }, { id: 'b', mula: 3, tamat: 10 }];
    expect(placeVoices(lines, { a: 4, b: 2 }, 0.4, 20).map((v: { mula: number }) => v.mula)).toEqual([1, 5.4]);
    expect(() => placeVoices(lines, { a: 9.5, b: 2 }, 0.4, 20)).toThrow(/after its shot/);
  });
});

describe('variant-B film: the clip file', () => {
  const landscape = { width: 1920, height: 1080 };
  const box = { x: 560, y: 380, w: 800, h: 600 };

  it('changes only the keys it names, and refuses a misspelt one', () => {
    const own = mergePapan(papan, { klip: { dari: 30, potong: box }, h1: { chest: [9, 11], belly: [13, 15] }, take: { env: { BUNTAL_ROUND_S: '45' } }, teks: { label: 'Rehearsal' } });
    expect(own.klip).toEqual({ ...papan.klip, dari: 30, potong: box });
    expect(own.filem).toEqual(papan.filem);
    expect(own.teks.game).toBe(papan.teks.game);
    expect(mergeTake(take, own.take)).toEqual({ ...take, env: { ...take.env, BUNTAL_ROUND_S: '45' } });
    expect(() => mergePapan(papan, { klip: { potng: box } })).toThrow(/klip\.potng/);
  });

  it('crops landscape and upright clips in the pixels a player shows', () => {
    expect(cropFilter(box, [800, 600], landscape)).toMatch(/^crop=800:600:560:380,scale=800:600/);
    const upright = shownSize({ width: 1920, height: 1080, side_data_list: [{ rotation: -90 }] });
    expect(upright).toEqual({ width: 1080, height: 1920 });
    expect(shownSize(landscape)).toEqual(landscape);
    expect(cropFilter({ x: 100, y: 900, w: 900, h: 675 }, [800, 600], upright)).toContain('crop=900:675:100:900');
    // The same box is outside the landscape picture, so a clip read the wrong way round stops the run.
    expect(() => cropFilter({ x: 100, y: 900, w: 900, h: 675 }, [800, 600], landscape)).toThrow(/does not fit/);
  });

  it.each([{ x: 1200 }, { y: 500 }, { x: -2 }, { w: 0 }, { h: 600.5 }])('refuses a box that leaves the picture or is not whole pixels: %o', (bad) => {
    expect(() => cropFilter({ ...box, ...bad }, [800, 600], landscape)).toThrow(/does not fit/);
  });

  it('has no default crop, because the default could show my face', () => {
    expect(papan.klip.potong).toBeNull();
    expect(() => cropFilter(papan.klip.potong, papan.klip.saiz, landscape)).toThrow(/not set/);
  });

  it('refuses H1 numbers that cannot be right', () => {
    expect(checkH1(null)).toBeNull();
    expect(() => checkH1({ chest: [12, 11], belly: [1, 2] })).toThrow(/chest/);
    expect(() => checkH1({ chest: [1, 2] })).toThrow(/belly/);
  });
});

describe('variant-B film: the code and terminal cards', () => {
  it('quotes the four metrics and the SDK options from the files the app runs', () => {
    const [cfg, opts] = codeParts(root);
    const metrics = JSON.parse(read('config/game.json')).sdk.requestedMetrics;
    for (const m of metrics) expect(cfg.lines[0]).toContain(`"${m}"`);
    expect(opts.lines.join('\n')).toMatch(/requestedMetrics[\s\S]*enableTelemetry: false[\s\S]*enableAccumulatedOutput: false/);
  });

  it('shows commands that exist, and labels the simulator picture', () => {
    const t = JSON.parse(read('video/b/terminal.json'));
    expect(t.baris.filter((b: { cmd?: string }) => b.cmd).map((b: { cmd: string }) => b.cmd)).toEqual(['npm ci', 'npm run sim']);
    expect(t.baris.map((b: { out?: string }) => b.out)).toContain(`> ${JSON.parse(read('package.json')).scripts.sim}`);
    expect(cardHtml('terminal', root, t)).toContain('<figcaption>Simulation</figcaption>');
  });
});

describe('variant-B film: what it says', () => {
  it('shows the provenance label on its own for every second of clip and game', () => {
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
    const known = new Set([...papan.filem.syot.map((s: { id: string }) => s.id), 'tutup']);
    const lines = JSON.parse(read('video/b/skrip.json')).baris.map((b: { id: string }) => b.id);
    expect(papan.filem.suara.map((v: { id: string }) => v.id)).toEqual(lines);
    for (const v of papan.filem.suara) for (const id of v.syot) expect(known.has(id)).toBe(true);
  });

  it('the take replays a tape, and nobody presses breath keys', () => {
    expect(take.env.BUNTAL_INPUT).toBe('tape');
    expect(take.steps.some((s: { hold?: string }) => s.hold)).toBe(false);
  });
});
