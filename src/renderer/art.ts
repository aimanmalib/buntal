// Authored SVG for the screens: the brand mark, Buntal, the estuary at dusk, the framing guide and the calibration
// figure. Static markup only (no script); colours come from CSS custom properties so themes and high contrast follow.

/** Small brand mark for the header: a pufferfish outline. */
export const MARK = `<svg class="mark" viewBox="0 0 40 32" aria-hidden="true" focusable="false">
  <path d="M30 16c0 7-6 12-13.5 12S3 23 3 16 9 4 16.5 4 30 9 30 16Z" fill="var(--sand)"/>
  <path d="M29 16l9-6v12z" fill="var(--sand)"/>
  <circle cx="11" cy="13" r="2.6" fill="var(--ink)"/>
  <path d="M8 21c3 2 7 2 10 0" stroke="var(--ink)" stroke-width="1.8" fill="none" stroke-linecap="round"/>
</svg>`;

/** Buntal. The body morphs with --puff (0..1: an oval at rest, a full ball at 1); spikes fade in above 70 %; the
 * face follows data-mood on the parent: calm (blinks), hiccup, sleepy (PRD 4.6). */
export const BUNTAL = `<svg class="buntal" viewBox="0 0 240 200" aria-hidden="true" focusable="false">
  <g class="buntal-tail"><path d="M182 100l46-34c6 22 6 46 0 68z" fill="var(--sand-deep)"/></g>
  <g class="buntal-body">
    <g class="buntal-spikes" stroke="var(--sand-deep)" stroke-width="4" stroke-linecap="round">
      <path d="M100 22v-14M140 26l6-13M62 36l-9-11M180 58l12-7M40 72l-13-4M38 128l-13 5M62 166l-9 11M102 180v13M142 176l7 12M178 148l11 8"/>
    </g>
    <ellipse cx="108" cy="100" rx="80" ry="76" fill="var(--sand)"/>
    <path d="M40 120c20 46 116 54 140 4-14 34-122 40-140-4z" fill="var(--belly)"/>
    <g fill="var(--sand-deep)" opacity=".55">
      <circle cx="120" cy="50" r="6"/><circle cx="148" cy="70" r="5"/><circle cx="96" cy="40" r="4"/>
      <circle cx="160" cy="98" r="4.5"/><circle cx="138" cy="44" r="3.5"/>
    </g>
    <path class="buntal-fin" d="M120 104c18-4 30 6 34 20-16 2-28-6-34-20z" fill="var(--sand-deep)"/>
    <g class="face face-calm">
      <circle cx="70" cy="84" r="15" fill="var(--cream)"/>
      <circle cx="66" cy="86" r="8.5" fill="var(--ink)"/>
      <circle cx="63" cy="82" r="2.6" fill="var(--cream)"/>
      <ellipse class="lid" cx="70" cy="84" rx="16.5" ry="16.5" fill="var(--sand)"/>
      <path d="M40 112c6 6 14 6 20 0" stroke="var(--ink)" stroke-width="4" fill="none" stroke-linecap="round"/>
    </g>
    <g class="face face-hiccup" fill="none" stroke="var(--ink)" stroke-linecap="round" stroke-linejoin="round">
      <path d="M60 76l16 8-16 8" stroke-width="4.5"/>
      <ellipse cx="48" cy="114" rx="5" ry="6.5" stroke-width="3.5"/>
      <path d="M86 64l4-6M92 70l6-3" stroke="var(--sand-deep)" stroke-width="3"/>
    </g>
    <g class="face face-sleepy">
      <circle cx="70" cy="84" r="15" fill="var(--cream)"/>
      <circle cx="66" cy="90" r="7" fill="var(--ink)"/>
      <path d="M53 84a17 17 0 0 1 34 0z" fill="var(--sand-deep)"/>
      <path d="M53 84h34" stroke="var(--ink)" stroke-width="3" stroke-linecap="round"/>
      <path d="M42 114h14" stroke="var(--ink)" stroke-width="4" fill="none" stroke-linecap="round"/>
    </g>
  </g>
</svg>`;

/** Framing guide over the camera preview: head zone and the waistline the belly wave needs (PRD 4.1 S2). */
export const GUIDE = `<svg class="guide" viewBox="0 0 160 90" preserveAspectRatio="none" aria-hidden="true" focusable="false">
  <ellipse class="guide-head" cx="80" cy="24" rx="13" ry="16"/>
  <path class="guide-body" d="M52 90c0-22 10-36 28-36s28 14 28 36"/>
  <line class="guide-waist" x1="30" y1="76" x2="130" y2="76"/>
</svg>`;

/** Seated figure for calibration; the active zone (chest or belly) is lit and a hand rests on it. */
export function figure(zone: 'chest' | 'belly'): string {
  const y = zone === 'chest' ? 100 : 150;
  return `<svg class="figure" viewBox="0 0 160 210" aria-hidden="true" focusable="false">
  <path class="fig-body" d="M36 210v-86c0-34 20-52 44-52s44 18 44 52v86z"/>
  <circle class="fig-body" cx="80" cy="38" r="24"/>
  <ellipse class="fig-zone" cx="80" cy="${y}" rx="36" ry="${zone === 'chest' ? 18 : 22}"/>
  <g class="fig-hand-g">
    <rect class="fig-hand" x="62" y="${y - 10}" width="38" height="20" rx="10"/>
    <path class="fig-finger" d="M72 ${y - 9}v18M80 ${y - 9}v18M88 ${y - 9}v18"/>
    <path class="fig-hand" d="M98 ${y - 6}c8-4 14 0 14 4s-6 6-14 4z"/>
  </g>
</svg>`;
}

/** The two waves (chest above, belly below) running, then cut: the reading stopped (level halt panel, P3e). */
export const SIGNAL_CUT = `<svg class="halt-glyph" viewBox="0 0 96 36" aria-hidden="true" focusable="false">
  <path class="halt-chest" d="M3 11c5-7 10-7 15 0s10 7 15 0 8-6 11-3"/>
  <path class="halt-belly" d="M3 25c5-7 10-7 15 0s10 7 15 0 8-6 11-3"/>
  <path class="halt-flat" d="M58 10h35M58 24h35"/>
</svg>`;
