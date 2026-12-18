import { describe, expect, it, vi } from 'vitest';
import { config } from '../src/core/config';
import { checkReadiness, type ReadinessSdk } from '../src/main/readiness';
import type { BuntalSdkOptions } from '../src/input/sdk-options';

const metricType = { CHEST_BREATHING: 1, ABDOMEN_BREATHING: 2, BREATHING_RATE: 3, TALKING: 4 };

function fakeSdk(result: { verdict: string; reason: string } | Error) {
  const created: BuntalSdkOptions[] = [];
  const sdk: ReadinessSdk & { camera?: unknown; destroyed: boolean } = {
    destroyed: false,
    useCamera(o) {
      sdk.camera = o;
      return sdk;
    },
    checkDeviceReadiness: () => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)),
    destroy() {
      sdk.destroyed = true;
    },
  };
  const create = vi.fn((o: BuntalSdkOptions) => {
    created.push(o);
    return sdk;
  });
  return { sdk, created, create };
}

describe('checkReadiness (PRD 4.1 S2)', () => {
  it('passes the verdict through, with telemetry off and the configured camera, and destroys the SDK', async () => {
    const f = fakeSdk({ verdict: 'limited', reason: 'Frame rate may be low.' });
    const r = await checkReadiness({ cfg: config, apiKey: () => 'k', metricType: () => metricType, create: f.create });
    expect(r).toEqual({ verdict: 'limited', reason: 'Frame rate may be low.' });
    expect(f.created[0].enableTelemetry).toBe(false);
    expect(f.created[0].enableAccumulatedOutput).toBe(false);
    expect(f.sdk.camera).toEqual({ width: config.live.camera.width, height: config.live.camera.height, fps: config.live.camera.fps });
    expect(f.sdk.destroyed).toBe(true);
  });

  it('does not build an SDK without a key', async () => {
    const f = fakeSdk({ verdict: 'ready', reason: '' });
    const r = await checkReadiness({ cfg: config, apiKey: () => null, metricType: () => metricType, create: f.create });
    expect(r).toEqual({ verdict: 'inconclusive', reason: 'no-key' });
    expect(f.create).not.toHaveBeenCalled();
  });

  it('turns a thrown check or an unknown verdict into inconclusive', async () => {
    const thrown = fakeSdk(new Error('boom'));
    expect(await checkReadiness({ cfg: config, apiKey: () => 'k', metricType: () => metricType, create: thrown.create })).toEqual({
      verdict: 'inconclusive',
      reason: 'check-failed',
    });
    expect(thrown.sdk.destroyed).toBe(true);
    const odd = fakeSdk({ verdict: 'maybe', reason: 'x' });
    expect((await checkReadiness({ cfg: config, apiKey: () => 'k', metricType: () => metricType, create: odd.create })).verdict).toBe('inconclusive');
  });
});
