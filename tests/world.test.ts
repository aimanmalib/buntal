import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import config from '../config/game.json';
import { layerOffset, Travel } from '../src/renderer/parallax';
import { blink, buildWorld, LAYERS, W, WATER, type Token } from '../src/renderer/world';
import { bubbleStarts, cueNotes, type Cue } from '../src/renderer/sound';

const css = readFileSync(resolve(__dirname, '../src/renderer/styles.css'), 'utf8');

describe('estuary world (PRD 4.6)', () => {
  it('is the same on every launch and differs by seed', () => {
    expect(JSON.stringify(buildWorld(7))).toBe(JSON.stringify(buildWorld(7)));
    expect(JSON.stringify(buildWorld(8))).not.toBe(JSON.stringify(buildWorld(7)));
  });

  it('has three parallax layers whose colours are all stylesheet tokens', () => {
    const w = buildWorld();
    expect(Object.keys(w.tiles).sort()).toEqual([...LAYERS].sort());
    const used = new Set<Token>(['firefly', 'sun']);
    for (const n of LAYERS) for (const s of w.tiles[n]) used.add(s.color);
    for (const t of used) expect(css, `--${t}`).toMatch(new RegExp(`--${t}:\\s*#`));
  });

  it('keeps plankton under water and fireflies above it, with no style attributes in the sky (CSP)', () => {
    const w = buildWorld();
    for (const p of w.plankton) expect(p.y).toBeGreaterThan(WATER);
    for (const f of w.fireflies) expect(f.y).toBeLessThan(WATER);
    expect(w.sky).not.toMatch(/style=/);
    expect(w.sky).not.toMatch(/https?:/);
  });

  it('matches the water line to the 64 % stop of the sky-and-water background', () => {
    expect(WATER / 1000).toBe(0.64);
    expect(css).toMatch(/var\(--sky-low\) 64%, var\(--water-top\) 64%/);
  });

  it('blinks lights between the low level and full brightness', () => {
    const l = buildWorld().fireflies[0];
    const xs = Array.from({ length: 200 }, (_, i) => blink(l, (i / 200) * l.periodS, 0.15));
    expect(Math.min(...xs)).toBeCloseTo(0.15, 2);
    expect(Math.max(...xs)).toBeCloseTo(1, 2);
  });
});

describe('parallax travel', () => {
  it('wraps each layer within one tile and scales by depth', () => {
    const tile = 1280;
    expect(layerOffset(0, 1, tile)).toBe(0);
    expect(layerOffset(100, 1, tile)).toBe(-100);
    expect(layerOffset(100, 0.3, tile)).toBeCloseTo(-30);
    expect(layerOffset(tile + 5, 1, tile)).toBeCloseTo(-5);
    expect(layerOffset(-5, 1, tile)).toBeCloseTo(-(tile - 5));
    for (const t of [0, 7, 999, 12345.6, -40]) {
      const o = layerOffset(t, 1, tile);
      expect(o).toBeLessThanOrEqual(0);
      expect(o).toBeGreaterThan(-tile);
    }
    expect(layerOffset(50, 1, 0)).toBe(0);
  });

  it('drifts at a speed, then follows a distance without jumping', () => {
    const tr = new Travel(10);
    tr.step(2);
    expect(tr.value).toBe(20);
    tr.follow(0);
    expect(tr.step(0.016)).toBe(20);
    tr.follow(15);
    expect(tr.step(0.016)).toBe(35);
    tr.drift(0);
    expect(tr.step(1)).toBe(35);
  });

  it('far layers move less than near ones (config)', () => {
    const d = config.ui.parallax.depth;
    expect(d.far).toBeLessThan(d.mid);
    expect(d.mid).toBeLessThan(d.near);
    expect(W).toBe(1600);
  });
});

describe('sound cues', () => {
  it('schedules every configured cue from config, audible and in order', () => {
    for (const cue of Object.keys(config.sound.cues) as Cue[]) {
      const notes = cueNotes(cue, config.sound);
      expect(notes.length, cue).toBeGreaterThan(0);
      notes.forEach((n, i) => {
        expect(n.atS).toBeCloseTo(i * config.sound.cues[cue].stepS);
        expect(n.hz).toBeGreaterThan(20);
        expect(n.gain).toBeGreaterThan(0);
        expect(n.gain).toBeLessThanOrEqual(1);
      });
    }
  });

  it('has a caption in both languages for every cue and for the pad and the current', async () => {
    const en = (await import('../lang/en.json')).default as Record<string, string>;
    const ms = (await import('../lang/ms.json')).default as Record<string, string>;
    for (const key of [...Object.keys(config.sound.cues), 'pad', 'flow']) {
      expect(en[`sound.${key}`], key).toBeTruthy();
      expect(ms[`sound.${key}`], key).toBeTruthy();
    }
  });

  it('spaces hiccup bubbles by the configured gap', () => {
    expect(bubbleStarts(3, config.sound)).toEqual([0.12, 0.12 + config.sound.bubble.gapS, 0.12 + 2 * config.sound.bubble.gapS]);
  });
});
