// Live input (renderer): opens the camera with getUserMedia, hands the stream to the renderer-side SDK
// (useMediaStream), and turns SDK callbacks into tape events. Official Electron pattern: the renderer owns the camera,
// the main process owns the SDK through bindSmartSpectraIpc (PRD 4.2). The SDK is injected so this is unit-tested.
import type { GameConfig } from '../core/config';
import type { DecodedMetricsLike, EndEvent, TapeEvent } from '../core/tape';
import { buildSdkOptions, type BuntalSdkOptions } from './sdk-options';
import { errorEvent, wireSdkEvents, type SdkEmitter } from './sdk-events';

/** The part of the renderer `SmartSpectraSDK` this module uses. The SDK insight request call is deliberately absent (KP3). */
export interface LiveSdk extends SdkEmitter {
  useMediaStream(stream: MediaStream): this;
  start(): Promise<void>;
  stop(): Promise<void>;
  destroy(): void | Promise<void>;
}

export interface LiveDeps {
  create(options: BuntalSdkOptions): LiveSdk;
  decode(buf: Uint8Array): DecodedMetricsLike;
  metricType: Readonly<Record<string, number>>;
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
}

export interface LiveSessionOptions {
  cfg: GameConfig;
  apiKey: string;
  deps: LiveDeps;
  onEvent: (event: TapeEvent) => void;
  elapsed?: () => number;
  /** Camera picked in Settings (deviceId); empty or missing = the default camera. */
  cameraId?: string;
}

export interface LiveSession {
  /** Opens the camera and starts the SDK. Resolves false (after an error + end event) when either fails. */
  start(): Promise<boolean>;
  /** Stops the SDK, releases the camera and emits one end event. Safe to call twice. */
  stop(reason?: EndEvent['reason']): Promise<void>;
  /** The open camera stream, for the preview; null before start or after stop. */
  stream(): MediaStream | null;
}

/** Camera constraints from config, plus the camera picked in Settings when there is one. Audio is never requested. */
export function cameraConstraints(cfg: GameConfig, cameraId = ''): MediaStreamConstraints {
  const c = cfg.live.camera;
  const size = { width: { ideal: c.width }, height: { ideal: c.height }, frameRate: { ideal: c.fps } };
  return {
    audio: false,
    video: cameraId ? { ...size, deviceId: { exact: cameraId } } : { ...size, facingMode: c.facingMode },
  };
}

export function createLiveSession(o: LiveSessionOptions): LiveSession {
  const t0 = Date.now();
  const elapsed = o.elapsed ?? (() => Date.now() - t0);
  let sdk: LiveSdk | null = null;
  let media: MediaStream | null = null;
  let ended = false;

  async function stop(reason: EndEvent['reason'] = 'stopped'): Promise<void> {
    if (ended) return;
    ended = true;
    const s = sdk;
    sdk = null;
    if (s) {
      await s.stop().catch(() => undefined);
      await Promise.resolve(s.destroy()).catch(() => undefined);
    }
    // A host-supplied stream belongs to the host: the SDK never stops its tracks, so we do.
    media?.getTracks().forEach((track) => track.stop());
    media = null;
    o.onEvent({ k: 'end', at: elapsed(), reason });
  }

  async function fail(err: unknown): Promise<false> {
    if (!ended) o.onEvent(errorEvent(err, elapsed()));
    await stop('error');
    return false;
  }

  return {
    stream: () => media,
    stop,
    async start() {
      if (sdk || ended) return !ended;
      let options: BuntalSdkOptions;
      try {
        options = buildSdkOptions(o.cfg, o.apiKey, o.deps.metricType);
        // A camera saved in Settings may be unplugged since: fall back to the default camera once.
        media = await o.deps.getUserMedia(cameraConstraints(o.cfg, o.cameraId)).catch((err: unknown) => {
          if (!o.cameraId) throw err;
          return o.deps.getUserMedia(cameraConstraints(o.cfg));
        });
      } catch (err) {
        return fail(err);
      }
      if (ended) {
        media.getTracks().forEach((track) => track.stop());
        return false;
      }
      // Privacy is pinned again at the constructor boundary, so no options object can turn it on (KP4).
      const s = o.deps.create({ ...options, enableTelemetry: false, enableAccumulatedOutput: false });
      sdk = s;
      wireSdkEvents(s, { decode: o.deps.decode, elapsed, emit: o.onEvent, ended: () => ended, onError: () => void stop('error') });
      try {
        s.useMediaStream(media);
        await s.start();
        return !ended;
      } catch (err) {
        return fail(err);
      }
    },
  };
}
