import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import type { Frame } from '../src/core/breath';
import { SignalWatch } from '../src/core/game/common';
import { BellyLevel } from '../src/core/game/l1';
import { breaths, simPlayer, type Plan } from './helpers/play';

const hz = config.engine.resampleHz;

function play(plan: Plan, cfg = config.level1) {
  const p = simPlayer();
  expect(p.calibrate()).toBe(true);
  const level = new BellyLevel(cfg, hz);
  let maxY = 0;
  let hiccups = 0;
  p.run(plan, (s) => {
    for (const f of s.frames) {
      const ev = level.step(f);
      if (ev.hiccup) hiccups++;
      maxY = Math.max(maxY, level.state.y);
    }
    level.breaths(s.breaths, s.frames.at(-1)?.lead ?? null);
  });
  return { state: level.state, maxY, hiccups };
}

const frame = (over: Partial<Frame> = {}): Frame => ({
  t: 0, up: 0, low: 0, s: 0, phase: 'inhale', lead: 'belly', sharePartial: null, lift: 0, hiccup: false,
  exhaling: false, current: 0, paused: false, gap: false, warm: true, ...over,
});

describe('Level 1 "Belly" (PRD 4.1 S4)', () => {
  it('belly breaths lift Buntal to plankton height and it eats', () => {
    const r = play(breaths('belly', 12));
    expect(r.maxY).toBeGreaterThan(config.level1.planktonHeight[0]);
    expect(r.state.eaten).toBeGreaterThan(0);
    expect(r.state.bellyBreaths).toBeGreaterThanOrEqual(r.state.breaths - 1);
    expect(r.hiccups).toBe(0);
  });

  it('chest breaths hiccup and never lift Buntal to the plankton', () => {
    const r = play(breaths('chest', 12));
    expect(r.hiccups).toBeGreaterThanOrEqual(8);
    expect(r.maxY).toBeLessThan(config.level1.planktonHeight[0] - config.level1.hitY);
    expect(r.state.eaten).toBe(0);
    // The end panel reports "n of N led by your belly": chest breaths must not count as belly-led.
    expect(r.state.breaths).toBeGreaterThanOrEqual(8);
    expect(r.state.bellyBreaths).toBeLessThanOrEqual(1);
  });

  it('sets the plankton pace from the player breath length x 1.15', () => {
    const r = play(breaths('belly', 10, 2.5, 3));
    const durations = 5.5; // in + out per breath in the plan
    expect(r.state.paceS).toBeGreaterThan(durations * config.level1.planktonPaceFactor * 0.85);
    expect(r.state.paceS).toBeLessThan(durations * config.level1.planktonPaceFactor * 1.15);
  });

  it('never paces slower than 6 breaths a minute, even for very slow breathing (KP7)', () => {
    const r = play(breaths('belly', 5, 6, 8));
    expect(r.state.paceS).toBeLessThanOrEqual(60 / config.level1.slowestPaceBreathsPerMin + 1e-9);
  });

  it('spaces clusters by the pace: no new cluster before paceS has passed', () => {
    const level = new BellyLevel({ ...config.level1, startPaceS: 8 }, hz);
    const born: number[] = [];
    for (let i = 0; i < hz * 40; i++) level.step(frame());
    for (const p of level.state.plankton) born.push(p.born);
    const starts = [...new Set(level.state.plankton.filter((_, i) => i % config.level1.clusterSize === 0).map((p) => p.born))];
    for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(8 - 1e-6);
    expect(born.length).toBeGreaterThan(0);
  });

  it('pauses while talking, for a bad picture and for the player; the clock stops', () => {
    const level = new BellyLevel(config.level1, hz);
    level.step(frame({ paused: true }));
    expect(level.state.pause).toBe('talking');
    level.step(frame(), 3);
    expect(level.state.pause).toBe('signal');
    level.setUserPause(true);
    level.step(frame());
    expect(level.state.pause).toBe('user');
    expect(level.state.playS).toBe(0);
    level.setUserPause(false);
    level.step(frame());
    expect(level.state.pause).toBeNull();
    expect(level.state.playS).toBeCloseTo(1 / hz);
  });

  it('ends after durationS of play and then ignores frames', () => {
    const level = new BellyLevel({ ...config.level1, durationS: 2 }, hz);
    let done = 0;
    for (let i = 0; i < hz * 3; i++) if (level.step(frame()).done) done++;
    expect(done).toBe(1);
    expect(level.state.done).toBe(true);
    expect(level.state.playS).toBeCloseTo(2, 1);
  });
});

describe('SignalWatch', () => {
  it('blocks only after the picture has been invalid for pauseInvalidS', () => {
    const w = new SignalWatch(1);
    w.validation(0, 0);
    w.validation(3, 1000);
    w.tick(1500);
    expect(w.blocking).toBeNull();
    w.tick(2000);
    expect(w.blocking).toBe(3);
    w.validation(5, 2100);
    expect(w.blocking).toBe(5);
    w.validation(0, 2200);
    expect(w.blocking).toBeNull();
  });
});
