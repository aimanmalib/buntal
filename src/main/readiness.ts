// Device readiness (PRD 4.1 S2), live mode only. The renderer SDK has no checkDeviceReadiness(); the Node SDK does, and
// it needs a camera source configured with useCamera(). So the main process builds a short-lived SDK with the same
// privacy options as live play (telemetry off, fixed in code), runs the check before the renderer opens the camera,
// and destroys it. The SDK is injected so this is unit-tested without native code.
import type { GameConfig } from '../core/config';
import { buildSdkOptions, type BuntalSdkOptions } from '../input/sdk-options';

export type Verdict = 'ready' | 'limited' | 'blocked' | 'inconclusive';
export interface ReadinessResult {
  verdict: Verdict;
  /** SDK explanation in English, or a Buntal reason code ('no-key', 'check-failed'). */
  reason: string;
}

export interface ReadinessSdk {
  useCamera(options: { width: number; height: number; fps: number }): unknown;
  checkDeviceReadiness(): Promise<{ verdict: string; reason: string }>;
  destroy(): Promise<void> | void;
}

export interface ReadinessDeps {
  cfg: GameConfig;
  apiKey(): string | null;
  metricType(): Readonly<Record<string, number>>;
  create(options: BuntalSdkOptions): ReadinessSdk;
}

const VERDICTS: readonly Verdict[] = ['ready', 'limited', 'blocked', 'inconclusive'];

export async function checkReadiness(d: ReadinessDeps): Promise<ReadinessResult> {
  const key = d.apiKey();
  if (!key) return { verdict: 'inconclusive', reason: 'no-key' };
  let sdk: ReadinessSdk | null = null;
  try {
    const options = buildSdkOptions(d.cfg, key, d.metricType());
    sdk = d.create({ ...options, enableTelemetry: false, enableAccumulatedOutput: false });
    const c = d.cfg.live.camera;
    sdk.useCamera({ width: c.width, height: c.height, fps: c.fps });
    const r = await sdk.checkDeviceReadiness();
    const verdict = (VERDICTS as readonly string[]).includes(r.verdict) ? (r.verdict as Verdict) : 'inconclusive';
    return { verdict, reason: String(r.reason ?? '') };
  } catch {
    return { verdict: 'inconclusive', reason: 'check-failed' };
  } finally {
    if (sdk) await Promise.resolve(sdk.destroy()).catch(() => undefined);
  }
}

/** Real Node SDK, loaded lazily so sim and tape sessions never load native code. */
export function nodeReadinessDeps(cfg: GameConfig, apiKey: () => string | null): ReadinessDeps {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const load = () => require('@smartspectra/node-sdk');
  return {
    cfg,
    apiKey,
    metricType: () => load().MetricType,
    create: (options) => new (load().SmartSpectraSDK)(options) as ReadinessSdk,
  };
}
