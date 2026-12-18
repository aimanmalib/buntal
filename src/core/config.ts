// Typed access to config/game.json. Values are data, not code: change the JSON, not this file.
import raw from '../../config/game.json';

export type GameConfig = typeof raw;
export const config: GameConfig = raw;

export type InputMode = 'live' | 'file' | 'tape' | 'sim';

/** Picks the input source from an env value, falling back to the configured default when unset or unknown. */
export function resolveInputMode(envValue: string | undefined, cfg: GameConfig = config): InputMode {
  const allowed = cfg.input.allowed as readonly string[];
  const wanted = (envValue ?? '').trim().toLowerCase();
  return (allowed.includes(wanted) ? wanted : cfg.input.default) as InputMode;
}
