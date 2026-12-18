import { describe, expect, it, vi } from 'vitest';
import { config } from '../src/core/config';
import type { TapeEvent } from '../src/core/tape';
import { runFileSession, type FileSdk, type SdkModule } from '../src/input/file';

const STATUS = { running: 3, idle: 1, error: 5 };
type Handlers = Record<string, ((...args: never[]) => void)[]>;

function fakeSdk(behaviour: (h: Handlers) => void, opts: { startThrows?: boolean } = {}) {
  const handlers: Handlers = {};
  const calls = { useFile: [] as unknown[], stopAsync: 0, destroy: 0, created: [] as unknown[] };
  const sdk: FileSdk = {
    on(event: string, cb: (...args: never[]) => void) {
      (handlers[event] ??= []).push(cb);
      return sdk;
    },
    useFile(path, o) {
      calls.useFile.push({ path, o });
      return sdk;
    },
    start() {
      if (opts.startThrows) throw Object.assign(new Error('bad key'), { code: 2 });
      queueMicrotask(() => behaviour(handlers));
    },
    async stopAsync() {
      calls.stopAsync++;
    },
    async destroy() {
      calls.destroy++;
    },
  } as FileSdk;
  const mod: SdkModule = {
    create: (o) => {
      calls.created.push(o);
      return sdk;
    },
    decode: (buf) => JSON.parse(Buffer.from(buf).toString()),
    metricType: { CHEST_BREATHING: 0, ABDOMEN_BREATHING: 1, BREATHING_RATE: 2, TALKING: 13 },
    ...STATUS,
  };
  return { mod, handlers, calls };
}

const emit = (h: Handlers, ev: string, ...args: unknown[]) => h[ev]?.forEach((cb) => (cb as (...a: unknown[]) => void)(...args));
const packet = (v: number) => Buffer.from(JSON.stringify({ breathing: { upperTrace: [{ value: v, timestamp: 1 }], lowerTrace: [{ value: v, timestamp: 1 }] } }));

async function run(behaviour: (h: Handlers) => void, extra: Partial<Parameters<typeof runFileSession>[0]> = {}, o = {}) {
  const f = fakeSdk(behaviour, o);
  const events: TapeEvent[] = [];
  const reason = await runFileSession({ videoPath: 'clip.mp4', apiKey: 'k', fps: 30, cfg: config, sdk: f.mod, onEvent: (e) => events.push(e), elapsed: () => 0, ...extra });
  return { reason, events, ...f };
}

describe('runFileSession', () => {
  it('plays at 1x, records metrics and validation, and ends complete on idle after running', async () => {
    const r = await run((h) => {
      emit(h, 'processingStatus', STATUS.running);
      emit(h, 'validationStatus', 0, 10, '');
      emit(h, 'metrics', packet(2), 20);
      emit(h, 'processingStatus', STATUS.idle);
    });
    expect(r.reason).toBe('complete');
    expect(r.calls.useFile).toEqual([{ path: 'clip.mp4', o: { interframeDelayMs: 1000 / 30 } }]);
    expect(r.calls.created[0]).toMatchObject({ enableTelemetry: false, enableAccumulatedOutput: false });
    expect(r.events.map((e) => e.k)).toEqual(['status', 'validation', 'metrics', 'status', 'end']);
    expect(r.events[2]).toMatchObject({ k: 'metrics', ts: 20, upper: [{ t: 1, v: 2 }] });
    expect(r.calls.destroy).toBe(1);
  });

  it('registers exactly one listener per SDK event', async () => {
    const r = await run((h) => {
      emit(h, 'processingStatus', STATUS.running);
      emit(h, 'processingStatus', STATUS.idle);
    });
    for (const ev of ['metrics', 'validationStatus', 'processingStatus', 'error']) expect(r.handlers[ev]).toHaveLength(1);
  });

  it('does not treat an idle status before playback as end-of-file', async () => {
    const r = await run((h) => {
      emit(h, 'processingStatus', STATUS.idle);
      emit(h, 'metrics', packet(1), 5);
      emit(h, 'processingStatus', STATUS.running);
      emit(h, 'processingStatus', STATUS.idle);
    });
    expect(r.events.filter((e) => e.k === 'metrics')).toHaveLength(1);
    expect(r.reason).toBe('complete');
  });

  it('ends with error on an SDK error event and ignores later callbacks', async () => {
    const r = await run((h) => {
      emit(h, 'processingStatus', STATUS.running);
      emit(h, 'error', 4, 'credit exhausted', false);
      emit(h, 'metrics', packet(1), 5);
    });
    expect(r.reason).toBe('error');
    expect(r.events.map((e) => e.k)).toEqual(['status', 'error', 'end']);
  });

  it('ends with error when start() throws', async () => {
    const r = await run(() => {}, {}, { startThrows: true });
    expect(r.reason).toBe('error');
    expect(r.events[0]).toMatchObject({ k: 'error', code: 2, message: 'bad key' });
  });

  it('stops the SDK after the safety timeout', async () => {
    vi.useFakeTimers();
    const p = run(() => {}, { timeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(1000);
    const r = await p;
    vi.useRealTimers();
    expect(r.reason).toBe('stopped');
    expect(r.calls.stopAsync).toBe(1);
  });
});
