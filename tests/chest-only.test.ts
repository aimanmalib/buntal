import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BreathEngine, type Breath, type Frame } from '../src/core/breath';
import type { Calibration } from '../src/core/calib';
import { config } from '../src/core/config';
import { lostWave, pauseReason } from '../src/core/game/common';
import { BellyLevel } from '../src/core/game/l1';
import { FireflyLevel } from '../src/core/game/l2';
import { ReadyGate, type ReadyStatus } from '../src/core/ready';
import { parseTape, type MetricsEvent, type TapeEvent } from '../src/core/tape';
import { isTideCard, TideTracker } from '../src/core/tide';
import { createSimSource, keysFrom, type SimHidden } from '../src/input/sim';

const hz = config.engine.resampleHz;
const events = (name: string) => parseTape(readFileSync(new URL(`../fixtures/sim-${name}.jsonl`, import.meta.url), 'utf8')).events;
const metrics = (name: string) => events(name).filter((e): e is MetricsEvent => e.k === 'metrics');
const passed = { pass: true, theta: 0.5, k: 0.1 } as Calibration;

function feed(engine: BreathEngine, list: MetricsEvent[]): { frames: Frame[]; breaths: Breath[] } {
  const outs = list.map((e) => engine.push(e));
  return { frames: outs.flatMap((o) => o.frames), breaths: outs.flatMap((o) => o.breaths) };
}

describe('breath engine on the chest wave alone', () => {
  it('leaves two-wave output as it was before chest-only existed', () => {
    // Digest taken from the engine before this mode was added, numbers rounded to 6 decimals.
    const engine = new BreathEngine();
    engine.calibration = passed;
    const sha = createHash('sha256');
    for (const e of metrics('session')) sha.update(JSON.stringify(engine.push(e), (_k, v) => (typeof v === 'number' ? Number(v.toFixed(6)) : v)));
    expect(sha.digest('hex')).toBe('30979da5fbf9f4aea327d49d8c15ea16caf345aba35272af32b71cebb20cc571');
  });

  it('needs the mode: the same tape gives no frame at all while the engine waits for a belly', () => {
    expect(feed(new BreathEngine(), metrics('chest-only')).frames).toHaveLength(0);
  });

  it('finds every breath from the chest and claims nothing about the belly', () => {
    const engine = new BreathEngine();
    engine.calibration = passed; // even with an earlier calibration there is no lead without a belly
    engine.setChestOnly(true);
    const { frames, breaths } = feed(engine, metrics('chest-only'));
    // The same count the two-wave engine finds in the same chest schedule (the first breath falls in the warm-up).
    expect(breaths).toHaveLength(feed(new BreathEngine(), metrics('chest')).breaths.length);
    expect(breaths.length).toBeGreaterThanOrEqual(4);
    // Peaks 10 s apart, as scheduled (a trough can sit anywhere in the flat rest before the next breath).
    breaths.slice(1).forEach((b, i) => expect(Math.abs((b.peakUs - breaths[i].peakUs) / 1e6 - 10)).toBeLessThan(1));
    expect(frames.every((f) => f.low === 0 && f.lead === null && f.lift === 0 && !f.hiccup)).toBe(true);
  });

  it('carries Buntal down the river about as well as two waves do', () => {
    const ride = (name: string, chestOnly: boolean) => {
      const engine = new BreathEngine();
      engine.setChestOnly(chestOnly);
      const level = new FireflyLevel(config.level2, hz);
      for (const f of feed(engine, metrics(name)).frames) level.step(f);
      return level.state;
    };
    const one = ride('chest-only', true);
    const two = ride('session', false);
    expect(one.exhales).toBeGreaterThanOrEqual(5);
    const perBreath = (s: typeof one) => s.distance / s.exhales;
    expect(perBreath(one)).toBeGreaterThan(perBreath(two) * 0.5);
    expect(perBreath(one)).toBeLessThan(perBreath(two) * 2);
  });

  it('switches mid-round without replaying the backlog, and back again', () => {
    const src = createSimSource(config.sim, { seed: 3, stableMinConfidence: 45 });
    const engine = new BreathEngine();
    const step = (s: number, keys: string, hidden: SimHidden = {}) =>
      feed(engine, src.step(s * 1000, keysFrom(keys), hidden).filter((e): e is MetricsEvent => e.k === 'metrics'));
    for (let i = 0; i < 3; i++) (step(3, 'C'), step(3, ''));
    expect(step(5, '', { belly: true }).frames.length).toBeLessThan(hz); // the engine waits for the belly
    engine.setChestOnly(true);
    const on = step(3, 'C', { belly: true }).frames;
    expect(on.length).toBeGreaterThan(hz * 2.5);
    expect(on.length).toBeLessThanOrEqual(hz * 3 + 6); // three seconds, not eight
    expect(on[0].gap).toBe(false);
    expect(on[0].warm).toBe(true);
    expect(step(3, '', { belly: true }).frames.some((f) => f.exhaling)).toBe(true);
    engine.setChestOnly(false);
    const back = step(3, 'B').frames;
    expect(Math.max(...back.map((f) => Math.abs(f.low)))).toBeGreaterThan(0.5);
  });
});

