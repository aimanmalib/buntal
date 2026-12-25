import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import type { Frame } from '../src/core/breath';
import { FireflyLevel } from '../src/core/game/l2';
import { breaths, simPlayer } from './helpers/play';

const hz = config.engine.resampleHz;
const frame = (over: Partial<Frame> = {}): Frame => ({
  t: 0, up: 0, low: 0, s: 0, phase: 'exhale', lead: null, sharePartial: null, lift: 0, hiccup: false,
  exhaling: false, current: 0, paused: false, gap: false, warm: true, ...over,
});

describe('Level 2 "Firefly Bend" (PRD 4.1 S5, 4.3 step 9)', () => {
  it('moves only while breathing out: inhale and hold leave Buntal in place', () => {
    const p = simPlayer();
    const level = new FireflyLevel(config.level2, hz);
    let movedIn = 0;
    let movedOut = 0;
    p.run([[null, 6], ...breaths('belly', 6, 2.5, 4), ['belly', 6]], (s) => {
      for (const f of s.frames) {
        const before = level.state.distance;
        level.step(f);
        const d = level.state.distance - before;
        if (f.exhaling) movedOut += Math.max(0, d);
        else movedIn += Math.abs(d);
      }
    });
    expect(movedOut).toBeGreaterThan(5);
    expect(movedIn).toBe(0);
    expect(level.state.exhales).toBeGreaterThanOrEqual(5);
  });

  it('counts one out-breath per breath, though its tail stops and starts the current', () => {
    const level = new FireflyLevel(config.level2, hz);
    const run = (n: number, over: Partial<Frame>) => { for (let i = 0; i < n; i++) level.step(frame(over)); };
    for (let b = 1; b <= 3; b++) {
      run(20, { phase: 'inhale' });
      // The segmenter confirms the turn a little after the current starts.
      run(5, { phase: 'inhale', exhaling: true, current: 0.6 });
      for (let k = 0; k < 4; k++) (run(8, { exhaling: true, current: 0.2 }), run(3, {}));
      expect(level.state.exhales).toBe(b);
    }
  });

  it.each([1, 2, 3, 4])('counts the breaths that were taken, with simulator noise (seed %i)', (seed) => {
    const p = simPlayer(seed);
    const level = new FireflyLevel(config.level2, hz);
    p.run([[null, 6]], () => {});
    p.run(breaths('belly', 6, 3, 3.5), (s) => s.frames.forEach((f) => void level.step(f)));
    expect(level.state.exhales).toBe(6);
  });

  it('carries a long, slow out-breath further than a short, sharp one (current capped at currentMax)', () => {
    const run = (current: number, seconds: number) => {
      const level = new FireflyLevel({ ...config.level2, gateEvery: 1000 }, hz);
      for (let i = 0; i < hz * seconds; i++) level.step(frame({ exhaling: true, current }));
      return level.state.distance;
    };
    // Same fall of s: a slow breath out has a lower slope for longer; a sharp one hits the cap.
    expect(run(0.6, 5)).toBeGreaterThan(run(config.level2.currentMax, 1.2));
  });

  it('bounces softly off a root arch when the current is strong, and passes when it is gentle', () => {
    const cfg = { ...config.level2, gateEvery: 2, riverLength: 10 };
    const level = new FireflyLevel(cfg, hz);
    let bounces = 0;
    for (let i = 0; i < hz * 3; i++) if (level.step(frame({ exhaling: true, current: 1 })).bounce) bounces++;
    expect(bounces).toBeGreaterThan(0);
    expect(level.state.distance).toBeLessThan(2);
    expect(level.state.done).toBe(false);
    let passed = 0;
    for (let i = 0; i < hz * 3; i++) if (level.step(frame({ exhaling: true, current: 0.5 })).passed !== null) passed++;
    expect(passed).toBeGreaterThanOrEqual(1);
    expect(level.state.distance).toBeGreaterThan(2);
  });

  it('reaches the firefly tree and ends', () => {
    const level = new FireflyLevel({ ...config.level2, riverLength: 3, gateEvery: 100 }, hz);
    let ended = 0;
    for (let i = 0; i < hz * 10; i++) if (level.step(frame({ exhaling: true, current: 0.8 })).done) ended++;
    expect(ended).toBe(1);
    expect(level.state.reached).toBe(true);
    expect(level.state.distance).toBe(3);
  });

  it('ends at durationS without reaching, and pauses for talking without moving', () => {
    const level = new FireflyLevel({ ...config.level2, durationS: 1 }, hz);
    level.step(frame({ exhaling: true, current: 1, paused: true }));
    expect(level.state.pause).toBe('talking');
    expect(level.state.distance).toBe(0);
    for (let i = 0; i < hz * 2; i++) level.step(frame());
    expect(level.state.done).toBe(true);
    expect(level.state.reached).toBe(false);
  });
});
