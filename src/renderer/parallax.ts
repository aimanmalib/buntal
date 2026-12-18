// Parallax travel for the estuary layers (PRD 4.6), without any DOM so it is tested directly. Screens either let the
// world drift at a steady speed (welcome, calibration, Level 1) or tie it to a distance (Level 2: the river slides past
// as the player breathes out). Speeds and depth factors come from config (ui.parallax).
import type { LayerName } from './world';

export interface ParallaxConfig {
  /** How far each layer moves for one pixel of travel: far is slow, the near roots move with the river. */
  depth: Record<LayerName, number>;
  /** Steady drift speeds, in pixels of travel per second. */
  ambientPxPerS: number;
  level1PxPerS: number;
  /** The world is repainted at most this often. */
  maxFps: number;
  /** Canvas resolution as a fraction of the screen's: the silhouettes are soft, so a lower value costs little. */
  renderScale: number;
  /** Sun glints sway this far (tile units, a tile is 1600 wide) over this period. */
  glintSwayUnits: number;
  glintPeriodS: number;
  /** Fireflies and plankton pulse between blinkLow and full; with reduced motion they hold at stillLight. */
  blinkLow: number;
  stillLight: number;
}

/** Offset of a layer in pixels for a given travel: wrapped into (-tile, 0] so two copies always cover the view. */
export function layerOffset(travelPx: number, depth: number, tilePx: number): number {
  if (!(tilePx > 0)) return 0;
  const m = (travelPx * depth) % tilePx;
  const o = -(m < 0 ? m + tilePx : m);
  return o === 0 ? 0 : o;
}

export class Travel {
  private px = 0;
  private base = 0;
  private motion: { kind: 'drift'; pxPerS: number } | { kind: 'follow'; px: number };

  constructor(ambientPxPerS: number) {
    this.motion = { kind: 'drift', pxPerS: ambientPxPerS };
  }

  drift(pxPerS: number): void {
    this.motion = { kind: 'drift', pxPerS };
  }

  /** Ties travel to a distance; the world continues from where it is, so switching from drift never jumps. */
  follow(px: number): void {
    if (this.motion.kind !== 'follow') this.base = this.px - px;
    this.motion = { kind: 'follow', px };
  }

  step(dtS: number): number {
    this.px = this.motion.kind === 'follow' ? this.base + this.motion.px : this.px + this.motion.pxPerS * dtS;
    return this.px;
  }

  get value(): number {
    return this.px;
  }
}
