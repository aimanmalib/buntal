// G1 analysis (PRD 3, H1 and H4): replays a tape of the guided clip through the breath engine, calibrates on the first
// breaths of the chest and belly segments, and scores the rest. Pure: tape events in, report out. Thresholds and the
// segment layout come from config/game.json under `g1`.
import { BreathEngine, type Breath, type EngineConfig } from './breath';
import { calibrate, type Calibration } from './calib';
import { config, type GameConfig } from './config';
import type { RateSample, TapeEvent } from './tape';

export type G1Config = GameConfig['g1'];
/** Where each kind of breathing sits in the clip, in seconds from the offset. A kind may come in several runs. */
export interface G1Layout {
  chest: readonly (readonly number[])[];
  belly: readonly (readonly number[])[];
  /** The run breathed to an audio pacer (H4), when the clip has one. */
  paced: readonly number[] | null;
}
export type G1Verdict = 'pass' | 'fail' | 'not-measurable';

export interface Stats {
  n: number;
  mean: number | null;
  sd: number | null;
}

/** Right and total test breaths, and the middle belly share, of one kind. */
export interface KindScore {
  right: number;
  total: number;
  medianShare: number | null;
}

export interface G1Report {
  /** Seconds added to every SDK timestamp's offset: where the first guide beep sits in the clip. */
  offsetS: number;
  breaths: { total: number; talking: number; chestSegment: number; bellySegment: number };
  calibration: Calibration;
  test: { chest: Stats; belly: Stats; accuracy: number | null; difference: number | null; auc: number | null; n: number };
  /** H1 per kind: test breaths the calibrated threshold named correctly. */
  score: { chest: KindScore; belly: KindScore };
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

/** The layout in config/game.json `g1`: one chest run, one belly run, one paced run. */
export const configLayout = (g1: G1Config = config.g1): G1Layout => ({ chest: [g1.chestSegmentS], belly: [g1.bellySegmentS], paced: g1.pacedSegmentS });

/** Reads a segments file: { "segments": [{ "kind": "quiet" | "chest" | "belly" | "paced", "fromS": 0, "toS": 20 }, ...] }
 * in clip order. Quiet runs are only named so the file describes the whole clip. */
export function parseLayout(raw: unknown): G1Layout {
  const list = (raw as { segments?: unknown })?.segments;
  if (!Array.isArray(list) || !list.length) throw new Error('segments file: "segments" must be a list');
  const chest: number[][] = [];
  const belly: number[][] = [];
  let paced: number[] | null = null;
  let last = 0;
  for (const [i, s] of list.entries()) {
    const { kind, fromS, toS } = s as { kind?: unknown; fromS?: unknown; toS?: unknown };
    if (typeof fromS !== 'number' || typeof toS !== 'number' || !(fromS >= last) || !(toS > fromS))
      throw new Error(`segments file: segment ${i + 1} needs fromS < toS, in clip order without overlap`);
    last = toS;
    if (kind === 'chest') chest.push([fromS, toS]);
    else if (kind === 'belly') belly.push([fromS, toS]);
    else if (kind === 'paced' && !paced) paced = [fromS, toS];
    else if (kind !== 'quiet') throw new Error(`segments file: segment ${i + 1} has kind ${JSON.stringify(kind)}`);
  }
  if (!chest.length || !belly.length) throw new Error('segments file: at least one chest and one belly segment');
  return { chest, belly, paced };
}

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
  layout: G1Layout = configLayout(g1),
): G1Report {
  const { breaths, rates } = replay(events, cfg);
  const us = (s: number) => (s + offsetS) * 1e6;
  const within = (b: Breath, runs: G1Layout['chest']) => runs.some(([a, z]) => b.startUs >= us(a + g1.settleS) && b.endUs <= us(z));
  const clean = breaths.filter((b) => !b.talking);
  const chest = clean.filter((b) => within(b, layout.chest));
  const belly = clean.filter((b) => within(b, layout.belly));
  const nCal = { chest: cfg.calibration.chestBreaths, belly: cfg.calibration.bellyBreaths };
  const calibration = calibrate(chest, belly, cfg.calibration);
  const testChest = chest.slice(nCal.chest).map((b) => b.share);
  const testBelly = belly.slice(nCal.belly).map((b) => b.share);
  const n = testChest.length + testBelly.length;
  const kind = (shares: number[], right: (s: number) => boolean): KindScore => ({
    right: shares.filter(right).length,
    total: shares.length,
    medianShare: shares.length ? median(shares) : null,
  });
  const score = { chest: kind(testChest, (s) => s < calibration.theta), belly: kind(testBelly, (s) => s >= calibration.theta) };
  const correct = score.chest.right + score.belly.right;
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

  const [pa, pz] = layout.paced ?? [Infinity, Infinity];
  const paced = rates.filter((r) => r.stable && r.c >= cfg.engine.rateStableMinConfidence && r.t >= us(pa + g1.settleS) && r.t <= us(pz));
  const errs = paced.map((r) => Math.abs(r.v - g1.pacerBreathsPerMin));
  return {
    offsetS,
    breaths: { total: breaths.length, talking: breaths.length - clean.length, chestSegment: chest.length, bellySegment: belly.length },
    calibration,
    test: { chest: c, belly: b, accuracy, difference, auc: auc(testBelly, testChest), n },
    score,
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
