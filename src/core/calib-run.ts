// Calibration run (PRD 4.1 S3): three chest breaths, then three belly breaths, then the honest result from calibrate().
// Breaths come from the shared BreathEngine; a breath counts for the current phase only when it starts after the phase
// began and does not overlap talking. A phase that waits longer than `phaseTimeoutS` ends the run as a fail
// ("too few breaths"), so the screen never hangs. Pure: the screen feeds it engine output and the event clock.
import { calibrate, type CalibBreath, type Calibration } from './calib';
import type { Breath } from './breath';
import type { GameConfig } from './config';

export type CalibPhase = 'chest' | 'belly' | 'done';

export interface CalibProgress {
  phase: CalibPhase;
  chest: number;
  belly: number;
  /** Set once, when the run ends. */
  result: Calibration | null;
}

export class CalibrationRun {
  private phase: CalibPhase = 'chest';
  private chest: CalibBreath[] = [];
  private belly: CalibBreath[] = [];
  private result: Calibration | null = null;
  private phaseStartUs: number | null = null;
  private phaseStartAt: number | null = null;

  constructor(private readonly cfg: GameConfig['calibration']) {}

  /**
   * `nowUs` = SDK time of the latest engine frame (null when none yet); `at` = event clock in ms.
   * Returns the progress after these breaths.
   */
  push(breaths: readonly Breath[], nowUs: number | null, at: number): CalibProgress {
    if (this.phase === 'done') return this.progress();
    this.phaseStartAt ??= at;
    if (this.phaseStartUs === null && nowUs !== null) this.phaseStartUs = nowUs;
    for (const b of breaths) {
      if (this.isDone()) break;
      if (b.talking || this.phaseStartUs === null || b.startUs < this.phaseStartUs) continue;
      const list = this.phase === 'chest' ? this.chest : this.belly;
      list.push({ share: b.share, aLow: b.aLow });
      if (this.phase === 'chest' && list.length >= this.cfg.chestBreaths) this.next('belly', b.endUs, at);
      else if (this.phase === 'belly' && list.length >= this.cfg.bellyBreaths) this.finish();
    }
    if (!this.isDone() && (at - this.phaseStartAt) / 1000 >= this.cfg.phaseTimeoutS) this.finish();
    return this.progress();
  }

  private isDone(): boolean {
    return this.phase === 'done';
  }

  progress(): CalibProgress {
    return { phase: this.phase, chest: this.chest.length, belly: this.belly.length, result: this.result };
  }

  private next(phase: CalibPhase, startUs: number, at: number): void {
    this.phase = phase;
    this.phaseStartUs = startUs;
    this.phaseStartAt = at;
  }

  private finish(): void {
    this.result = calibrate(this.chest, this.belly, this.cfg);
    this.phase = 'done';
  }
}
