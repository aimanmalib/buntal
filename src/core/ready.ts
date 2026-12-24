// Ready & framing gate (PRD 4.1 S2). Pure and streaming: tape events in, a small status out. The screen passes when the
// picture has been valid (ValidationStatus OK) for `validationOkSeconds` AND the belly trace has been flowing for
// `lowerTraceFlowingSeconds`. While the chest trace flows but the belly trace is empty or flat for
// `lowerTraceMissingSeconds`, the player is told the waistline is out of view; after `chestOnlyOfferSeconds` of that with a
// valid picture, Firefly Bend is offered on the chest wave alone. The levels read the same status during play. Times use the event clock `at` (ms).
import type { GameConfig } from './config';
import type { TapeEvent } from './tape';

export const VALIDATION_OK = 0;

export interface ReadyStatus {
  /** Latest ValidationStatus code, or null before the first one. */
  code: number | null;
  /** Seconds the picture has been valid without a break, and seconds the belly trace has been flowing. */
  okS: number;
  flowingS: number;
  /** Chest flows while belly is missing or flat for at least `lowerTraceMissingSeconds`. */
  waistMissing: boolean;
  /** That has lasted `chestOnlyOfferSeconds` with a valid picture: offer Firefly Bend on the chest wave. */
  chestOnlyOffer: boolean;
  /** No moving chest wave for `lowerTraceMissingSeconds`: no level can be played, with or without the belly. */
  wavesLost: boolean;
  passed: boolean;
}

interface Point {
  at: number;
  v: number;
}

export class ReadyGate {
  private code: number | null = null;
  private okSince: number | null = null;
  private flowSince: number | null = null;
  private missingSince: number | null = null;
  private lostSince: number | null = null;
  private lower: Point[] = [];
  private upper: Point[] = [];
  private now = 0;
  private passedOnce = false;

  constructor(private readonly cfg: GameConfig['ready']) {}

  push(e: TapeEvent): ReadyStatus {
    this.now = Math.max(this.now, e.at);
    if (e.k === 'validation') {
      if (e.code !== this.code) this.okSince = e.code === VALIDATION_OK ? e.at : null;
      this.code = e.code;
    } else if (e.k === 'metrics') {
      this.track(this.lower, e.at, e.lower.map((s) => s.v));
      this.track(this.upper, e.at, e.upper.map((s) => s.v));
      const lowFlows = this.flows(this.lower);
      const upFlows = this.flows(this.upper);
      if (lowFlows) this.flowSince ??= e.at;
      else this.flowSince = null;
      if (upFlows && !lowFlows) this.missingSince ??= e.at;
      else this.missingSince = null;
      if (upFlows) this.lostSince = null;
      else this.lostSince ??= e.at;
    } else if (e.k === 'end' || e.k === 'error') {
      this.okSince = this.flowSince = this.missingSince = this.lostSince = null;
    }
    return this.status();
  }

  status(): ReadyStatus {
    const okS = this.okSince === null ? 0 : (this.now - this.okSince) / 1000;
    const flowingS = this.flowSince === null ? 0 : (this.now - this.flowSince) / 1000;
    const missingS = this.missingSince === null ? 0 : (this.now - this.missingSince) / 1000;
    const waistMissing = missingS >= this.cfg.lowerTraceMissingSeconds;
    const chestOnlyOffer = missingS >= this.cfg.chestOnlyOfferSeconds && okS >= this.cfg.validationOkSeconds;
    const wavesLost = this.lostSince !== null && (this.now - this.lostSince) / 1000 >= this.cfg.lowerTraceMissingSeconds;
    this.passedOnce ||= okS >= this.cfg.validationOkSeconds && flowingS >= this.cfg.lowerTraceFlowingSeconds;
    return { code: this.code, okS, flowingS, waistMissing, chestOnlyOffer, wavesLost, passed: this.passedOnce };
  }

  /** Keeps the samples of the last `flatWindowS`. The SDK often sends a packet with one trace only (in the 180 s file
   * tape, 1164 of 3977 packets carry the chest and no belly), so an empty packet changes nothing: a trace counts as
   * missing once its newest sample is older than `flatWindowS` (see flows). */
  private track(buf: Point[], at: number, values: number[]): void {
    if (!values.length) return;
    for (const v of values) buf.push({ at, v });
    const from = at - this.cfg.flatWindowS * 1000;
    while (buf.length && buf[0].at < from) buf.shift();
  }

  /** Flowing = samples are arriving and their range over the window is above `flatRange` (not a flat line). */
  private flows(buf: Point[]): boolean {
    if (!buf.length || this.now - buf[buf.length - 1].at > this.cfg.flatWindowS * 1000) return false;
    let lo = Infinity, hi = -Infinity;
    for (const p of buf) {
      lo = Math.min(lo, p.v);
      hi = Math.max(hi, p.v);
    }
    return hi - lo > this.cfg.flatRange;
  }
}
