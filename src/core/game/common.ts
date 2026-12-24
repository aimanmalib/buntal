// Shared rules for both levels (PRD 4.1 S4-S5, KP7): what pauses play, and the game clock. Levels advance only on
// engine frames (30 per second), so a replayed tape gives the same game every time and a stalled input freezes play
// instead of running the clock out.
import { VALIDATION_OK, type ReadyStatus } from '../ready';

export type PauseReason = 'user' | 'talking' | 'signal' | LostWave;

/** A wave the level needs is gone: 'belly' (Level 1 only) or 'waves' (no chest wave either, so nothing to play on). */
export type LostWave = 'belly' | 'waves';

/** Which missing wave stops this level. Firefly Bend goes on without the belly; no level goes on without the chest. */
export function lostWave(r: Pick<ReadyStatus, 'waistMissing' | 'wavesLost'>, needsBelly: boolean): LostWave | null {
  if (r.wavesLost) return 'waves';
  return needsBelly && r.waistMissing ? 'belly' : null;
}

/** The picture must be valid: a ValidationStatus other than OK for `pauseInvalidS` pauses play until it is OK again. */
export class SignalWatch {
  private code: number | null = null;
  private badSince: number | null = null;
  private now = 0;

  constructor(private readonly pauseInvalidS: number) {}

  /** `at` is the tape clock in milliseconds. */
  validation(code: number, at: number): void {
    this.now = Math.max(this.now, at);
    this.badSince = code === VALIDATION_OK ? null : (this.badSince ?? at);
    this.code = code;
  }

  tick(at: number): void {
    this.now = Math.max(this.now, at);
  }

  /** The latest code while play is paused for it, else null. */
  get blocking(): number | null {
    if (this.badSince === null || this.code === null) return null;
    return (this.now - this.badSince) / 1000 >= this.pauseInvalidS ? this.code : null;
  }
}

/** Highest-priority reason first: the player's own pause, then talking, then the picture, then a missing wave. */
export function pauseReason(user: boolean, talking: boolean, signalCode: number | null, lost: LostWave | null = null): PauseReason | null {
  if (user) return 'user';
  if (talking) return 'talking';
  return signalCode === null ? lost : 'signal';
}

export function median(xs: readonly number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
