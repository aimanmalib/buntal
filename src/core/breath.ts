// Breath engine (PRD 4.3): SDK chest (upper) and belly (lower) traces in, one frame per 1/30 s out, plus each
// completed breath with its chest and belly amplitudes. Pure and streaming: the game, the calibration screen, the
// G1 analysis script and the tests all feed it the same way. Every number comes from config/game.json.
import { classifyShare, type Calibration } from './calib';
import { config, type GameConfig } from './config';
import { Segmenter, type Phase, type Segment, type Turn } from './segment';
import { ChannelFilter, clamp, Resampler, type GridPoint } from './signal';
import { TalkGate } from './talk';
import type { RateSample, Sample, TalkSample } from './tape';

export type Lead = 'belly' | 'chest';

export interface Frame {
  /** Grid time in SDK microseconds. */
  t: number;
  /** Detrended smoothed traces, in raw SDK units (chest, belly). */
  up: number;
  low: number;
  /** s = z(upper) + z(lower); chest only: s = z(upper) x chestOnlyGain. */
  s: number;
  phase: Phase;
  /** Lead of the current breath (kept from the last breath while undecided); null before calibration. */
  lead: Lead | null;
  /** Belly share of the inhale so far, once it is at least `classifyAfterInhaleS` old. */
  sharePartial: number | null;
  /** Level 1 lift 0..1 (already scaled down when the breath is chest-led). */
  lift: number;
  /** True on the one frame where a breath first reads as chest-led. */
  hiccup: boolean;
  /** Level 2: exhaling for at least `exhaleMinS`, and the current strength 0..currentMax. */
  exhaling: boolean;
  current: number;
  /** Talking pause (PRD 4.3 step 8). */
  paused: boolean;
  /** First frame after a gap in the traces longer than `gapMaxS`. */
  gap: boolean;
  /** Filters have settled (`warmupS` since start or since the last gap); breaths are only segmented when warm. */
  warm: boolean;
}

export interface Breath {
  startUs: number;
  peakUs: number;
  endUs: number;
  durationS: number;
  /** Amplitude on s (z units). */
  amp: number;
  /** Peak-to-trough of the smoothed chest and belly traces inside the breath (raw units). */
  aUp: number;
  aLow: number;
  /** aLow / (aLow + aUp); 0.5 when both are zero. */
  share: number;
  /** The breath overlaps a talking pause: callers must not use it for calibration or scoring. */
  talking: boolean;
}

export interface MetricsInput {
  upper: readonly Sample[];
  lower: readonly Sample[];
  rate?: readonly RateSample[];
  talking?: readonly TalkSample[];
}

export type EngineConfig = Pick<GameConfig, 'engine' | 'level1' | 'level2' | 'talking'>;

interface Stored {
  n: number;
  up: number;
  low: number;
  paused: boolean;
}

/** Level 1 values of a chest-only frame: nothing about the belly is known. */
const NO_BELLY = { lead: null, sharePartial: null, lift: 0, hiccup: false } as const;

/** Breath share; 0.5 when neither trace moved. */
export function shareOf(aLow: number, aUp: number): number {
  const sum = aLow + aUp;
  return sum > 0 ? aLow / sum : 0.5;
}

/** Latest breathing rate when the SDK marks it stable with enough confidence; otherwise null (UI shows a dash). */
export function displayRate(samples: readonly RateSample[], minConfidence: number): number | null {
  const last = samples.at(-1);
  return last && last.stable && last.c >= minConfidence ? last.v : null;
}

export class BreathEngine {
  private readonly hz: number;
  private readonly usPerStep: number;
  private resUp!: Resampler;
  private resLow!: Resampler;
  private fUp!: ChannelFilter;
  private fLow!: ChannelFilter;
  private readonly seg: Segmenter;
  private readonly talk: TalkGate;
  private upQ: GridPoint[] = [];
  private lowQ: GridPoint[] = [];
  private buf: Stored[] = [];
  private lastN: number | null = null;
  private sinceReset = 0;
  private prevS: number | null = null;
  private exhaleRun = 0;
  private lead: Lead | null = null;
  private inhale: { from: Turn; lowAt: number; upMin: number; upMax: number; lowMin: number; lowMax: number } | null = null;
  private breathLead: Lead | null = null;
  private breathStart: { n: number; low: number } | null = null;
  private hiccupDone = false;
  private latestRate: RateSample[] = [];
  private upperOnly = false;
  calibration: Calibration | null = null;

