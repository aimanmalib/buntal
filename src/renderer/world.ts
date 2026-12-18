// The estuary at dusk (PRD 4.6), generated procedurally so the shapes stay organic without image assets. This module
// is pure data: a still sky (the sun, as SVG) and three parallax layers as path shapes and point lights. The canvas
// renderer (estuary.ts) paints each layer tile once and slides it; lights (fireflies, plankton, sun glints) are drawn
// live on top. Sky and water colours are a CSS background on the host (styles.css). All geometry is in tile units:
// one tile is W x H and fills the window height. A seeded generator keeps every launch identical.
export const W = 1600;
export const H = 1000;
export const HORIZON = 600;
/** Water line: everything below is water. Must match the 64 % stop of the .world background. */
export const WATER = HORIZON + 40;
const SUN_X = 1040;

export type LayerName = 'far' | 'mid' | 'near';
export const LAYERS: readonly LayerName[] = ['far', 'mid', 'near'];

/** A CSS colour token name (without the leading --), resolved from the stylesheet at paint time. */
export type Token = 'far' | 'near' | 'root' | 'firefly' | 'sun';

export interface Shape {
  /** SVG path data (Path2D accepts it as is). */
  d: string;
  color: Token;
  /** Stroke width; absent = filled. */
  stroke?: number;
  alpha?: number;
  /** Drawn mirrored about the water line and squashed: its reflection. */
  reflect?: boolean;
}

export interface Light {
  x: number;
  y: number;
  r: number;
  /** Glow halo around the core. */
  glow: boolean;
  /** Blink period and phase, in seconds. */
  periodS: number;
  phaseS: number;
}

export interface WorldData {
  sky: string;
  tiles: Record<LayerName, Shape[]>;
  /** Lights painted with a layer: fireflies on the mid bank (with reflections), plankton in the near water. */
  fireflies: Light[];
  plankton: Light[];
  /** Sun glints on the water: horizontal strokes that sway a little. */
  glints: Array<{ x: number; y: number; w: number }>;
  sunX: number;
}

/** How reflections squash: the mirror image is this tall relative to what casts it. */
export const REFLECT_SCALE = 0.45;
export const REFLECT_ALPHA = 0.38;

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n: number) => n.toFixed(1);

/** An ellipse as path data (two arcs), so every shape is one Path2D. */
export function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  return `M${f(cx - rx)} ${f(cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;
}

/** A treeline of rounded crowns along `base`, closed down to `bottom`. It overruns the tile by 40 units each side so
 * neighbouring copies overlap and the seam never shows. */
function canopy(r: () => number, base: number, bottom: number, minW: number, maxW: number, lift: number): string {
  let x = -40;
  let d = `M${x} ${bottom} L${x} ${base}`;
  while (x < W + 40) {
    const w = minW + r() * (maxW - minW);
    const y = base - r() * lift;
    const ry = w * (0.32 + r() * 0.3);
    d += ` L${f(x)} ${f(y)} a${f(w / 2)} ${f(ry)} 0 0 1 ${f(w)} 0`;
    x += w * (0.62 + r() * 0.2);
  }
  return `${d} L${W + 40} ${bottom} Z`;
}

/** A near mangrove: a trunk rising out of view and arched prop roots reaching down into the water. */
function nearMangrove(r: () => number, x0: number, n: number): string {
  let d = `M${x0} -10 C${x0 - 20} 300 ${x0 - 10} 520 ${x0 - 30} 700 `;
  for (let i = 0; i < n; i++) {
    const ys = 600 + i * 56 + r() * 20;
    const reach = 110 + i * 70 + r() * 30;
    const x1 = x0 - reach;
    d += `M${f(x0 - 14)} ${f(ys)} C${f(x0 - reach * 0.55)} ${f(ys - 70 - r() * 30)} ${f(x1 + 24)} ${f(ys + 40)} ${f(x1)} 1010 `;
  }
  return d;
}

function berembang(r: () => number, cx: number, cy: number): { crown: string; fireflies: Light[] } {
  let crown = `M${cx - 8} ${HORIZON + 30} C${cx - 4} ${cy + 120} ${cx + 10} ${cy + 60} ${cx + 4} ${cy + 10} L${cx + 18} ${cy + 10} C${cx + 22} ${cy + 70} ${cx + 12} ${cy + 130} ${cx + 16} ${HORIZON + 30} Z`;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const rad = 46 + r() * 40;
    crown += ellipsePath(cx + Math.cos(a) * (70 + r() * 50), cy - 10 + Math.sin(a) * (34 + r() * 18), rad, rad * 0.72);
  }
  const fireflies: Light[] = [];
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r());
    fireflies.push({
      x: cx + Math.cos(a) * d * 170,
      y: cy - 6 + Math.sin(a) * d * 76,
      r: 1.8 + r() * 1.4,
      glow: true,
      periodS: 3.6 + r() * 2.8,
      phaseS: r() * 6,
    });
  }
  return { crown, fireflies };
}

export function buildWorld(seed = 7): WorldData {
  const r = rng(seed);
  const far = canopy(r, HORIZON - 34, WATER, 70, 150, 26);
  const mid = canopy(r, HORIZON + 8, HORIZON + 44, 110, 220, 18);
  const tree = berembang(r, 1420, 430);
  const glints: WorldData['glints'] = [];
  for (let i = 0; i < 9; i++) {
    const w = 160 - i * 14 + r() * 40;
    glints.push({ x: SUN_X - w / 2 + (r() - 0.5) * 30, y: HORIZON + 58 + i * 26, w });
  }
  const plankton: Light[] = [];
  for (let i = 0; i < 46; i++) {
    const big = i % 6 === 0;
    plankton.push({ x: r() * W, y: WATER + 90 + r() * 300, r: big ? 2.6 + r() * 1.4 : 1.2 + r() * 1.6, glow: big, periodS: 2.8 + r() * 2.6, phaseS: r() * 5 });
  }
  const sky = `<svg class="layer layer-sky" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMin meet" aria-hidden="true" focusable="false">
  <defs><radialGradient id="sun-halo"><stop offset="0" stop-color="var(--sun)" stop-opacity=".45"/><stop offset="1" stop-color="var(--sun)" stop-opacity="0"/></radialGradient></defs>
  <circle cx="${SUN_X}" cy="${HORIZON - 130}" r="210" fill="url(#sun-halo)"/>
  <circle cx="${SUN_X}" cy="${HORIZON - 130}" r="44" fill="var(--sun)"/>
</svg>`;
  return {
    sky,
    sunX: SUN_X,
    glints,
    fireflies: tree.fireflies,
    plankton,
    tiles: {
      far: [{ d: far, color: 'far' }],
      mid: [
        { d: mid, color: 'near', reflect: true, alpha: REFLECT_ALPHA },
        { d: tree.crown, color: 'near', reflect: true, alpha: REFLECT_ALPHA },
        { d: tree.crown, color: 'near' },
        { d: mid, color: 'near' },
      ],
      near: [
        { d: nearMangrove(r, 1560, 4), color: 'root', stroke: 10 },
      ],
    },
  };
}

/** Brightness of a blinking light at time t: a soft pulse between `low` and 1. */
export function blink(l: Light, tS: number, low = 0.15): number {
  const p = (((tS + l.phaseS) % l.periodS) + l.periodS) % l.periodS / l.periodS;
  return low + (1 - low) * (0.5 - 0.5 * Math.cos(p * Math.PI * 2));
}
