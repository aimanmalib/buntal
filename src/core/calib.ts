// Calibration (PRD 4.3 step 5): three chest breaths and three belly breaths give the belly share midpoint theta that
// later separates belly-led from chest-led breaths, and the lift gain k. Pure function; thresholds come from config.
import { config, type GameConfig } from './config';
import { median } from './signal';

/** The two features of one breath that calibration needs. `share` = A_low / (A_low + A_up). */
export interface CalibBreath {
  share: number;
  aLow: number;
}

export type CalibFailure = 'too-few-breaths' | 'difference-too-small' | 'too-few-correct';

export interface Calibration {
  pass: boolean;
  /** Mean belly share of the chest breaths and of the belly breaths. */
  shareChest: number;
  shareBelly: number;
  /** d = shareBelly - shareChest. */
  difference: number;
  /** Midpoint threshold: share >= theta reads as belly-led. */
  theta: number;
  /** How many of the calibration breaths fall on the right side of theta, out of `total`. */
  correct: number;
  total: number;
  /** Lift gain: 1 / median belly amplitude of the belly breaths (0 when unknown). */
  k: number;
  failure?: CalibFailure;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Uses the first configured number of breaths of each kind; extra breaths are ignored. */
export function calibrate(
  chest: readonly CalibBreath[],
  belly: readonly CalibBreath[],
  cfg: GameConfig['calibration'] = config.calibration,
): Calibration {
  const c = chest.slice(0, cfg.chestBreaths);
  const b = belly.slice(0, cfg.bellyBreaths);
  const total = cfg.chestBreaths + cfg.bellyBreaths;
  if (c.length < cfg.chestBreaths || b.length < cfg.bellyBreaths) {
    return { pass: false, shareChest: 0, shareBelly: 0, difference: 0, theta: 0.5, correct: 0, total, k: 0, failure: 'too-few-breaths' };
  }
  const shareChest = mean(c.map((x) => x.share));
  const shareBelly = mean(b.map((x) => x.share));
  const difference = shareBelly - shareChest;
  const theta = (shareBelly + shareChest) / 2;
  const correct = c.filter((x) => x.share < theta).length + b.filter((x) => x.share >= theta).length;
  const aLow = median(b.map((x) => x.aLow));
  const k = aLow > 0 ? 1 / aLow : 0;
  // Scale the "5 of 6" rule to the configured breath count.
  const needed = Math.ceil((cfg.minCorrectOfSix / 6) * total);
  const failure: CalibFailure | undefined =
    difference < cfg.minShareDifference ? 'difference-too-small' : correct < needed ? 'too-few-correct' : undefined;
  return { pass: !failure, shareChest, shareBelly, difference, theta, correct, total, k, failure };
}

/** Belly-led / chest-led with hysteresis around theta; inside the band the previous lead is kept. */
export function classifyShare(
  share: number,
  theta: number,
  hysteresis: number,
  previous: 'belly' | 'chest' | null,
): 'belly' | 'chest' | null {
  if (share >= theta + hysteresis) return 'belly';
  if (share <= theta - hysteresis) return 'chest';
  return previous;
}