  constructor(private readonly cfg: EngineConfig = config) {
    this.hz = cfg.engine.resampleHz;
    this.usPerStep = 1e6 / this.hz;
    this.seg = new Segmenter({
      hz: this.hz,
      hysteresis: cfg.engine.segmentHysteresisZ,
      breathMinS: cfg.engine.breathMinS,
      breathMaxS: cfg.engine.breathMaxS,
      minAmplitudeOfMedian: cfg.engine.minAmplitudeOfMedian,
      medianBreaths: cfg.engine.medianBreaths,
    });
    this.talk = new TalkGate(cfg.talking.pauseAfterS, cfg.talking.resumeAfterS);
    this.resetFilters();
  }

  /** Latest stable breathing rate, or null. */
  get rate(): number | null {
    return displayRate(this.latestRate, this.cfg.engine.rateStableMinConfidence);
  }

  /** True while frames come from the chest wave alone (the belly is out of the picture). */
  get chestOnly(): boolean {
    return this.upperOnly;
  }

  /**
   * Chest only: one frame per chest sample, low = 0, no lead, no lift (Level 2 needs the out-breath only). Turning it
   * on runs the chest samples that waited for a belly partner through the filters, so they are warm, and drops the
   * frames: play goes on from now, not from the backlog. Turning it off starts the filters afresh, as after a gap.
   */
  setChestOnly(on: boolean): void {
    if (on === this.upperOnly) return;
    this.upperOnly = on;
    this.lowQ = [];
    this.lead = null;
    if (on) {
      this.seg.reset();
      this.inhale = this.breathStart = this.breathLead = this.prevS = null;
      this.exhaleRun = 0;
      for (const p of this.upQ) this.frame(p.n, p.v, null);
    } else {
      this.resetFilters();
    }
    this.upQ = [];
  }

  push(m: MetricsInput): { frames: Frame[]; breaths: Breath[] } {
    if (m.rate?.length) this.latestRate = [...m.rate];
    if (m.talking?.length) this.talk.push(m.talking);
    this.upQ.push(...this.resUp.push(m.upper));
    this.lowQ.push(...this.resLow.push(m.lower));
    const frames: Frame[] = [];
    const breaths: Breath[] = [];
    if (this.upperOnly) {
      this.lowQ = [];
      for (const p of this.upQ) {
        const out = this.frame(p.n, p.v, null);
        frames.push(out.frame);
        if (out.breath) breaths.push(out.breath);
      }
      this.upQ = [];
      return { frames, breaths };
    }
    while (this.upQ.length && this.lowQ.length) {
      const a = this.upQ[0];
      const b = this.lowQ[0];
      if (a.n !== b.n) {
        (a.n < b.n ? this.upQ : this.lowQ).shift(); // unmatched grid point (one channel paused): drop it
        continue;
      }
      this.upQ.shift();
      this.lowQ.shift();
      const out = this.frame(a.n, a.v, b.v);
      frames.push(out.frame);
      if (out.breath) breaths.push(out.breath);
    }
    return { frames, breaths };
  }

  private resetFilters(): void {
    const e = this.cfg.engine;
    this.resUp ??= new Resampler(this.hz, e.gapMaxS);
    this.resLow ??= new Resampler(this.hz, e.gapMaxS);
    this.fUp = new ChannelFilter(this.hz, e.emaTauMs, e.baselineWindowS, e.zWindowS, e.zMinSd);
    this.fLow = new ChannelFilter(this.hz, e.emaTauMs, e.baselineWindowS, e.zWindowS, e.zMinSd);
    this.seg.reset();
    this.sinceReset = 0;
    this.prevS = null;
    this.exhaleRun = 0;
    this.inhale = null;
    this.breathStart = null;
    this.breathLead = null;
    this.buf = [];
  }

  /** `vLow` null = chest only. */
  private frame(n: number, vUp: number, vLow: number | null): { frame: Frame; breath: Breath | null } {
    const gap = this.lastN !== null && (n - this.lastN) / this.hz > this.cfg.engine.gapMaxS;
    if (gap) this.resetFilters();
    this.lastN = n;
    const t = n * this.usPerStep;
    const up = this.fUp.step(vUp);
    const low = vLow === null ? { d: 0, z: 0 } : this.fLow.step(vLow);
    const s = vLow === null ? up.z * this.cfg.engine.chestOnlyGain : up.z + low.z;
    const paused = this.talk.isPaused(t);
    this.sinceReset += 1;
    const warm = this.sinceReset / this.hz >= this.cfg.engine.warmupS;
    this.buf.push({ n, up: up.d, low: low.d, paused });
    const keep = Math.ceil((this.cfg.engine.breathMaxS + 5) * this.hz);
    if (this.buf.length > keep * 2) this.buf = this.buf.slice(-keep);

    const segment = warm ? this.seg.step(n, s) : null;
    const breath = segment ? this.features(segment) : null;
    const l1 = vLow === null ? NO_BELLY : this.level1(n, up.d, low.d, paused);
    const l2 = this.level2(s, paused);
    const frame: Frame = { t, up: up.d, low: low.d, s, phase: warm ? this.seg.phase : 'unknown', ...l1, ...l2, paused, gap, warm };
    return { frame, breath };
  }

