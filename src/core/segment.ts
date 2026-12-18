// Breath segmentation on the combined signal s = z(upper) + z(lower): one breath = trough -> peak -> trough.
// A zigzag tracker with a hysteresis (in z units) confirms each turning point once s has moved back by that much,
// which keeps small ripples from splitting a breath. Duration and amplitude gates follow PRD 4.3 step 3.
import { median } from './signal';

/** A turning point of s at grid index `n`. */
export interface Turn {
  n: number;
  s: number;
}

export interface SegmentParams {
  hz: number;
  hysteresis: number;
  breathMinS: number;
  breathMaxS: number;
  minAmplitudeOfMedian: number;
  medianBreaths: number;
}

/** A candidate breath before amplitude features are attached. `amp` = peak minus the mean of the two troughs. */
export interface Segment {
  start: Turn;
  peak: Turn;
  end: Turn;
  amp: number;
}

export type Phase = 'inhale' | 'exhale' | 'unknown';

export class Segmenter {
  private dir: 'up' | 'down' | null = null;
  private ext: Turn | null = null; // running extreme in the current direction
  private trough: Turn | null = null; // last confirmed trough (start of the breath in progress)
  private peak: Turn | null = null; // last confirmed peak after that trough
  private amps: number[] = [];
  private lo: Turn | null = null; // start-up extremes, before the first direction is known
  private hi: Turn | null = null;

  constructor(private readonly p: SegmentParams) {}

  /** The trough that opened the current inhale, while s is still rising towards its peak. */
  get inhaleFrom(): Turn | null {
    return this.dir === 'up' && this.trough && !this.peak ? this.trough : null;
  }

  get phase(): Phase {
    if (this.dir === null || !this.trough) return 'unknown';
    return this.dir === 'up' ? 'inhale' : 'exhale';
  }

  /** Forget the breath in progress (after a gap); the amplitude history is kept. */
  reset(): void {
    this.dir = null;
    this.ext = null;
    this.trough = null;
    this.peak = null;
    this.lo = null;
    this.hi = null;
  }

  /** Feeds one grid point; returns a breath when its closing trough is confirmed and it passes the gates. */
  step(n: number, s: number): Segment | null {
    const h = this.p.hysteresis;
    if (this.dir === null) {
      // Start-up: wait until s has moved h away from the lowest or highest value seen so far.
      if (!this.lo || s < this.lo.s) this.lo = { n, s };
      if (!this.hi || s > this.hi.s) this.hi = { n, s };
      if (s >= this.lo.s + h) {
        this.dir = 'up';
        this.trough = this.lo;
        this.ext = { n, s };
      } else if (s <= this.hi.s - h) {
        this.dir = 'down';
        this.ext = { n, s };
      }
      return null;
    }
    if (!this.ext) return null;
    if (this.dir === 'up') {
      if (s > this.ext.s) this.ext = { n, s };
      else if (s <= this.ext.s - h) {
        if (this.trough) this.peak = this.ext;
        this.dir = 'down';
        this.ext = { n, s };
      }
      return null;
    }
    if (s < this.ext.s) {
      this.ext = { n, s };
      return null;
    }
    if (s < this.ext.s + h) return null;
    const closing = this.ext;
    const seg = this.trough && this.peak ? this.accept(this.trough, this.peak, closing) : null;
    this.trough = closing;
    this.peak = null;
    this.dir = 'up';
    this.ext = { n, s };
    return seg;
  }

  private accept(start: Turn, peak: Turn, end: Turn): Segment | null {
    const dur = (end.n - start.n) / this.p.hz;
    if (dur < this.p.breathMinS || dur > this.p.breathMaxS) return null;
    const amp = peak.s - (start.s + end.s) / 2;
    const recent = this.amps.slice(-this.p.medianBreaths);
    if (recent.length > 0) {
      if (amp < this.p.minAmplitudeOfMedian * median(recent)) return null;
    }
    this.amps.push(amp);
    if (this.amps.length > this.p.medianBreaths) this.amps.shift();
    return { start, peak, end, amp };
  }
}
