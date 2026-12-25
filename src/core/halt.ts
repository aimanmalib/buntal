// Which cause the player reads when the input ends with an SDK error (lang halt.cause.*, config ui.halt.causeByCode).
// One place, so Ready, calibration and the levels never tell different stories about the same error.
import type { GameConfig } from './config';

/** 'other' = the SDK gave a code the config does not name. Null = no SDK code: the camera or the start itself failed. */
export function haltCause(cfg: GameConfig, code: number | null): string | null {
  if (code === null || code <= 0) return null;
  return (cfg.ui.halt.causeByCode as Record<string, string>)[String(code)] ?? 'other';
}