  private features(seg: Segment): Breath {
    let upMin = Infinity, upMax = -Infinity, lowMin = Infinity, lowMax = -Infinity;
    let talking = false;
    for (const f of this.buf) {
      if (f.n < seg.start.n || f.n > seg.end.n) continue;
      upMin = Math.min(upMin, f.up);
      upMax = Math.max(upMax, f.up);
      lowMin = Math.min(lowMin, f.low);
      lowMax = Math.max(lowMax, f.low);
      talking ||= f.paused;
    }
    const aUp = Number.isFinite(upMax) ? upMax - upMin : 0;
    const aLow = Number.isFinite(lowMax) ? lowMax - lowMin : 0;
    return {
      startUs: seg.start.n * this.usPerStep,
      peakUs: seg.peak.n * this.usPerStep,
      endUs: seg.end.n * this.usPerStep,
      durationS: (seg.end.n - seg.start.n) / this.hz,
      amp: seg.amp,
      aUp,
      aLow,
      share: shareOf(aLow, aUp),
      talking,
    };
  }

  /** Real-time Level 1 (PRD 4.3 step 6). */
  private level1(n: number, up: number, low: number, paused: boolean) {
    const p = this.cfg.level1;
    const from = this.seg.inhaleFrom;
    let sharePartial: number | null = null;
    let hiccup = false;
    if (from && this.inhale?.from !== from) {
      // A new inhale: seed the running extremes from the frames since its trough.
      const since = this.buf.filter((f) => f.n >= from.n);
      const at = since[0] ?? { up, low };
      this.inhale = { from, lowAt: at.low, upMin: at.up, upMax: at.up, lowMin: at.low, lowMax: at.low };
      for (const f of since) this.extend(f.up, f.low);
      this.breathStart = { n: from.n, low: at.low };
      this.breathLead = null;
      this.hiccupDone = false;
    } else if (!from) {
      this.inhale = null;
    }
    if (this.inhale) {
      this.extend(up, low);
      const i = this.inhale;
      if ((n - i.from.n) / this.hz >= p.classifyAfterInhaleS) {
        sharePartial = shareOf(i.lowMax - i.lowMin, i.upMax - i.upMin);
        if (this.calibration?.pass && !paused) {
          const next = classifyShare(sharePartial, this.calibration.theta, p.hysteresis, this.breathLead ?? this.lead);
          this.breathLead = next;
          if (next) this.lead = next;
          if (next === 'chest' && !this.hiccupDone) hiccup = this.hiccupDone = true;
        }
      }
    }
    const k = this.calibration?.pass ? this.calibration.k : 0;
    let lift = this.breathStart && !paused ? clamp((low - this.breathStart.low) * k, 0, 1) : 0;
    if (this.breathLead === 'chest') lift *= p.chestLiftFactor;
    return { lead: this.calibration?.pass ? this.lead : null, sharePartial, lift, hiccup };
  }

  private extend(up: number, low: number): void {
    const i = this.inhale!;
    i.upMin = Math.min(i.upMin, up);
    i.upMax = Math.max(i.upMax, up);
    i.lowMin = Math.min(i.lowMin, low);
    i.lowMax = Math.max(i.lowMax, low);
  }

  /** Level 2 exhale current (PRD 4.3 step 9). */
  private level2(s: number, paused: boolean): { exhaling: boolean; current: number } {
    const p = this.cfg.level2;
    const dsdt = this.prevS === null ? 0 : (s - this.prevS) * this.hz;
    this.prevS = s;
    this.exhaleRun = dsdt < -p.exhaleEpsilon ? this.exhaleRun + 1 : 0;
    const exhaling = !paused && this.exhaleRun / this.hz >= p.exhaleMinS;
    return { exhaling, current: exhaling ? clamp(-dsdt * p.currentGain, 0, p.currentMax) : 0 };
  }
}

/** Critically damped spring step toward `target` (PRD 4.3 step 6, omega in rad/s, dt in seconds). */
export function springStep(x: number, v: number, target: number, omega: number, dt: number): { x: number; v: number } {
  const d = x - target;
  const e = Math.exp(-omega * dt);
  const c = v + omega * d;
  return { x: target + (d + c * dt) * e, v: (v - omega * c * dt) * e };
}
