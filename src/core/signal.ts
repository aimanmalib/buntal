// Signal primitives for the breath engine: linear resampling onto a fixed grid, an exponential moving average and
// trailing-window statistics. Pure code with O(1) work per sample; every parameter comes from the caller (config).
import type { Sample } from './tape';

/** A point on the shared resampling grid. `n` is the grid index (time = n / hz seconds), `v` the interpolated value. */
export interface GridPoint {
  n: number;
  v: number;
}

/**
 * Linear resampler onto an absolute grid (index n = time_us * hz / 1e6), so two channels resampled separately line up
 * by index. A jump between input samples longer than `gapMaxS` is not bridged: the caller sees the index jump.
 */
export class Resampler {
  private last: Sample | null = null;
  private nextN = 0;
  private readonly usPerStep: number;

  constructor(
    private readonly hz: number,
    private readonly gapMaxS: number,
  ) {
    this.usPerStep = 1e6 / hz;
  }

  push(samples: readonly Sample[]): GridPoint[] {
    const out: GridPoint[] = [];
    for (const s of samples) {
      const prev = this.last;
      if (prev && s.t <= prev.t) continue; // out-of-order or duplicate timestamps are dropped
      if (!prev || (s.t - prev.t) / 1e6 > this.gapMaxS) {
        // First sample, or after a gap: restart on the grid point at or after this sample.
        this.nextN = Math.ceil(s.t / this.usPerStep);
        if (this.nextN * this.usPerStep === s.t) {
          out.push({ n: this.nextN, v: s.v });
          this.nextN += 1;
        }
        this.last = s;
        continue;
      }
      while (this.nextN * this.usPerStep <= s.t) {
        const t = this.nextN * this.usPerStep;
        const f = (t - prev.t) / (s.t - prev.t);
        out.push({ n: this.nextN, v: prev.v + f * (s.v - prev.v) });
        this.nextN += 1;
      }
      this.last = s;
    }
    return out;
  }
}

/** Exponential moving average with time constant `tauMs`, stepping at a fixed `hz`. */
export class Ema {
  private value: number | null = null;
  private readonly alpha: number;

  constructor(tauMs: number, hz: number) {
    this.alpha = tauMs <= 0 ? 1 : 1 - Math.exp(-1000 / hz / tauMs);
  }

  step(x: number): number {
    this.value = this.value === null ? x : this.value + this.alpha * (x - this.value);
    return this.value;
  }
}

/** Trailing-window mean and standard deviation over the last `size` values (ring buffer, running sums). */
export class RollingStats {
  private readonly buf: Float64Array;
  private count = 0;
  private head = 0;
  private sum = 0;
  private sumSq = 0;

  constructor(size: number) {
    this.buf = new Float64Array(Math.max(1, Math.round(size)));
  }

  push(x: number): void {
    if (this.count === this.buf.length) {
      const old = this.buf[this.head];
      this.sum -= old;
      this.sumSq -= old * old;
    } else {
      this.count += 1;
    }
    this.buf[this.head] = x;
    this.head = (this.head + 1) % this.buf.length;
    this.sum += x;
    this.sumSq += x * x;
  }

  get n(): number {
    return this.count;
  }

  mean(): number {
    return this.count === 0 ? 0 : this.sum / this.count;
  }

  sd(): number {
    if (this.count < 2) return 0;
    const m = this.mean();
    return Math.sqrt(Math.max(0, this.sumSq / this.count - m * m));
  }
}

/** One channel: EMA smoothing, minus an 8 s style trailing baseline, then a z-score over a longer trailing window. */
export class ChannelFilter {
  private readonly ema: Ema;
  private readonly baseline: RollingStats;
  private readonly zStats: RollingStats;

  constructor(
    hz: number,
    tauMs: number,
    baselineWindowS: number,
    zWindowS: number,
    private readonly zMinSd: number,
  ) {
    this.ema = new Ema(tauMs, hz);
    this.baseline = new RollingStats(baselineWindowS * hz);
    this.zStats = new RollingStats(zWindowS * hz);
  }

  /** Returns the detrended smoothed value (`d`, raw trace units) and its z-score (`z`). */
  step(x: number): { d: number; z: number } {
    const smooth = this.ema.step(x);
    this.baseline.push(smooth);
    const d = smooth - this.baseline.mean();
    this.zStats.push(d);
    const sd = this.zStats.sd();
    const z = sd < this.zMinSd ? 0 : (d - this.zStats.mean()) / sd;
    return { d, z };
  }
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}
