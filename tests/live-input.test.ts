import { describe, expect, it } from 'vitest';
import { MetricType, cardioMetrics, edaMetrics, micromotionMetrics } from '@smartspectra/node-sdk';
import { config } from '../src/core/config';
import type { TapeEvent } from '../src/core/tape';
import { cameraConstraints, createLiveSession, type LiveDeps, type LiveSdk } from '../src/input/live';
import type { BuntalSdkOptions } from '../src/input/sdk-options';

type Handler = (...args: never[]) => void;

function fakeTrack() {
  return { stopped: false, stop() { this.stopped = true; } };
}

function setup(opts: { cameraFails?: boolean; startFails?: boolean; cameraId?: string; chosenGone?: boolean } = {}) {
  const calls: string[] = [];
  const listeners = new Map<string, Handler[]>();
  const tracks = [fakeTrack()];
  const stream = { getTracks: () => tracks } as unknown as MediaStream;
  let created: BuntalSdkOptions | undefined;
  let constraints: MediaStreamConstraints | undefined;
  const asked: MediaStreamConstraints[] = [];
  const sdk = {
    on(event: string, cb: Handler) {
      listeners.set(event, [...(listeners.get(event) ?? []), cb]);
      return this;
    },
    useMediaStream(s: MediaStream) {
      calls.push(s === stream ? 'useMediaStream' : 'useMediaStream:other');
      return this;
    },
    async start() {
      calls.push('start');
      if (opts.startFails) throw Object.assign(new Error('graph failed'), { code: 7 });
    },
    async stop() {
      calls.push('stop');
    },
    destroy() {
      calls.push('destroy');
    },
    requestInsight() {
      throw new Error('requestInsight must never be called');
    },
  };
  const deps: LiveDeps = {
    create: (o) => {
      created = o;
      return sdk as unknown as LiveSdk;
    },
    decode: () => ({ breathing: { upperTrace: [{ value: 1, timestamp: 10 }], lowerTrace: [{ value: 2, timestamp: 10 }] } }),
    metricType: MetricType as unknown as Record<string, number>,
    getUserMedia: async (c) => {
      constraints = c;
      asked.push(c);
      calls.push('getUserMedia');
      const exact = (c.video as MediaTrackConstraints).deviceId;
      if (opts.chosenGone && exact) throw Object.assign(new Error('gone'), { name: 'OverconstrainedError' });
      if (opts.cameraFails) throw Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' });
      return stream;
    },
  };
  const events: TapeEvent[] = [];
  const session = createLiveSession({ cfg: config, apiKey: 'k', deps, onEvent: (e) => events.push(e), elapsed: () => 5, cameraId: opts.cameraId });
  const fire = (event: string, ...args: unknown[]) => listeners.get(event)?.forEach((cb) => (cb as (...a: unknown[]) => void)(...args));
  return { session, calls, listeners, tracks, events, fire, created: () => created, constraints: () => constraints, asked };
}

describe('camera chosen in Settings (S7)', () => {
  it('opens the chosen camera by deviceId, without facingMode', async () => {
    const s = setup({ cameraId: 'cam-2' });
    expect(await s.session.start()).toBe(true);
    const v = s.constraints()!.video as MediaTrackConstraints;
    expect(v.deviceId).toEqual({ exact: 'cam-2' });
    expect(v.facingMode).toBeUndefined();
    expect(cameraConstraints(config, 'cam-2').audio).toBe(false);
  });

  it('falls back to the default camera once when the chosen one is gone', async () => {
    const s = setup({ cameraId: 'cam-gone', chosenGone: true });
    expect(await s.session.start()).toBe(true);
    expect(s.asked).toHaveLength(2);
    expect(s.asked[1]).toEqual(cameraConstraints(config));
  });
});

describe('live input', () => {
  it('opens the camera, hands the stream to the SDK before start, and asks only for the allowed metrics', async () => {
    const s = setup();
    expect(await s.session.start()).toBe(true);
    expect(s.calls).toEqual(['getUserMedia', 'useMediaStream', 'start']);
    const o = s.created()!;
    expect(o.enableTelemetry).toBe(false);
    expect(o.enableAccumulatedOutput).toBe(false);
    for (const banned of [...cardioMetrics, ...edaMetrics, ...micromotionMetrics, MetricType.EXPRESSIONS]) {
      expect(o.requestedMetrics).not.toContain(banned);
    }
    expect(s.constraints()).toEqual(cameraConstraints(config));
    expect(s.constraints()!.audio).toBe(false);
  });

  it('registers exactly one listener per SDK event and turns callbacks into tape events', async () => {
    const s = setup();
    await s.session.start();
    for (const ev of ['metrics', 'validationStatus', 'processingStatus', 'error']) expect(s.listeners.get(ev)).toHaveLength(1);
    s.fire('metrics', new Uint8Array(1), 99);
    s.fire('validationStatus', 5, 100, 'dark');
    expect(s.events[0]).toMatchObject({ k: 'metrics', at: 5, ts: 99, upper: [{ t: 10, v: 1 }], lower: [{ t: 10, v: 2 }] });
    expect(s.events[1]).toEqual({ k: 'validation', at: 5, ts: 100, code: 5 });
  });

  it('stop releases the SDK and the camera and ends once', async () => {
    const s = setup();
    await s.session.start();
    await s.session.stop();
    await s.session.stop();
    expect(s.calls.slice(-2)).toEqual(['stop', 'destroy']);
    expect(s.tracks[0].stopped).toBe(true);
    expect(s.events.filter((e) => e.k === 'end')).toEqual([{ k: 'end', at: 5, reason: 'stopped' }]);
    expect(s.session.stream()).toBeNull();
    s.fire('metrics', new Uint8Array(1), 1);
    expect(s.events.some((e) => e.k === 'metrics')).toBe(false);
  });

  it('a refused camera ends the session with an error and never creates the SDK', async () => {
    const s = setup({ cameraFails: true });
    expect(await s.session.start()).toBe(false);
    expect(s.created()).toBeUndefined();
    expect(s.events.map((e) => e.k)).toEqual(['error', 'end']);
    expect(s.events[1]).toMatchObject({ reason: 'error' });
  });

  it('an SDK start failure releases the camera', async () => {
    const s = setup({ startFails: true });
    expect(await s.session.start()).toBe(false);
    expect(s.tracks[0].stopped).toBe(true);
    expect(s.events[0]).toMatchObject({ k: 'error', code: 7, message: 'graph failed' });
  });

  it('an SDK error callback ends the session', async () => {
    const s = setup();
    await s.session.start();
    s.fire('error', 3, 'lost', false);
    await new Promise((r) => setTimeout(r, 0));
    expect(s.events.map((e) => e.k)).toEqual(['error', 'end']);
    expect(s.tracks[0].stopped).toBe(true);
  });
});
