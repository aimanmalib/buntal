// Plays engine frames at their own rate (30 per second) on animation frames. Inputs arrive in bursts (the simulator
// and file mode batch several samples per packet), so a level that stepped on arrival would jerk. A short queue of
// `lagFrames` absorbs the bursts; past `maxLagFrames` the player catches up at once so the game never drifts behind
// the breath. It also reports when no frames have arrived for `stalledS` (shown as a pause, not a failure).
import type { Frame } from '../core/breath';

export interface FramePlayerOptions {
  hz: number;
  lagFrames: number;
  maxLagFrames: number;
  stalledS: number;
}

export class FramePlayer {
  private queue: Frame[] = [];
  private budget = 0;
  private last: number | null = null;
  private lastArrival: number | null = null;
  private raf = 0;
  private primed = false;
  stalled = false;

  constructor(
    private readonly o: FramePlayerOptions,
    private readonly onFrame: (f: Frame) => void,
    private readonly onTick: (nowMs: number) => void,
  ) {}

  push(frames: readonly Frame[]): void {
    if (!frames.length) return;
    this.queue.push(...frames);
    this.lastArrival = performance.now();
  }

  start(): void {
    this.stop();
    this.lastArrival = performance.now(); // the wait counts from here, so a level that never gets a frame also says why
    const loop = (now: number) => {
      this.tick(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.last = null;
    this.primed = false;
    this.queue = [];
    this.budget = 0;
  }

  private tick(now: number): void {
    const dt = this.last === null ? 0 : Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    this.stalled = this.lastArrival !== null && (now - this.lastArrival) / 1000 >= this.o.stalledS;
    if (!this.primed && this.queue.length >= this.o.lagFrames) this.primed = true;
    if (this.primed) {
      this.budget += dt * this.o.hz;
      let n = Math.floor(this.budget);
      this.budget -= n;
      n += Math.max(0, this.queue.length - n - this.o.maxLagFrames);
      for (const f of this.queue.splice(0, Math.min(n, this.queue.length))) this.onFrame(f);
      if (!this.queue.length) {
        this.primed = false;
        this.budget = 0;
      }
    }
    this.onTick(now);
  }
}
