// Renderer input selector: live (camera + renderer SDK), sim (keyboard, in the renderer), file and tape (run in the
// main process, events arrive over IPC). Every source yields the same tape events, so screens never care which ran.
import type { GameConfig, InputMode } from '../core/config';
import type { KeySource } from '../core/ipc';
import type { TapeEvent } from '../core/tape';
import { createLiveSession, type LiveDeps } from '../input/live';
import { createSimSource, type SimHidden, type SimKeys } from '../input/sim';

export interface BuntalBridge {
  /** Set by the browser simulation (src/web): simulator only, so camera, key, file, log and recorder controls stay out. */
  web?: { repoUrl: string };
  /** Export log (main writes the zip). Optional so test bridges can leave it out. */
  log?: { export(payload: unknown): Promise<{ ok: boolean; name?: string }> };
  /** Save card: PNG + JSON to a folder the player picks. */
  card?: { save(payload: unknown): Promise<{ ok: boolean; name?: string; canceled?: boolean }> };
  /** Settings > Play from a video file: opens the file dialog in main. */
  file?: { choose(): Promise<{ ok: boolean; name?: string }> };
  /** Demo recorder (PRD 4.5): main writes the WebM chunks and tape lines to Videos/Buntal. */
  recorder?: {
    start(): Promise<{ ok: boolean; name?: string }>;
    chunk(data: ArrayBuffer): Promise<boolean>;
    tape(lines: string[]): Promise<boolean>;
    stop(): Promise<{ ok: boolean; name?: string; bytes?: number; full?: boolean }>;
  };
  readiness(): Promise<{ verdict: 'ready' | 'limited' | 'blocked' | 'inconclusive'; reason: string }>;
  key: { status(): Promise<KeySource>; get(): Promise<string | null>; set(k: string): Promise<boolean>; clear(): Promise<boolean> };
  source: {
    start(mode?: string): Promise<{ ok: boolean; reason?: string }>;
    stop(): Promise<boolean>;
    onEvent(cb: (e: unknown) => void): void;
  };
}

export type StartOutcome = { ok: true } | { ok: false; reason: string };

export interface InputController {
  start(): Promise<StartOutcome>;
  stop(): Promise<void>;
  /** Live only: the open camera stream, for the framing preview. */
  preview(): MediaStream | null;
  /** Sim only: which keys are held. */
  keys: SimKeys;
  /** Sim only: waves left out, as when the waist or chest is out of the picture. */
  hidden: SimHidden;
  /** Sim only: ends the session with an SDK-style error (error event, then end 'error'), as a lost network does. */
  fault(code: number): void;
}

/** Maps a keyboard key to a sim key using config (hold B = belly, C = chest, T = talk). */
export function simKeyFor(cfg: GameConfig, key: string): keyof SimKeys | null {
  const k = key.toLowerCase();
  const map = cfg.sim.keys as Record<keyof SimKeys, string>;
  return (Object.keys(map) as Array<keyof SimKeys>).find((name) => map[name] === k) ?? null;
}

export function createInputController(
  mode: InputMode,
  cfg: GameConfig,
  bridge: BuntalBridge,
  onEvent: (e: TapeEvent) => void,
  liveDeps: () => LiveDeps,
  cameraId: () => string = () => '',
): InputController {
  const keys: SimKeys = { belly: false, chest: false, talk: false };
  const hidden: SimHidden = {};
  let stopFn: (() => Promise<void>) | null = null;
  let faultFn: ((code: number) => void) | null = null;
  let stream: () => MediaStream | null = () => null;

  async function startLive(): Promise<StartOutcome> {
    const apiKey = await bridge.key.get();
    if (!apiKey) return { ok: false, reason: 'no-key' };
    const session = createLiveSession({ cfg, apiKey, deps: liveDeps(), onEvent, cameraId: cameraId() });
    stopFn = () => session.stop();
    stream = () => session.stream();
    return (await session.start()) ? { ok: true } : { ok: false, reason: 'live-failed' };
  }

  function startSim(): StartOutcome {
    const src = createSimSource(cfg.sim, { seed: cfg.sim.liveSeed, stableMinConfidence: cfg.engine.rateStableMinConfidence });
    const t0 = performance.now();
    const timer = setInterval(() => {
      const at = Math.round(performance.now() - t0);
      for (const e of src.step(cfg.sim.liveTickMs, keys, hidden)) onEvent({ ...e, at });
    }, cfg.sim.liveTickMs);
    stopFn = async () => {
      clearInterval(timer);
      onEvent({ k: 'end', at: Math.round(performance.now() - t0), reason: 'stopped' });
    };
    faultFn = (code) => {
      clearInterval(timer);
      stopFn = null;
      faultFn = null;
      const at = Math.round(performance.now() - t0);
      onEvent({ k: 'error', at, code, message: cfg.sim.fault.message });
      onEvent({ k: 'end', at, reason: 'error' });
    };
    return { ok: true };
  }

  async function startMain(): Promise<StartOutcome> {
    bridge.source.onEvent((e) => onEvent(e as TapeEvent));
    const r = await bridge.source.start(mode);
    stopFn = async () => {
      await bridge.source.stop();
    };
    return r.ok ? { ok: true } : { ok: false, reason: r.reason ?? 'unknown' };
  }

  return {
    keys,
    hidden,
    preview: () => stream(),
    fault: (code) => faultFn?.(code),
    async start() {
      await this.stop();
      if (mode === 'live') return startLive();
      if (mode === 'sim') return startSim();
      return startMain();
    },
    async stop() {
      const f = stopFn;
      stopFn = null;
      faultFn = null;
      await f?.();
    },
  };
}
