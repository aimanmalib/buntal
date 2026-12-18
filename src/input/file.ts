// File input (main process only): plays a recorded video through the SDK once, at real speed, and turns every SDK
// callback into a tape event. Used for development, CI-free measurement runs and the replay fallback (PRD §4.2).
// The SDK is injected so the logic is testable without native code; `loadNodeSdk()` gives the real one.
import type { GameConfig } from '../core/config';
import { fromDecodedMetrics, type DecodedMetricsLike, type EndEvent, type TapeEvent } from '../core/tape';
import { buildSdkOptions, type BuntalSdkOptions } from './sdk-options';

/** The part of `SmartSpectraSDK` this module uses. */
export interface FileSdk {
  on(event: 'metrics', cb: (buf: Uint8Array, ts: number) => void): this;
  on(event: 'validationStatus', cb: (code: number, ts: number, hint: string) => void): this;
  on(event: 'processingStatus', cb: (status: number) => void): this;
  on(event: 'error', cb: (code: number, message: string, retryable: boolean) => void): this;
  useFile(path: string, options: { interframeDelayMs: number; maxDurationMs?: number }): this;
  start(): void;
  stopAsync(): Promise<void>;
  destroy(): Promise<void>;
}

export interface SdkModule {
  create(options: BuntalSdkOptions): FileSdk;
  decode(buf: Uint8Array): DecodedMetricsLike;
  metricType: Readonly<Record<string, number>>;
  /** ProcessingStatus.kRunning, kIdle and kError. */
  running: number;
  idle: number;
  error: number;
}

/** Loads the real SDK lazily, so importing this module never loads native code. */
export function loadNodeSdk(): SdkModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sdk = require('@smartspectra/node-sdk');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const messages = require('@smartspectra/node-sdk/messages');
  return {
    create: (options) => new sdk.SmartSpectraSDK(options) as FileSdk,
    decode: (buf) => messages.decodeMetrics(buf) as DecodedMetricsLike,
    metricType: sdk.MetricType,
    running: sdk.ProcessingStatus.kRunning,
    idle: sdk.ProcessingStatus.kIdle,
    error: sdk.ProcessingStatus.kError,
  };
}

export interface FileSessionOptions {
  videoPath: string;
  apiKey: string;
  /** Frame rate of the clip; playback runs at 1x via interframeDelayMs = 1000 / fps. */
  fps: number;
  maxDurationMs?: number;
  cfg: GameConfig;
  sdk: SdkModule;
  onEvent: (event: TapeEvent) => void;
  /** Milliseconds since the session started; defaults to a wall clock. */
  elapsed?: () => number;
  /** Safety stop: the session ends with reason 'stopped' after this long even if the SDK never goes idle. */
  timeoutMs?: number;
}

/** Runs one file session to the end. Resolves with the end reason; never throws for SDK runtime errors. */
export function runFileSession(o: FileSessionOptions): Promise<EndEvent['reason']> {
  const t0 = Date.now();
  const elapsed = o.elapsed ?? (() => Date.now() - t0);
  const sdk = o.sdk.create(buildSdkOptions(o.cfg, o.apiKey, o.sdk.metricType));
  let running = false; // end-of-file = idle AFTER running, never an idle seen before playback
  let done: (reason: EndEvent['reason']) => void = () => {};
  const finished = new Promise<EndEvent['reason']>((resolve) => {
    done = resolve;
  });
  let ended = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const finish = async (reason: EndEvent['reason']) => {
    if (ended) return;
    ended = true;
    if (timer) clearTimeout(timer);
    if (reason === 'stopped') await sdk.stopAsync().catch(() => undefined);
    o.onEvent({ k: 'end', at: elapsed(), reason });
    await sdk.destroy().catch(() => undefined);
    done(reason);
  };

  // Exactly one listener per event: a second 'metrics' listener would replace the first.
  sdk.on('metrics', (buf, ts) => {
    if (!ended) o.onEvent(fromDecodedMetrics(o.sdk.decode(buf), ts, elapsed()));
  });
  sdk.on('validationStatus', (code, ts) => {
    if (!ended) o.onEvent({ k: 'validation', at: elapsed(), ts, code });
  });
  sdk.on('processingStatus', (status) => {
    if (ended) return;
    o.onEvent({ k: 'status', at: elapsed(), status });
    if (status === o.sdk.running) running = true;
    else if (status === o.sdk.error) void finish('error');
    else if (status === o.sdk.idle && running) void finish('complete');
  });
  sdk.on('error', (code, message) => {
    if (ended) return;
    o.onEvent({ k: 'error', at: elapsed(), code, message });
    void finish('error');
  });

  sdk.useFile(o.videoPath, { interframeDelayMs: 1000 / o.fps, ...(o.maxDurationMs ? { maxDurationMs: o.maxDurationMs } : {}) });
  if (o.timeoutMs) timer = setTimeout(() => void finish('stopped'), o.timeoutMs);
  try {
    sdk.start();
  } catch (err) {
    const e = err as { code?: number; message?: string };
    o.onEvent({ k: 'error', at: elapsed(), code: typeof e.code === 'number' ? e.code : -1, message: String(e.message ?? err) });
    void finish('error');
  }
  return finished;
}
