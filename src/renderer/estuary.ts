// Paints the estuary (PRD 4.6) on one canvas behind every screen. Each parallax layer is painted once into a tile
// canvas (on start and on resize) and then only slid sideways, so a frame is a few image copies plus the lights:
// cheap enough for laptops without a GPU and for the software renderer used to record demos. The sun stays still as
// SVG under the canvas; the sky and water colours are the host's CSS background.
import { layerOffset, Travel, type ParallaxConfig } from './parallax';
import { blink, buildWorld, H, LAYERS, REFLECT_ALPHA, REFLECT_SCALE, W, WATER, type LayerName, type Light, type Shape, type Token, type WorldData } from './world';

const TOKENS: readonly Token[] = ['far', 'near', 'root', 'firefly', 'sun'];
/** Glow halo radius around a light, in tile units. */
const HALO = 7;

export class Estuary {
  private readonly data: WorldData;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly travel: Travel;
  private tiles = new Map<LayerName, HTMLCanvasElement>();
  private sprite: HTMLCanvasElement | null = null;
  private colors = {} as Record<Token, string>;
  private scale = 1;
  private dpr = 1;
  private reduced = false;
  private raf = 0;
  private last = 0;
  private lastPaint = -Infinity;
  private dirty = true;
  private paintMs = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly cfg: ParallaxConfig,
    seed = 7,
  ) {
    this.data = buildWorld(seed);
    host.innerHTML = `<div class="world">${this.data.sky}<canvas class="layer-canvas"></canvas></div>`;
    this.canvas = host.querySelector('canvas') as HTMLCanvasElement;
    this.g = this.canvas.getContext('2d') as CanvasRenderingContext2D;
    this.travel = new Travel(cfg.ambientPxPerS);
    new ResizeObserver(() => this.refresh()).observe(host);
  }

  drift(pxPerS: number): void {
    this.travel.drift(pxPerS);
  }

  follow(px: number): void {
    this.travel.follow(px);
  }

  setReducedMotion(on: boolean): void {
    this.reduced = on;
    this.dirty = true;
  }

  private still(): boolean {
    return this.reduced || matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** Re-reads colours and size and repaints the layer tiles (on resize; later also on a theme change). */
  refresh(): void {
    const cs = getComputedStyle(document.documentElement);
    for (const t of TOKENS) this.colors[t] = cs.getPropertyValue(`--${t}`).trim() || '#000';
    this.dpr = Math.min(2, window.devicePixelRatio || 1) * this.cfg.renderScale;
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.scale = (h / H) * this.dpr;
    for (const name of LAYERS) this.tiles.set(name, this.paintTile(this.data.tiles[name]));
    this.sprite = this.paintSprite();
    this.dirty = true;
  }

  private paintTile(shapes: Shape[]): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = Math.ceil(W * this.scale);
    c.height = Math.ceil(H * this.scale);
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.lineCap = 'round';
    // Neighbouring copies overrun each tile edge; painting them too makes the tile wrap without a seam.
    for (const dx of [-W, 0, W]) {
      for (const s of shapes) {
        g.setTransform(this.scale, 0, 0, this.scale, dx * this.scale, 0);
        if (s.reflect) g.transform(1, 0, 0, -REFLECT_SCALE, 0, WATER * (1 + REFLECT_SCALE));
        g.globalAlpha = s.alpha ?? 1;
        const p = new Path2D(s.d);
        if (s.stroke) {
          g.strokeStyle = this.colors[s.color];
          g.lineWidth = s.stroke;
          g.stroke(p);
        } else {
          g.fillStyle = this.colors[s.color];
          g.fill(p);
        }
      }
    }
    return c;
  }

  /** A soft round glow, painted once and stamped for every light. */
  private paintSprite(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, this.colors.firefly);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return c;
  }

  start(): void {
    this.refresh();
    const tick = (now: number) => {
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
      this.last = now;
      const still = this.still();
      if (!still) this.travel.step(dt);
      if (this.dirty || (!still && now - this.lastPaint >= 1000 / this.cfg.maxFps - 1)) {
        const t0 = performance.now();
        this.paint(now / 1000, still);
        this.paintMs = this.paintMs * 0.9 + (performance.now() - t0) * 0.1;
        this.host.dataset.paintMs = this.paintMs.toFixed(2);
        this.lastPaint = now;
        this.dirty = false;
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
  }

  private copies(offset: number, tileW: number, draw: (x: number) => void): void {
    for (let x = offset; x < this.canvas.width; x += tileW) draw(x);
  }

  private paint(tS: number, still: boolean): void {
    const g = this.g;
    const k = this.scale;
    const tileW = W * k;
    const travel = still ? 0 : this.travel.value * this.dpr;
    const off = (n: LayerName) => layerOffset(travel, this.cfg.depth[n], tileW);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Sun glints sit with the still sky.
    const sway = still ? 0 : Math.sin((tS / this.cfg.glintPeriodS) * Math.PI * 2) * this.cfg.glintSwayUnits;
    g.strokeStyle = this.colors.sun;
    g.lineCap = 'round';
    g.lineWidth = 3 * k;
    g.globalAlpha = 0.55;
    g.beginPath();
    for (const gl of this.data.glints) {
      const s = sway * (gl.y % 3 === 0 ? 1 : -0.6);
      g.moveTo((gl.x + s) * k, gl.y * k);
      g.lineTo((gl.x + s + gl.w) * k, gl.y * k);
    }
    g.stroke();
    g.globalAlpha = 1;

    const tile = (n: LayerName) => {
      const img = this.tiles.get(n);
      if (img) this.copies(off(n), tileW, (x) => g.drawImage(img, x, 0));
    };
    tile('far');
    tile('mid');
    this.copies(off('mid'), tileW, (x) => this.lights(this.data.fireflies, x, tS, still, true));
    this.copies(off('near'), tileW, (x) => this.lights(this.data.plankton, x, tS, still, false));
    tile('near');
    this.host.dataset.travel = this.travel.value.toFixed(0);
  }

  private lights(list: Light[], x0: number, tS: number, still: boolean, reflect: boolean): void {
    const g = this.g;
    const k = this.scale;
    const sprite = this.sprite;
    g.fillStyle = this.colors.firefly;
    for (const l of list) {
      const b = still ? this.cfg.stillLight : blink(l, tS, this.cfg.blinkLow);
      const x = x0 + l.x * k;
      if (x < -HALO * 2 * k || x > this.canvas.width + HALO * 2 * k) continue;
      const ys = reflect ? [l.y, WATER + (WATER - l.y) * REFLECT_SCALE] : [l.y];
      ys.forEach((yy, i) => {
        const a = i === 0 ? 1 : REFLECT_ALPHA * 0.6;
        const y = yy * k;
        if (l.glow && sprite) {
          g.globalAlpha = b * 0.45 * a;
          const s = HALO * 2 * k;
          g.drawImage(sprite, x - s / 2, y - s / 2, s, s);
        }
        g.globalAlpha = b * a;
        g.beginPath();
        g.arc(x, y, l.r * k, 0, Math.PI * 2);
        g.fill();
      });
    }
    g.globalAlpha = 1;
  }
}
