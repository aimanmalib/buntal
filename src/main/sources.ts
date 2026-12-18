// Main-process input sources: 'file' (a video through the SDK at 1x) and 'tape' (recorded SDK output, no SDK, no
// credit). Each forwards tape events to the renderer. 'live' and 'sim' run in the renderer. Dependencies injected.
import type { GameConfig, InputMode } from '../core/config';
import { parseTape, type TapeEvent } from '../core/tape';
import { runFileSession, type SdkModule } from '../input/file';
import { replayTape, type Scheduler } from '../input/tape-replay';

export interface MainSourceDeps {
  cfg: GameConfig;
  env: Record<string, string | undefined>;
  readText(path: string): string;
  apiKey(): string | null;
  loadSdk(): SdkModule;
  timers: Scheduler;
  send(event: TapeEvent): void;
}

export type StartResult = { ok: true; stop: () => void } | { ok: false; reason: 'not-main-mode' | 'no-path' | 'no-key' | 'bad-tape' };

/** Starts the file or tape source named by the env selector. Live and sim are refused: the renderer owns them. */
export function startMainSource(mode: InputMode, d: MainSourceDeps): StartResult {
  const at0 = Date.now();
  const failEnd = () => d.send({ k: 'end', at: Date.now() - at0, reason: 'error' });
  if (mode === 'tape') {
    const path = d.env[d.cfg.input.tapeEnvVar];
    if (!path) return { ok: false, reason: 'no-path' };
    let events: TapeEvent[];
    try {
      events = parseTape(d.readText(path)).events;
    } catch {
      return { ok: false, reason: 'bad-tape' };
    }
    return { ok: true, stop: replayTape(events, d.send, d.timers) };
  }
  if (mode === 'file') {
    const path = d.env[d.cfg.input.fileEnvVar];
    if (!path) return { ok: false, reason: 'no-path' };
    const apiKey = d.apiKey();
    if (!apiKey) return { ok: false, reason: 'no-key' };
    const fps = Number(d.env[d.cfg.input.fileFpsEnvVar]) || d.cfg.input.fileFpsDefault;
    const abort = new AbortController();
    runFileSession({ videoPath: path, apiKey, fps, cfg: d.cfg, sdk: d.loadSdk(), onEvent: d.send, signal: abort.signal }).catch(failEnd);
    return { ok: true, stop: () => abort.abort() };
  }
  return { ok: false, reason: 'not-main-mode' };
}

/** Which main-process source a session start runs. A video the player picked in Settings (Play from a video file)
 * wins when the renderer asks for 'file'; otherwise the env selector decides, as before. */
export function mainSourceFor(
  requested: unknown,
  envMode: InputMode,
  chosenFile: string | null,
  env: Record<string, string | undefined>,
  fileEnvVar: string,
): { mode: InputMode; env: Record<string, string | undefined> } {
  if (requested === 'file' && chosenFile) return { mode: 'file', env: { ...env, [fileEnvVar]: chosenFile } };
  return { mode: envMode, env };
}
