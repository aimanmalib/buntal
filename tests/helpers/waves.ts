// Synthetic SDK-shaped breathing traces for engine tests: samples every ~33.3 ms (like the SDK in file mode), two per
// packet, a raised-cosine breath on each channel, an offset plus slow drift, optional noise, gaps and talking.
import type { MetricsInput } from '../../src/core/breath';
import type { Sample, TalkSample } from '../../src/core/tape';
import { mulberry32 } from '../../src/input/sim';

export interface Breathing {
  /** Seconds per breath. */
  periodS: number;
  /** Peak-to-trough amplitude of the chest (upper) and belly (lower) traces. */
  up: number;
  low: number;
}

export interface WaveSpec {
  durationS: number;
  /** One breathing pattern, or segments in order (each for `forS` seconds). */
  segments: (Breathing & { forS: number })[];
  noise?: number;
  seed?: number;
  /** No samples at all inside these [startS, endS) windows. */
  gaps?: [number, number][];
  /** Talking detected inside these windows (one talking sample per packet). */
  talk?: [number, number][];
  startUs?: number;
}

const inside = (t: number, w: [number, number][] = []) => w.some(([a, b]) => t >= a && t < b);

export function waves(spec: WaveSpec): MetricsInput[] {
  const rnd = mulberry32(spec.seed ?? 1);
  const dt = 1 / 30;
  const start = spec.startUs ?? 1_000_000;
  const packets: MetricsInput[] = [];
  let upper: Sample[] = [];
  let lower: Sample[] = [];
  let talking: TalkSample[] = [];
  let phase = 0;
  for (let i = 0; i * dt < spec.durationS; i++) {
    const t = i * dt;
    let acc = 0;
    const seg = spec.segments.find((s) => (acc += s.forS) > t) ?? spec.segments.at(-1)!;
    phase += dt / seg.periodS;
    const shape = (1 - Math.cos(2 * Math.PI * phase)) / 2;
    const drift = 3 + Math.sin(t / 7);
    const n = () => (spec.noise ?? 0) * (rnd() * 2 - 1);
    const us = Math.round(start + t * 1e6);
    if (!inside(t, spec.gaps)) {
      upper.push({ t: us, v: drift + seg.up * shape + n() });
      lower.push({ t: us, v: -drift + seg.low * shape + n() });
      if (upper.length === 2) {
        talking.push({ t: us, d: inside(t, spec.talk) });
        packets.push({ upper, lower, talking });
        upper = [];
        lower = [];
        talking = [];
      }
    }
  }
  return packets;
}
