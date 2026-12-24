// One play session: the input controller plus the shared breath engine, the S2 ready gate and the S3 calibration run.
// Every source (live, file, tape, sim) feeds the same tape events, so screens only listen to SessionUpdate.
import { BreathEngine, type Breath, type Frame } from '../core/breath';
import { CalibrationRun, type CalibProgress } from '../core/calib-run';
import type { GameConfig, InputMode } from '../core/config';
import { ReadyGate, type ReadyStatus } from '../core/ready';
import type { TapeEvent } from '../core/tape';
import type { LiveDeps } from '../input/live';
import { createInputController, type BuntalBridge, type InputController, type StartOutcome } from './source';

export interface SessionUpdate {
  event: TapeEvent;
  frames: Frame[];
  /** Breaths completed by these frames (the levels use them for pace and counts). */
  breaths: Breath[];
  ready: ReadyStatus;
  calib: CalibProgress | null;
}

export class PlaySession {
  readonly controller: InputController;
  private engine: BreathEngine;
  private gate: ReadyGate;
  private calib: CalibrationRun | null = null;
  private lastUs: number | null = null;
  private listener: ((u: SessionUpdate) => void) | null = null;
  ended: TapeEvent | null = null;

  constructor(
    readonly mode: InputMode,
    private readonly cfg: GameConfig,
    bridge: BuntalBridge,
    liveDeps: () => LiveDeps,
    private readonly tap: (e: TapeEvent) => void,
    cameraId: () => string = () => '',
  ) {
    this.engine = new BreathEngine(cfg);
    this.gate = new ReadyGate(cfg.ready);
    this.controller = createInputController(mode, cfg, bridge, (e) => this.onEvent(e), liveDeps, cameraId);
  }

  /** One listener: the screen on show. */
  listen(cb: ((u: SessionUpdate) => void) | null): void {
    this.listener = cb;
  }

  start(): Promise<StartOutcome> {
    return this.controller.start();
  }

  stop(): Promise<void> {
    return this.controller.stop();
  }

  /** Starts (or restarts, for Redo) the calibration run on the warm engine. */
  startCalibration(): CalibProgress {
    this.calib = new CalibrationRun(this.cfg.calibration);
    return this.calib.progress();
  }

  get calibration(): CalibProgress | null {
    return this.calib?.progress() ?? null;
  }

  /** Latest stable breathing rate (breaths per minute), or null: the screens show a dash. */
  get rate(): number | null {
    return this.engine.rate;
  }

  /** True when S3 passed on this session, so Level 1 can run. */
  get canPlayBelly(): boolean {
    return !!this.engine.calibration?.pass;
  }

  /** The engine runs on the chest wave alone (see BreathEngine.setChestOnly). */
  get chestOnly(): boolean {
    return this.engine.chestOnly;
  }

  setChestOnly(on: boolean): void {
    this.engine.setChestOnly(on);
  }

  get ready(): ReadyStatus {
    return this.gate.status();
  }

  private onEvent(e: TapeEvent): void {
    this.tap(e);
    if (e.k === 'end') this.ended = e;
    const ready = this.gate.push(e);
    let frames: Frame[] = [];
    let breaths: Breath[] = [];
    let calib = this.calib?.progress() ?? null;
    if (e.k === 'metrics') {
      const out = this.engine.push(e);
      frames = out.frames;
      breaths = out.breaths;
      if (frames.length) this.lastUs = frames[frames.length - 1].t;
      if (this.calib) {
        calib = this.calib.push(out.breaths, this.lastUs, e.at);
        // A passing calibration drives Level 1 (theta, lift gain); a failed one leaves the engine on the Level 2 path.
        if (calib.result) this.engine.calibration = calib.result.pass ? calib.result : null;
      }
    }
    this.listener?.({ event: e, frames, breaths, ready, calib });
  }
}
