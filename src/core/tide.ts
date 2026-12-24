// Tide card (PRD 4.1 S6): what one round leaves behind. Plankton or river distance, belly-led breaths n/N, the
// breathing rate at the start and at the end from stable readings only, and the last 60 s of both waves. Pure and
// in memory: nothing is written unless the player presses Save card.
import type { Breath, Frame } from './breath';
import type { GameConfig } from './config';
import type { RateSample } from './tape';

export interface TideCard {
  schema: 1;
  level: 'l1' | 'l2';
  /** ISO time the round ended. */
  endedAt: string;
  /** Level 1: plankton eaten. */
  plankton?: number;
  /** Level 2: how far down the river (0..100) and whether Buntal reached the tree. */
  distancePct?: number;
  reached?: boolean;
  /** Level 2: slow breaths out that carried the current. */
  breathsOut?: number;
  /** Level 2 played, all or in part, on the chest wave alone: belly breaths are then not counted and not drawn. */
  chestOnly?: true;
  /** Belly-led breaths of all counted breaths; null when no breath had a lead (calibration did not pass) or in a chest-only round. */
  belly: { n: number; total: number } | null;
  /** Breaths per minute from stable SDK readings only; null when fewer than two stable readings arrived. */
  rate: { start: number; end: number; readings: number } | null;
  /** Both smoothed waves over the last `seconds`, evenly thinned to at most chartPoints values each. */
  chart: { seconds: number; chest: number[]; belly: number[] };
}

export type TideResult = Pick<TideCard, 'level' | 'plankton' | 'distancePct' | 'reached' | 'breathsOut' | 'chestOnly'> & {
  /** The level's own n/N when it keeps one (Level 1); otherwise the tracker's count is used. */
  belly?: { n: number; total: number };
};

export class TideTracker {
  private up: number[] = [];
  private low: number[] = [];
  private readonly maxFrames: number;
  private rates: number[] = [];
  private counted = 0;
  private bellyLed = 0;
  private withLead = 0;

  constructor(private readonly cfg: GameConfig) {
    this.maxFrames = Math.max(2, Math.round(cfg.card.chartSeconds * cfg.engine.resampleHz));
  }

  reset(): void {
    this.up = [];
    this.low = [];
    this.rates = [];
    this.counted = 0;
    this.bellyLed = 0;
    this.withLead = 0;
  }

  frames(list: readonly Frame[]): void {
    for (const f of list) {
      this.up.push(f.up);
      this.low.push(f.low);
    }
    const extra = this.up.length - this.maxFrames;
    if (extra > 0) {
      this.up.splice(0, extra);
      this.low.splice(0, extra);
    }
  }

  /** Keeps only readings the SDK marks stable with enough confidence (PRD 4.3 step 7). */
  rate(samples: readonly RateSample[]): void {
    for (const r of samples) if (r.stable && r.c >= this.cfg.engine.rateStableMinConfidence && Number.isFinite(r.v)) this.rates.push(r.v);
  }

  /** Completed breaths and the lead the engine gave them (talking breaths are not counted, as in Level 1). */
  breaths(list: readonly Breath[], lead: 'belly' | 'chest' | null): void {
    for (const b of list) {
      if (b.talking) continue;
      this.counted++;
      if (lead) this.withLead++;
      if (lead === 'belly') this.bellyLed++;
    }
  }

  card(result: TideResult, endedAt: Date): TideCard {
    const { belly, ...rest } = result;
    const ownBelly = this.withLead > 0 ? { n: this.bellyLed, total: this.counted } : null;
    return {
      schema: 1,
      ...rest,
      endedAt: endedAt.toISOString(),
      belly: rest.chestOnly ? null : (belly ?? ownBelly),
      rate: this.rates.length >= 2 ? { start: round1(this.rates[0]), end: round1(this.rates[this.rates.length - 1]), readings: this.rates.length } : null,
      chart: { seconds: this.cfg.card.chartSeconds, chest: thin(this.up, this.cfg.card.chartPoints), belly: rest.chestOnly ? [] : thin(this.low, this.cfg.card.chartPoints) },
    };
  }
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** Evenly picks at most n values (first and last kept), rounded to 3 decimals for a small JSON. */
export function thin(xs: readonly number[], n: number): number[] {
  const pick = xs.length <= n ? xs : Array.from({ length: n }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (n - 1))]);
  return pick.map((v) => Math.round(v * 1000) / 1000);
}

/** Shape check for a card coming back over IPC (main process) before it is written to disk. */
export function isTideCard(x: unknown): x is TideCard {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  const c = o.chart as Record<string, unknown> | undefined;
  const nums = (a: unknown) => Array.isArray(a) && a.every((v) => typeof v === 'number' && Number.isFinite(v));
  return o.schema === 1 && (o.level === 'l1' || o.level === 'l2') && typeof o.endedAt === 'string' && !!c && nums(c.chest) && nums(c.belly);
}
