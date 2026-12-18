// Live two-wave strip: chest on top (solid line, round head), belly below (dotted line, square head), each with a
// text label, so the two are told apart by position, line and head shape and label, not colour alone (PRD 4.6).
// Draws the engine's smoothed traces; the head marks where each breath is right now (PRD 4.5).
import type { Frame } from '../core/breath';

export interface WaveStrip {
  push(frames: readonly Frame[]): void;
  clear(): void;
}

export function createWaveStrip(canvas: HTMLCanvasElement, seconds: number, hz: number): WaveStrip {
  const max = Math.max(2, Math.round(seconds * hz));
  let up: number[] = [];
  let low: number[] = [];
  let queued = false;
  const css = getComputedStyle(canvas);
  const colour = (name: string) => css.getPropertyValue(name).trim() || '#fff';

  function lane(ctx: CanvasRenderingContext2D, xs: number[], top: number, height: number, dash: number[], head: 'round' | 'square'): void {
    if (xs.length < 2) return;
    let peak = 0;
    for (const v of xs) peak = Math.max(peak, Math.abs(v));
    const scale = peak > 0 ? (height * 0.42) / peak : 0;
    const mid = top + height / 2;
    // The line ends at the head, which is inset by its own size so it is never clipped at the right edge.
    const r = ctx.lineWidth * 1.8;
    const w = ctx.canvas.width - r;
    ctx.setLineDash(dash);
    ctx.beginPath();
    xs.forEach((v, i) => {
      const x = w - (xs.length - 1 - i) * (w / (max - 1));
      const y = mid - v * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    const hx = w;
    const hy = mid - xs[xs.length - 1] * scale;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.setLineDash([]);
    ctx.beginPath();
    if (head === 'round') ctx.arc(hx, hy, r, 0, Math.PI * 2);
    else ctx.rect(hx - r, hy - r, r * 2, r * 2);
    ctx.fill();
  }

  function draw(): void {
    queued = false;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(canvas.clientWidth * dpr);
    const hgt = Math.round(canvas.clientHeight * dpr);
    if (!w || !hgt) return;
    if (canvas.width !== w || canvas.height !== hgt) {
      canvas.width = w;
      canvas.height = hgt;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, hgt);
    ctx.lineWidth = 2.5 * dpr;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = colour('--wave-chest');
    lane(ctx, up, 0, hgt / 2, [], 'round');
    ctx.strokeStyle = colour('--wave-belly');
    lane(ctx, low, hgt / 2, hgt / 2, [1 * dpr, 6 * dpr], 'square');
  }

  return {
    push(frames) {
      for (const f of frames) {
        up.push(f.up);
        low.push(f.low);
      }
      if (up.length > max) up = up.slice(-max);
      if (low.length > max) low = low.slice(-max);
      if (!queued) {
        queued = true;
        requestAnimationFrame(draw);
      }
    },
    clear() {
      up = [];
      low = [];
      draw();
    },
  };
}
