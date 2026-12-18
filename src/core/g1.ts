// G1 analysis (PRD 3, H1 and H4): replays a tape of the guided clip through the breath engine, calibrates on the first
// breaths of the chest and belly segments, and scores the rest. Pure: tape events in, report out. Thresholds and the
// segment layout come from config/game.json under `g1`.
import { BreathEngine, type Breath, type EngineConfig } from './breath';
import { calibrate, type Calibration } from './calib';
import { config, type GameConfig } from './config';
import type { RateSample, TapeEvent } from './tape';

export type G1Config = GameConfig['g1'];
export type G1Verdict = 'pass' | 'fail' | 'not-measurable';

export interface Stats {
  n: number;
  mean: number | null;
  sd: number | null;
}

export interface G1Report {
  /** Seconds added to every SDK timestamp's offset: where the first guide beep sits in the clip. */
  offsetS: number;
  breaths: { total: number; talking: number; chestSegment: number; bellySegment: number };
  calibration: Calibration;
  test: { chest: Stats; belly: Stats; accuracy: number | null; difference: number | null; auc: number | null; n: number };
  verdict: G1Verdict;
  /** Why the verdict is not "pass" (empty on pass). */
  reasons: string[];
  /** H4: stable breathing-rate readings in the paced segment against the pacer. */
  h4: { n: number; pacer: number; meanAbsError: number | null; medianAbsError: number | null };
}

export function stats(xs: readonly number[]): Stats {
  if (!xs.length) return { n: 0, mean: null, sd: null };
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = xs.length > 1 ? Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (xs.length - 1)) : 0;
  return { n: xs.length, mean, sd };
}

/** Probability that a belly breath has a higher belly share than a chest breath (ties count half). */
export function auc(belly: readonly number[], chest: readonly number[]): number | null {
  if (!belly.length || !chest.length) return null;
  let wins = 0;
  for (const b of belly) for (const c of chest) wins += b > c ? 1 : b === c ? 0.5 : 0;
  return wins / (belly.length * chest.length);
}

const median = (xs: readonly number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Runs every metrics event through a fresh engine. */
export function replay(events: readonly TapeEvent[], cfg: EngineConfig = config): { breaths: Breath[]; rates: RateSample[] } {
  const engine = new BreathEngine(cfg);
  const breaths: Breath[] = [];
  const rates: RateSample[] = [];
  for (const e of events) {
    if (e.k !== 'metrics') continue;
    rates.push(...e.rate);
    breaths.push(...engine.push(e).breaths);
  }
  return { breaths, rates };
}

export function analyseG1(
  events: readonly TapeEvent[],
  offsetS = 0,
  g1: G1Config = config.g1,
  cfg: EngineConfig & Pick<GameConfig, 'calibration'> = config,
): G1Report {
  const { breaths, rates } = replay(events, cfg);
  const us = (s: number) => (s + offsetS) * 1e6;
  const within = (b: Breath, [a, z]: readonly number[]) => b.startUs >= us(a + g1.settleS) && b.endUs <= us(z);
  const clean = breaths.filter((b) => !b.talking);
  const chest = clean.filter((b) => within(b, g1.chestSegmentS));
  const belly = clean.filter((b) => within(b, g1.bellySegmentS));
  const nCal = { chest: cfg.calibration.chestBreaths, belly: cfg.calibration.bellyBreaths };
  const calibration = calibrate(chest, belly, cfg.calibration);
  const testChest = chest.slice(nCal.chest).map((b) => b.share);
  const testBelly = belly.slice(nCal.belly).map((b) => b.share);
  const n = testChest.length + testBelly.length;
  const correct = testChest.filter((s) => s < calibration.theta).length + testBelly.filter((s) => s >= calibration.theta).length;
  const c = stats(testChest);
  const b = stats(testBelly);
  const difference = c.mean !== null && b.mean !== null ? b.mean - c.mean : null;
  const accuracy = n ? correct / n : null;

  const reasons: string[] = [];
  if (calibration.failure === 'too-few-breaths') reasons.push('too few breaths without talking to calibrate');
  if (testChest.length < g1.minTestBreathsPerKind || testBelly.length < g1.minTestBreathsPerKind)
    reasons.push(`fewer than ${g1.minTestBreathsPerKind} test breaths of each kind (chest ${testChest.length}, belly ${testBelly.length})`);
  const measurable = !reasons.length;
  if (measurable && accuracy! < g1.passAccuracy) reasons.push(`accuracy ${accuracy!.toFixed(2)} below ${g1.passAccuracy}`);
  if (measurable && difference! < g1.passShareDifference) reasons.push(`share difference ${difference!.toFixed(3)} below ${g1.passShareDifference}`);
  const verdict: G1Verdict = !measurable ? 'not-measurable' : reasons.length ? 'fail' : 'pass';

  const [pa, pz] = g1.pacedSegmentS;
  const paced = rates.filter((r) => r.stable && r.c >= cfg.engine.rateStableMinConfidence && r.t >= us(pa + g1.settleS) && r.t <= us(pz));
  const errs = paced.map((r) => Math.abs(r.v - g1.pacerBreathsPerMin));
  return {
    offsetS,
    breaths: { total: breaths.length, talking: breaths.length - clean.length, chestSegment: chest.length, bellySegment: belly.length },
    calibration,
    test: { chest: c, belly: b, accuracy, difference, auc: auc(testBelly, testChest), n },
    verdict,
    reasons,
    h4: {
      n: errs.length,
      pacer: g1.pacerBreathsPerMin,
      meanAbsError: errs.length ? errs.reduce((x, y) => x + y, 0) / errs.length : null,
      medianAbsError: errs.length ? median(errs) : null,
    },
  };
}
