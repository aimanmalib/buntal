// The estuary at dusk (PRD 4.6), drawn procedurally so the shapes stay organic without image assets: a low sun, a far
// line of lumpy mangrove crowns, a berembang tree full of fireflies on the far bank, brackish water with light and
// plankton, and near prop roots framing the bottom corners. A seeded generator keeps every launch identical.
const W = 1600;
const HORIZON = 600;
const SUN_X = 1040;

function rng(seed: number): () => number {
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

/** A treeline of rounded crowns along `base`, closed down to `bottom`. */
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

/** A near mangrove at the frame edge: a trunk rising out of view and arched prop roots reaching down into the water. */
function nearMangrove(r: () => number, x0: number, n: number, dir: 1 | -1): string {
  let d = `M${x0} -10 C${x0 - dir * 20} 300 ${x0 - dir * 10} 520 ${x0 - dir * 30} 700 `;
  for (let i = 0; i < n; i++) {
    const ys = 600 + i * 56 + r() * 20;
    const reach = 110 + i * 70 + r() * 30;
    const x1 = x0 - dir * reach;
    d += `M${f(x0 - dir * 14)} ${f(ys)} C${f(x0 - dir * reach * 0.55)} ${f(ys - 70 - r() * 30)} ${f(x1 + dir * 24)} ${f(ys + 40)} ${f(x1)} 1010 `;
  }
  return d;
}

function berembang(r: () => number, cx: number, cy: number): { crown: string; fireflies: string } {
  let crown = `<path d="M${cx - 8} ${HORIZON + 30} C${cx - 4} ${cy + 120} ${cx + 10} ${cy + 60} ${cx + 4} ${cy + 10} L${cx + 18} ${cy + 10} C${cx + 22} ${cy + 70} ${cx + 12} ${cy + 130} ${cx + 16} ${HORIZON + 30} Z"/>`;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const rad = 46 + r() * 40;
    const ex = cx + Math.cos(a) * (70 + r() * 50);
    const ey = cy - 10 + Math.sin(a) * (34 + r() * 18);
    crown += `<ellipse cx="${f(ex)}" cy="${f(ey)}" rx="${f(rad)}" ry="${f(rad * 0.72)}"/>`;
  }
  let fireflies = '';
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r());
    const x = cx + Math.cos(a) * d * 170;
    const y = cy - 6 + Math.sin(a) * d * 76;
    // Rhythm classes, not inline styles: the page CSP allows no style attributes.
    fireflies += `<g class="ff ff${i % 5}"><circle cx="${f(x)}" cy="${f(y)}" r="7" class="halo"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(1.8 + r() * 1.4)}"/></g>`;
  }
  return { crown, fireflies };
}

export function worldSvg(seed = 7): string {
  const r = rng(seed);
  const far = canopy(r, HORIZON - 34, HORIZON + 40, 70, 150, 26);
  const mid = canopy(r, HORIZON + 8, HORIZON + 44, 110, 220, 18);
  const tree = berembang(r, 1420, 430);
  let glints = '';
  for (let i = 0; i < 9; i++) {
    const w = 160 - i * 14 + r() * 40;
    glints += `M${f(SUN_X - w / 2 + (r() - 0.5) * 30)} ${HORIZON + 58 + i * 26}h${f(w)} `;
  }
  let plankton = '';
  for (let i = 0; i < 40; i++) plankton += `<circle cx="${f(r() * W)}" cy="${f(HORIZON + 120 + r() * 380)}" r="${f(1 + r() * 1.6)}"/>`;
  const mangrove = nearMangrove(r, 1596, 4, 1);
  return `<svg class="world" viewBox="0 0 ${W} 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--sky-top)"/>
      <stop offset=".45" stop-color="var(--sky-mid)"/>
      <stop offset=".62" stop-color="var(--sky-low)"/>
    </linearGradient>
    <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--water-top)"/>
      <stop offset=".5" stop-color="var(--ink)"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${HORIZON + 40}" fill="url(#sky)"/>
  <circle cx="${SUN_X}" cy="${HORIZON - 130}" r="44" fill="var(--sun)"/>
  <path d="${far}" fill="var(--far)"/>
  <g class="berembang" fill="var(--near)">${tree.crown}</g>
  <path d="${mid}" fill="var(--near)"/>
  <rect y="${HORIZON + 40}" width="${W}" height="${1000 - HORIZON - 40}" fill="url(#water)"/>
  <path class="glints" d="${glints}" stroke="var(--sun)" stroke-width="3" stroke-linecap="round" opacity=".55"/>
  <g class="plankton" fill="var(--firefly)">${plankton}</g>
  <g class="fireflies" fill="var(--firefly)">${tree.fireflies}</g>
  <g class="roots" fill="none" stroke="var(--root)" stroke-linecap="round">
    <path d="${mangrove}" stroke-width="10"/>
  </g>
</svg>`;
}