describe('Ready offers Firefly Bend on the chest wave', () => {
  /** Runs the sim with waves hidden per plan [seconds, hidden, validation code] through the gate. */
  function gate(plan: Array<[number, SimHidden, number?]>): ReadyStatus[] {
    const g = new ReadyGate(config.ready);
    const src = createSimSource(config.sim, { seed: 4, stableMinConfidence: 45 });
    return plan.map(([s, hidden, code]) => {
      if (code !== undefined) g.push({ k: 'validation', at: src.elapsedMs(), ts: 0, code });
      for (const e of src.step(s * 1000, keysFrom(''), hidden) as TapeEvent[]) if (e.k !== 'validation') g.push(e);
      return g.status();
    });
  }
  const offerS = config.ready.chestOnlyOfferSeconds;
  const noBelly = { belly: true };

  it('after chestOnlyOfferSeconds without a belly, and withdraws it when the belly is back', () => {
    const [early, late, back] = gate([[offerS - 2, noBelly, 0], [4, noBelly], [1, {}]]);
    expect(early).toMatchObject({ waistMissing: true, chestOnlyOffer: false, passed: false });
    expect(late).toMatchObject({ chestOnlyOffer: true, wavesLost: false, passed: false });
    expect(back.chestOnlyOffer).toBe(false);
  });

  it('not while the picture is invalid', () => {
    expect(gate([[offerS + 4, noBelly, 7]])[0]).toMatchObject({ waistMissing: true, chestOnlyOffer: false });
  });

  it('calls the waves lost only when the chest is gone too, and clears that when it returns', () => {
    const [ok, lost, back] = gate([[5, {}, 0], [6, { belly: true, chest: true }], [1, {}]]);
    expect(ok.wavesLost).toBe(false);
    expect(lost).toMatchObject({ wavesLost: true, waistMissing: false, chestOnlyOffer: false });
    expect(back.wavesLost).toBe(false);
  });
});

describe('a missing wave during play', () => {
  const frame = { t: 0, up: 0, low: 0, s: 0, phase: 'exhale', lead: null, sharePartial: null, lift: 0, hiccup: false, exhaling: true, current: 0.5, paused: false, gap: false, warm: true } as Frame;

  it('stops Belly for the belly, and either level for both waves', () => {
    expect(lostWave({ waistMissing: true, wavesLost: false }, true)).toBe('belly');
    expect(lostWave({ waistMissing: true, wavesLost: false }, false)).toBeNull();
    expect(lostWave({ waistMissing: false, wavesLost: true }, false)).toBe('waves');
    expect(pauseReason(false, false, 7, 'waves')).toBe('signal');
    expect(pauseReason(true, false, null, 'waves')).toBe('user');
  });

  it('is a named pause: the round clock and the river stand still until the wave is back', () => {
    const l1 = new BellyLevel(config.level1, hz);
    const l2 = new FireflyLevel(config.level2, hz);
    for (let i = 0; i < hz; i++) (l1.step(frame), l2.step(frame));
    const before = [l1.state.playS, l2.state.playS, l2.state.distance];
    for (let i = 0; i < hz * 5; i++) (l1.step(frame, null, 'belly'), l2.step(frame, null, 'waves'));
    expect([l1.state.pause, l2.state.pause]).toEqual(['belly', 'waves']);
    expect([l1.state.playS, l2.state.playS, l2.state.distance]).toEqual(before);
    l2.step(frame);
    expect(l2.state.pause).toBeNull();
    expect(l2.state.playS).toBeGreaterThan(before[1]);
  });

  it('leaves a card that says belly breaths were not counted, even when some were seen first', () => {
    const tr = new TideTracker(config);
    tr.frames([{ ...frame, up: 1, low: 2 }, { ...frame, up: 2, low: 0 }]);
    tr.breaths([{ startUs: 0, peakUs: 1, endUs: 2, durationS: 5, amp: 1, aUp: 1, aLow: 2, share: 0.6, talking: false }], 'belly');
    const card = tr.card({ level: 'l2', distancePct: 40, chestOnly: true }, new Date(0));
    expect(card).toMatchObject({ chestOnly: true, belly: null, chart: { chest: [1, 2], belly: [] } });
    expect(isTideCard(card)).toBe(true);
    expect(tr.card({ level: 'l2', distancePct: 40 }, new Date(0)).belly).toEqual({ n: 1, total: 1 });
  });
});
