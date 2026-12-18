import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import { encodeLine, type TapeEvent } from '../src/core/tape';
import { replayTape, type Scheduler } from '../src/input/tape-replay';
import { mainSourceFor, startMainSource, type MainSourceDeps } from '../src/main/sources';
import type { SdkModule } from '../src/input/file';

function fakeTimers() {
  const queue: Array<{ fn: () => void; ms: number; id: number; live: boolean }> = [];
  let id = 0;
  const timers: Scheduler = {
    setTimeout: (fn, ms) => {
      queue.push({ fn, ms, id: ++id, live: true });
      return id;
    },
    clearTimeout: (h) => queue.forEach((q) => q.id === h && (q.live = false)),
  };
  const runUntil = (ms: number) =>
    [...queue].sort((a, b) => a.ms - b.ms).forEach((q) => {
      if (q.live && q.ms <= ms) {
        q.live = false;
        q.fn();
      }
    });
  return { timers, runUntil };
}

const tapeEvents: TapeEvent[] = [
  { k: 'validation', at: 0, ts: 0, code: 0 },
  { k: 'metrics', at: 200, ts: 1, upper: [], lower: [], rate: [], talking: [] },
  { k: 'metrics', at: 400, ts: 2, upper: [], lower: [], rate: [], talking: [] },
];

describe('tape replay', () => {
  it('plays events at their recorded time and ends complete', () => {
    const t = fakeTimers();
    const out: TapeEvent[] = [];
    replayTape(tapeEvents, (e) => out.push(e), t.timers);
    t.runUntil(250);
    expect(out.map((e) => e.at)).toEqual([0, 200]);
    t.runUntil(1000);
    expect(out.at(-1)).toEqual({ k: 'end', at: 400, reason: 'complete' });
  });

  it('stop cancels the rest and ends once', () => {
    const t = fakeTimers();
    const out: TapeEvent[] = [];
    const stop = replayTape(tapeEvents, (e) => out.push(e), t.timers);
    t.runUntil(0);
    stop();
    stop();
    t.runUntil(1000);
    expect(out.map((e) => e.k)).toEqual(['validation', 'end']);
    expect(out[1]).toMatchObject({ reason: 'stopped' });
  });

  it('adds no second end after the tape ended', () => {
    const t = fakeTimers();
    const out: TapeEvent[] = [];
    const stop = replayTape([...tapeEvents, { k: 'end', at: 500, reason: 'complete' }], (e) => out.push(e), t.timers);
    t.runUntil(1000);
    stop();
    expect(out.filter((e) => e.k === 'end')).toHaveLength(1);
  });
});

function deps(over: Partial<MainSourceDeps> = {}): MainSourceDeps {
  return {
    cfg: config,
    env: {},
    readText: () => [encodeLine({ k: 'header', v: 1, source: 'sim' }), ...tapeEvents.map(encodeLine)].join('\n'),
    apiKey: () => 'k',
    loadSdk: () => {
      throw new Error('SDK must not load');
    },
    timers: fakeTimers().timers,
    send: () => undefined,
    ...over,
  };
}

describe('main-process input selector', () => {
  it('refuses live and sim: the renderer owns them', () => {
    expect(startMainSource('live', deps())).toEqual({ ok: false, reason: 'not-main-mode' });
    expect(startMainSource('sim', deps())).toEqual({ ok: false, reason: 'not-main-mode' });
  });

  it('tape mode replays the tape named by the env variable without loading the SDK', () => {
    const t = fakeTimers();
    const sent: TapeEvent[] = [];
    const r = startMainSource('tape', deps({ env: { [config.input.tapeEnvVar]: 'x.jsonl' }, timers: t.timers, send: (e) => sent.push(e) }));
    expect(r.ok).toBe(true);
    t.runUntil(1000);
    expect(sent.filter((e) => e.k === 'metrics')).toHaveLength(2);
  });

  it('reports a missing path, a bad tape and a missing key', () => {
    expect(startMainSource('tape', deps())).toEqual({ ok: false, reason: 'no-path' });
    expect(startMainSource('tape', deps({ env: { [config.input.tapeEnvVar]: 'x' }, readText: () => 'nope' }))).toEqual({ ok: false, reason: 'bad-tape' });
    expect(startMainSource('file', deps())).toEqual({ ok: false, reason: 'no-path' });
    expect(startMainSource('file', deps({ env: { [config.input.fileEnvVar]: 'v.mp4' }, apiKey: () => null }))).toEqual({ ok: false, reason: 'no-key' });
  });

  it('file mode runs the SDK at the configured fps and stops on request', async () => {
    let usedFile: { path: string; delay: number } | undefined;
    let stopped = false;
    const sdk = {
      on() { return this; },
      useFile(path: string, o: { interframeDelayMs: number }) { usedFile = { path, delay: o.interframeDelayMs }; return this; },
      start() {},
      async stopAsync() { stopped = true; },
      async destroy() {},
    };
    const module: SdkModule = { create: () => sdk, decode: () => ({}), metricType: { CHEST_BREATHING: 1, ABDOMEN_BREATHING: 2, BREATHING_RATE: 3, TALKING: 4 }, running: 1, idle: 0, error: 2 };
    const sent: TapeEvent[] = [];
    const r = startMainSource('file', deps({ env: { [config.input.fileEnvVar]: 'v.mp4' }, loadSdk: () => module, send: (e) => sent.push(e) }));
    expect(usedFile).toEqual({ path: 'v.mp4', delay: 1000 / config.input.fileFpsDefault });
    if (r.ok) r.stop();
    await new Promise((res) => setTimeout(res, 0));
    expect(stopped).toBe(true);
    expect(sent.at(-1)).toMatchObject({ k: 'end', reason: 'stopped' });
  });
});

describe('Play from a video file (S7)', () => {
  const env = { [config.input.fileEnvVar]: '/env/clip.mp4', OTHER: 'x' };
  it('runs the picked video when the renderer asks for file mode', () => {
    const r = mainSourceFor('file', 'live', '/picked/me.mov', env, config.input.fileEnvVar);
    expect(r.mode).toBe('file');
    expect(r.env[config.input.fileEnvVar]).toBe('/picked/me.mov');
    expect(r.env.OTHER).toBe('x');
    expect(env[config.input.fileEnvVar]).toBe('/env/clip.mp4');
  });
  it('keeps the env selector otherwise', () => {
    expect(mainSourceFor('file', 'tape', null, env, config.input.fileEnvVar)).toEqual({ mode: 'tape', env });
    expect(mainSourceFor('live', 'file', '/picked/me.mov', env, config.input.fileEnvVar)).toEqual({ mode: 'file', env });
    expect(mainSourceFor(undefined, 'tape', '/picked/me.mov', env, config.input.fileEnvVar).mode).toBe('tape');
  });
});
