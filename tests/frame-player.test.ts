// The level clock runs on engine frames, so the player must notice when none arrive, also when none ever did.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Frame } from '../src/core/breath';
import { FramePlayer } from '../src/renderer/frame-player';

const o = { hz: 30, lagFrames: 6, maxLagFrames: 30, stalledS: 1.5 };
let now = 0;
let loop: ((t: number) => void) | null = null;

beforeEach(() => {
  now = 10_000;
  loop = null;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
    loop = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    loop = null;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function run(ms: number): void {
  for (const end = now + ms; now < end; ) {
    now += 50;
    loop!(now);
  }
}

const player = () => new FramePlayer(o, () => {}, () => {});

it('reports a stall when a level starts and no frame ever arrives', () => {
  const p = player();
  p.start();
  run(1400);
  expect(p.stalled).toBe(false);
  run(200);
  expect(p.stalled).toBe(true);
});

it('gives a restarted level its full wait, whatever happened before it', () => {
  const p = player();
  p.start();
  p.push([{} as Frame]);
  run(3000);
  expect(p.stalled).toBe(true);
  p.stop();
  now += 60_000;
  p.start();
  run(100);
  expect(p.stalled).toBe(false);
});
