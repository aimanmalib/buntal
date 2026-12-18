// Drives the keyboard simulator through the breath engine for game tests: a calibration first (so Level 1 has theta
// and the lift gain), then any plan of held keys. Returns every frame and completed breath with the lead at that time.
import { BreathEngine, type Breath, type Frame } from '../../src/core/breath';
import { CalibrationRun } from '../../src/core/calib-run';
import { config } from '../../src/core/config';
import type { TapeEvent } from '../../src/core/tape';
import { createSimSource, type SimKeys } from '../../src/input/sim';

export type Plan = Array<[keyof SimKeys | null, number]>;

export const breaths = (k: keyof SimKeys, n: number, inS = 2.5, outS = 3): Plan =>
  Array.from({ length: n }, () => [[k, inS], [null, outS]] as Plan).flat();

export interface Step {
  frames: Frame[];
  breaths: Breath[];
  validation: { code: number; at: number }[];
  at: number;
}

export function simPlayer(seed = 3) {
  const src = createSimSource(config.sim, { seed, stableMinConfidence: config.engine.rateStableMinConfidence });
  const engine = new BreathEngine();
  let at = 0;
  const run = (plan: Plan, each: (s: Step) => void) => {
    for (const [key, s] of plan) {
      const keys: SimKeys = { belly: key === 'belly', chest: key === 'chest', talk: key === 'talk' };
      for (let t = 0; t < s * 1000; t += 50) {
        at += 50;
        const step: Step = { frames: [], breaths: [], validation: [], at };
        for (const e of src.step(50, keys) as TapeEvent[]) {
          if (e.k === 'validation') step.validation.push({ code: e.code, at });
          if (e.k !== 'metrics') continue;
          const out = engine.push(e);
          step.frames.push(...out.frames);
          step.breaths.push(...out.breaths);
        }
        each(step);
      }
    }
  };
  /** Runs the S3 calibration on the same engine; true when it passed. */
  const calibrate = (): boolean => {
    const calib = new CalibrationRun(config.calibration);
    let last = calib.progress();
    run([[null, 6], ...breaths('chest', 4), ...breaths('belly', 4)], (s) => {
      const t = s.frames.at(-1)?.t ?? null;
      last = calib.push(s.breaths, t, s.at);
    });
    engine.calibration = last.result?.pass ? last.result : null;
    return !!last.result?.pass;
  };
  return { engine, run, calibrate };
}
