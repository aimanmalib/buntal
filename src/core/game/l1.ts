// Level 1 "Belly" (PRD 4.1 S4, 4.3 step 6, KP7). Buntal rises with belly-led breaths and eats plankton that drift in
// from the right. Clusters arrive at the player's own breath period x planktonPaceFactor, never slower than
// slowestPaceBreathsPerMin and never sped up to push the player. A chest-led breath gives a hiccup and almost no lift.
// Pure and frame-driven: engine frames in, a snapshot and the events of that step out. Numbers live in config.
import type { Breath, Frame } from '../breath';
import { springStep } from '../breath';
import type { GameConfig } from '../config';
import { mulberry32 } from '../../input/sim';
import { median, pauseReason, type LostWave, type PauseReason } from './common';

export type Level1Config = GameConfig['level1'];

export interface Plankton {
  id: number;
  /** Seconds of play when it entered at the right edge. */
  born: number;
  /** Height 0 (rest) .. 1 (a full belly breath). */
  y: number;
  /** Horizontal position: 1 = right edge, 0 = left edge. */
  x: number;
  eaten: boolean;
}

export interface Level1State {
  playS: number;
  durationS: number;
  done: boolean;
  /** Buntal height 0..1 (spring-smoothed lift) and puff 0..1 (the lift itself, for the body shape). */
  y: number;
  puff: number;
  plankton: Plankton[];
  eaten: number;
  spawned: number;
  /** Current cluster period in seconds (player's pace x factor, clamped). */
  paceS: number;
  /** Breaths counted while playing, and how many of them were belly-led. */
  breaths: number;
  bellyBreaths: number;
  hiccups: number;
  pause: PauseReason | null;
}

export interface Level1Events {
  eaten: number[];
  hiccup: boolean;
  done: boolean;
}

export class BellyLevel {
  private readonly rnd: () => number;
  private readonly dt: number;
  private s: Level1State;
  private v = 0;
  private nextId = 1;
  private nextCluster: number;
  private durations: number[] = [];
  private userPause = false;

  constructor(
    private readonly cfg: Level1Config,
    hz: number,
    seed = 1,
  ) {
    this.dt = 1 / hz;
    this.rnd = mulberry32(seed);
    this.nextCluster = cfg.firstClusterS;
    this.s = {
      playS: 0, durationS: cfg.durationS, done: false, y: 0, puff: 0, plankton: [], eaten: 0, spawned: 0,
      paceS: this.clampPace(cfg.startPaceS), breaths: 0, bellyBreaths: 0, hiccups: 0, pause: null,
    };
  }

  get state(): Readonly<Level1State> {
    return this.s;
  }

  setUserPause(on: boolean): void {
    this.userPause = on;
    if (on) this.s.pause = 'user';
    else if (this.s.pause === 'user') this.s.pause = null;
  }

  private clampPace(periodS: number): number {
    const slowest = 60 / this.cfg.slowestPaceBreathsPerMin;
    return Math.min(slowest, Math.max(this.cfg.fastestPaceS, periodS));
  }

  /** Completed breaths from the engine with the lead the engine gave them: they set the pace and the n/N count.
   * Talking breaths and breaths during a pause are ignored. */
  breaths(list: readonly Breath[], lead: 'belly' | 'chest' | null): void {
    if (this.s.done) return;
    list.forEach((b) => {
      if (b.talking || this.s.pause) return;
      this.s.breaths++;
      if (lead === 'belly') this.s.bellyBreaths++;
      this.durations.push(b.durationS);
      if (this.durations.length > this.cfg.paceBreaths) this.durations.shift();
      this.s.paceS = this.clampPace(median(this.durations) * this.cfg.planktonPaceFactor);
    });
  }

  /** One engine frame. `signalCode` is a ValidationStatus code while the picture blocks play, else null; `lost` names a missing wave. */
  step(f: Frame, signalCode: number | null = null, lost: LostWave | null = null): Level1Events {
    const ev: Level1Events = { eaten: [], hiccup: false, done: false };
    const s = this.s;
    if (s.done) return ev;
    s.pause = pauseReason(this.userPause, f.paused, signalCode, lost);
    if (s.pause) return ev;
    const c = this.cfg;
    s.playS += this.dt;
    s.puff = f.lift;
    const sp = springStep(s.y, this.v, f.lift, c.springOmegaRadS, this.dt);
    s.y = Math.min(1, Math.max(0, sp.x));
    this.v = sp.v;
    if (f.hiccup) {
      s.hiccups++;
      ev.hiccup = true;
    }
    if (s.playS >= this.nextCluster && s.playS < c.durationS - c.planktonTravelS) this.spawnCluster();
    for (const p of s.plankton) {
      p.x = 1 - (s.playS - p.born) / c.planktonTravelS;
      if (!p.eaten && Math.abs(p.x - c.fishX) <= c.hitX && Math.abs(s.y - p.y) <= c.hitY) {
        p.eaten = true;
        s.eaten++;
        ev.eaten.push(p.id);
      }
    }
    s.plankton = s.plankton.filter((p) => p.x > -0.1);
    if (s.playS >= c.durationS) {
      s.done = ev.done = true;
      s.pause = null;
    }
    return ev;
  }

  private spawnCluster(): void {
    const c = this.cfg;
    const [lo, hi] = c.planktonHeight;
    const y = lo + this.rnd() * (hi - lo);
    for (let i = 0; i < c.clusterSize; i++) {
      // Members trail each other in time; a small arc keeps the cluster readable as a group.
      const born = this.s.playS + i * c.clusterSpacingS;
      const arc = Math.sin((i / Math.max(1, c.clusterSize - 1)) * Math.PI) * c.clusterArc;
      this.s.plankton.push({ id: this.nextId++, born, y: Math.min(1, y + arc), x: 1, eaten: false });
      this.s.spawned++;
    }
    this.nextCluster = this.s.playS + this.s.paceS;
  }
}
