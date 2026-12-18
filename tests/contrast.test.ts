import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Text contrast (PRD 4.6: at least 4.5:1) on the S6 card and S7 panel, read from the stylesheet tokens. Panels are
// translucent, so each one is laid over the brightest colours the estuary paints behind it (sunset glow, sun).
const read = (f: string) => readFileSync(resolve(__dirname, '../src/renderer', f), 'utf8');
const css = read('styles.css') + read('panels.css');

type RGBA = [number, number, number, number];
function block(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = new RegExp(`${selector.replace(/[[\]"()]/g, (m) => `\\${m}`)}\\s*\\{([^}]*)\\}`, 'g');
  for (const m of css.matchAll(re)) for (const d of m[1].matchAll(/--([\w-]+):\s*([^;]+);/g)) out[d[1]] = d[2].trim();
  return out;
}
function parse(v: string, vars: Record<string, string>): RGBA {
  const ref = v.match(/^var\(--([\w-]+)\)$/);
  if (ref) return parse(vars[ref[1]], vars);
  const hex = v.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as RGBA;
  const rgb = v.match(/^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/);
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3], rgb[4] ? +rgb[4] : 1];
  throw new Error(`colour not understood: ${v}`);
}
const over = (top: RGBA, under: RGBA): RGBA => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as RGBA;
function lum([r, g, b]: RGBA): number {
  const c = (x: number) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
}
const ratio = (a: RGBA, b: RGBA) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

const base = block(':root');
const modes = { normal: base, high: { ...base, ...block(':root[data-contrast="high"]') } };
const TEXT = ['cream', 'cream-soft', 'sand', 'firefly', 'warn', 'amber', 'wave-chest', 'wave-belly'];

describe('text contrast on the tide card and settings panel (PRD 4.6)', () => {
  for (const [mode, vars] of Object.entries(modes)) {
    it(`${mode}: every text colour is at least 4.5:1 on the panel over the brightest sky`, () => {
      const panel = parse(vars['card-bg'], vars);
      for (const backdrop of ['sky-low', 'sun', 'ink']) {
        const bg = over(panel, parse(vars[backdrop], vars));
        for (const t of TEXT) expect(ratio(parse(vars[t], vars), bg), `${mode} --${t} on --card-bg over --${backdrop}`).toBeGreaterThanOrEqual(4.5);
      }
    });
    it(`${mode}: dark text on the filled controls is at least 4.5:1`, () => {
      const ink = parse(vars.ink, vars);
      for (const fill of ['amber', 'cream']) expect(ratio(ink, parse(vars[fill], vars)), `${mode} ink on --${fill}`).toBeGreaterThanOrEqual(4.5);
    });
  }
  it('high contrast really raises the secondary text', () => {
    const bg = parse(modes.high['card-bg'], modes.high);
    expect(ratio(parse(modes.high['cream-soft'], modes.high), bg)).toBeGreaterThan(ratio(parse(base['cream-soft'], base), parse(base['card-bg'], base)));
  });
});
