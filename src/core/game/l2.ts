// Level 2 "Firefly Bend" (PRD 4.1 S5, 4.3 step 9). The river current runs only while the player breathes out; the
// engine already gives that current (clamped to currentMax), so a long, slow out-breath carries Buntal further than a
// short, sharp one. Breathing in or holding stops the current and Buntal sways in place. Mangrove root arches stand
// across the river: meeting one while the current is strong gives a soft bounce back, never a fail. The goal is the
// berembang tree full of fireflies at the bend. Pure and frame-driven, numbers from config.
import type { Frame } from '../breath';
import type { GameConfig } from '../config';
import { pauseReason, type LostWave, type PauseReason } from './common';

export type Level2Config = GameConfig['level2'];

export interface Level2State {
  playS: number;
  durationS: number;
  done: boolean;
  reached: boolean;
  /** Distance travelled and the river length, in river units. */
  distance: number;
  length: number;
  /** Current strength 0..currentMax this frame, and whether it is flowing. */
  current: number;
  flowing: boolean;
  /** Root arches along the river (river units) and how many soft bounces so far. */
  gates: number[];
  bounces: number;
  /** Out-breaths that moved the current. */
  exhales: number;
  pause: PauseReason | null;
}

export interface Level2Events {
  bounce: boolean;
  passed: number | null;
  done: boolean;
}

export class FireflyLevel {
  private readonly dt: number;
  private s: Level2State;
  private userPause = false;
  private nextGate = 0;
  /** This out-breath is already in `exhales`: its tail can stop and start the current again. */
  private counted = false;
  private lastPhase: Frame['phase'] = 'unknown';

  constructor(
    private readonly cfg: Level2Config,
    hz: number,
  ) {
    this.dt = 1 / hz;
    const gates: number[] = [];
    for (let g = cfg.gateEvery; g < cfg.riverLength - cfg.gateEvery / 2; g += cfg.gateEvery) gates.push(g);
    this.s = {
      playS: 0, durationS: cfg.durationS, done: false, reached: false, distance: 0, length: cfg.riverLength,
      current: 0, flowing: false, gates, bounces: 0, exhales: 0, pause: null,
    };
  }

  get state(): Readonly<Level2State> {
    return this.s;
  }

  setUserPause(on: boolean): void {
    this.userPause = on;
    if (on) this.s.pause = 'user';
    else if (this.s.pause === 'user') this.s.pause = null;
  }

  step(f: Frame, signalCode: number | null = null, lost: LostWave | null = null): Level2Events {
    const ev: Level2Events = { bounce: false, passed: null, done: false };
    const s = this.s;
    if (s.done) return ev;
    s.pause = pauseReason(this.userPause, f.paused, signalCode, lost);
    if (s.pause) {
      s.current = 0;
      s.flowing = false;
      return ev;
    }
    const c = this.cfg;
    s.playS += this.dt;
    const flowing = f.exhaling && f.current > 0;
    if (f.phase === 'inhale' && this.lastPhase !== 'inhale') this.counted = false;
    this.lastPhase = f.phase;
    if (flowing && !this.counted) {
      s.exhales++;
      this.counted = true;
    }
    s.flowing = flowing;
    s.current = flowing ? f.current : 0;
    let next = s.distance + s.current * c.speedAtMax * this.dt;
    const gate = s.gates[this.nextGate];
    if (gate !== undefined && next >= gate) {
      if (s.current > c.gateSoftCurrent) {
        next = Math.max(0, gate - c.bounceBack);
        s.bounces++;
        ev.bounce = true;
      } else {
        ev.passed = this.nextGate;
        this.nextGate++;
      }
    }
    s.distance = Math.min(s.length, next);
    if (s.distance >= s.length) s.reached = true;
    if (s.reached || s.playS >= c.durationS) {
      s.done = ev.done = true;
      s.current = 0;
      s.flowing = false;
    }
    return ev;
  }
}
