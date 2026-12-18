import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import type { TapeEvent } from '../src/core/tape';
import { createInputController, simKeyFor, type BuntalBridge } from '../src/renderer/source';

describe('sim keys', () => {
  it('maps the configured keys, case-insensitive', () => {
    expect(simKeyFor(config, 'B')).toBe('belly');
    expect(simKeyFor(config, 'c')).toBe('chest');
    expect(simKeyFor(config, 't')).toBe('talk');
    expect(simKeyFor(config, 'x')).toBeNull();
  });
});

describe('sim fault (P3e test hook)', () => {
  it('ends a running sim session the way the SDK does on a lost network: error, then end with reason error', async () => {
    const events: TapeEvent[] = [];
    const c = createInputController('sim', config, {} as BuntalBridge, (e) => events.push(e), () => ({}) as never);
    expect((await c.start()).ok).toBe(true);
    c.fault(5);
    expect(events.slice(-2).map((e) => e.k)).toEqual(['error', 'end']);
    expect(events.at(-2)).toMatchObject({ k: 'error', code: 5, message: config.sim.fault.message });
    expect(events.at(-1)).toMatchObject({ k: 'end', reason: 'error' });
    // Nothing follows the end: no second end on stop, and a second fault does nothing.
    const n = events.length;
    c.fault(5);
    await c.stop();
    expect(events.length).toBe(n);
  });

  it('does nothing before a session starts', () => {
    const events: TapeEvent[] = [];
    const c = createInputController('sim', config, {} as BuntalBridge, (e) => events.push(e), () => ({}) as never);
    c.fault(5);
    expect(events).toEqual([]);
  });
});
