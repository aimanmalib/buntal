// Talking pause (PRD 4.3 step 8): talking detected continuously for `pauseAfterS` pauses play; play resumes
// `resumeAfterS` after the last detection. Times are SDK microseconds.
import type { TalkSample } from './tape';

export class TalkGate {
  private runStart: number | null = null;
  private lastTalk: number | null = null;
  private paused = false;

  constructor(
    private readonly pauseAfterS: number,
    private readonly resumeAfterS: number,
  ) {}

  push(samples: readonly TalkSample[]): void {
    for (const s of samples) {
      if (s.d) {
        if (this.runStart === null) this.runStart = s.t;
        this.lastTalk = s.t;
        if ((s.t - this.runStart) / 1e6 >= this.pauseAfterS) this.paused = true;
      } else {
        this.runStart = null;
      }
    }
  }

  /** Whether play is paused for talking at time `t` (µs). */
  isPaused(t: number): boolean {
    if (this.paused && this.lastTalk !== null && (t - this.lastTalk) / 1e6 >= this.resumeAfterS) {
      this.paused = false;
    }
    return this.paused;
  }
}
