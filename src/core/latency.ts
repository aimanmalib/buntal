// H2 (PRD 3): how long a breath takes to reach the fish. Pure code over a tape, in two stages:
//  1. SDK stage (wall clock): how fast the SDK turns frames into trace samples, and how far packets fall behind.
//  2. Engine stage (signal time): from the mid-rise of the raw belly trace to the mid-rise of the filtered trace and
//     of the fish height (the same spring Level 1 uses). Deterministic, so it does not depend on the machine.
import { BreathEngine, springStep, type Breath, type EngineConfig } from './breath';
import { config } from './config';
import { clamp, median } from './signal';
import type { MetricsEvent, Sample, TapeEvent } from './tape';

export interface Stat {
  n: number;
  median: number | null;
  p90: number | null;
}

/** Linear-interpolated quantile (q in 0..1) of unsorted values; null when empty. */
export function quantile(values: readonly number[], q: number): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

export function stat(values: readonly number[]): Stat {
  return { n: values.length, median: quantile(values, 0.5), p90: quantile(values, 0.9) };
}

export interface SdkStage {
  /** Wall milliseconds between two processed frames (one ValidationStatus report per frame). */
  frameIntervalMs: Stat;
  /** Content seconds processed per wall second; 1 = keeps up with real time. */
  speed: number | null;
  /** Wall lag of each metrics packet behind its frame, relative to the least-lagged packet of the session. */
  queueLagMs: Stat;
  /** Wall milliseconds from the first frame report to the first trace sample (start-up). */
  firstSampleMs: number | null;
}

export function sdkStage(events: readonly TapeEvent[]): SdkStage {
  const frames = events.filter((e) => e.k === 'validation');
  const gaps: number[] = [];
  for (let i = 1; i < frames.length; i++) gaps.push(frames[i].at - frames[i - 1].at);
  const first = frames[0];
  const last = frames[frames.length - 1];
  const wall = first && last ? last.at - first.at : 0;
  const speed = wall > 0 ? Math.round(((last.ts - first.ts) / 1000 / wall) * 1000) / 1000 : null;
  const metrics = events.filter((e): e is MetricsEvent => e.k === 'metrics' && e.upper.length > 0);
  const raw = metrics.map((m) => m.at - m.ts / 1000);
  const base = raw.length ? Math.min(...raw) : 0;
  return {
    frameIntervalMs: stat(gaps),
    speed,
    queueLagMs: stat(raw.map((r) => r - base)),
    firstSampleMs: first && metrics[0] ? metrics[0].at - first.at : null,
  };
}

export interface EngineStage {
  breaths: number;
  /** Raw belly rise to filtered belly rise, milliseconds of signal time. */
  filterDelayMs: Stat;
  /** Raw belly rise to fish height rise (filter + spring), milliseconds of signal time. */
  fishDelayMs: Stat;
}

/**
 * Mid-rise time: the first upward crossing of the halfway level between the low point (searched in [from, mid]) and
 * the high point (in [from, to]). Halfway timing is stable on flat-topped breaths, where a peak time is not.
 */
export function riseAt(pts: readonly Sample[], from: number, mid: number, to: number): number | null {
  const w = pts.filter((p) => p.t >= from && p.t <= to);
  const lowPart = w.filter((p) => p.t <= mid);
  if (w.length < 2 || !lowPart.length) return null;
  const lo = Math.min(...lowPart.map((p) => p.v));
  const hi = Math.max(...w.map((p) => p.v));
  if (!(hi > lo)) return null;
  const level = (lo + hi) / 2;
  for (let i = 1; i < w.length; i++) if (w[i - 1].v < level && w[i].v >= level) return w[i].t;
  return null;
}

/**
 * Replays the tape through the game's breath engine. Every breath the engine finds counts, talking or not: talking
 * pauses the fish but does not move the peaks. The fish target is the Level 1 lift, (low - low at breath start) * k,
 * with k = 1 / median belly amplitude, as calibration would set it.
 */
export function engineStage(events: readonly TapeEvent[], cfg: EngineConfig & Pick<typeof config, 'level1' | 'h2'> = config): EngineStage {
  const engine = new BreathEngine(cfg);
  const lowFrames: Sample[] = [];
  const rawLow: Sample[] = [];
  const breaths: Breath[] = [];
  for (const e of events) {
    if (e.k !== 'metrics') continue;
    rawLow.push(...e.lower);
    const out = engine.push(e);
    for (const f of out.frames) lowFrames.push({ t: f.t, v: f.low });
    breaths.push(...out.breaths);
  }
  const k = breaths.length ? 1 / Math.max(median(breaths.map((b) => b.aLow)), 1e-9) : 0;
  const omega = cfg.level1.springOmegaRadS;
  const dt = 1 / cfg.engine.resampleHz;

  // Fish target per engine frame: lift inside a breath, 0 outside. Then the same spring as Level 1.
  const fish: Sample[] = [];
  let y = 0;
  let v = 0;
  let bi = 0;
  let startLow = 0;
  for (const f of lowFrames) {
    while (bi < breaths.length && f.t > breaths[bi].endUs) bi++;
    const b = breaths[bi];
    let target = 0;
    if (b && f.t >= b.startUs) {
      if (f.t - dt * 1e6 < b.startUs) startLow = f.v;
      target = clamp((f.v - startLow) * k, 0, 1);
    }
    const s = springStep(y, v, target, omega, dt);
    y = clamp(s.x, 0, 1);
    v = s.v;
    fish.push({ t: f.t, v: y });
  }

  const before = cfg.h2.searchBeforeS * 1e6;
  const after = cfg.h2.searchAfterS * 1e6;
  const filt: number[] = [];
  const fishD: number[] = [];
  for (const b of breaths) {
    const peak = rawLow.filter((p) => p.t >= b.startUs && p.t <= b.endUs).reduce<Sample | null>((m, p) => (!m || p.v > m.v ? p : m), null);
    const raw = peak && riseAt(rawLow, b.startUs, peak.t, peak.t);
    if (raw === null || raw === undefined) continue;
    const lp = riseAt(lowFrames, raw - before, raw, raw + after);
    const fp = riseAt(fish, raw - before, raw, raw + after);
    if (lp !== null) filt.push((lp - raw) / 1000);
    if (fp !== null) fishD.push((fp - raw) / 1000);
  }
  return { breaths: breaths.length, filterDelayMs: stat(filt), fishDelayMs: stat(fishD) };
}
