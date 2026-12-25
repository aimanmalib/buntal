// Report helpers for scripts/live-fake-camera.mjs: the camera picture filter and the counts taken from an exported live
// tape. Counts only: nothing here says how the person in the clip breathes. Pure code, unit tested.
import { parseTape, type Sample } from './tape';

/** ffmpeg filter: fits the clip inside w x h at `scale`, centred on a plain grey border. */
export function cameraFilter(w: number, h: number, scale: number, fps: number): string {
  if (!(scale > 0 && scale <= 1)) throw new Error('scale must be above 0 and at most 1');
  const even = (n: number) => Math.max(2, Math.floor((n * scale) / 2) * 2);
  return `fps=${fps},scale=${even(w)}:${even(h)}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=0x808080,setsar=1`;
}

export interface LiveReport {
  packets: number;
  /** Packets by what they carry, for example "chest+belly" or "chest". */
  shapes: Record<string, number>;
  chestSamples: number;
  bellySamples: number;
  rateReadings: number;
  talkingReadings: number;
  validation: Record<string, number>;
  errors: string[];
  end: string | null;
  /** Wall-clock seconds from the first packet to the last, and seconds of picture time those packets cover. */
  wallS: number;
  contentS: number;
  /** Median gap between chest samples in picture time (ms): 33 at a full 30 frames a second. */
  sampleGapMs: number | null;
  /** How much later the packets arrive at the end than at the best moment, against their own timestamps (s). */
  lagS: number;
}

const median = (xs: number[]): number | null => (xs.length ? [...xs].sort((p, q) => p - q)[Math.floor(xs.length / 2)] : null);
const round1 = (x: number): number => Math.round(x * 10) / 10;

export function summarizeLive(text: string): LiveReport {
  const { events } = parseTape(text);
  const r: LiveReport = {
    packets: 0, shapes: {}, chestSamples: 0, bellySamples: 0, rateReadings: 0, talkingReadings: 0, validation: {}, errors: [],
    end: null, wallS: 0, contentS: 0, sampleGapMs: null, lagS: 0,
  };
  const chest: Sample[] = [];
  const offsets: number[] = [];
  const at: number[] = [];
  const ts: number[] = [];
  for (const e of events) {
    if (e.k === 'metrics') {
      r.packets++;
      const parts = { chest: e.upper, belly: e.lower, rate: e.rate, talking: e.talking };
      const shape = Object.entries(parts).filter(([, v]) => v.length).map(([k]) => k).join('+') || 'empty';
      r.shapes[shape] = (r.shapes[shape] ?? 0) + 1;
      r.chestSamples += e.upper.length;
      r.bellySamples += e.lower.length;
      r.rateReadings += e.rate.length;
      r.talkingReadings += e.talking.length;
      chest.push(...e.upper);
      at.push(e.at);
      ts.push(e.ts);
      offsets.push(e.at - e.ts / 1000);
    } else if (e.k === 'validation') r.validation[String(e.code)] = (r.validation[String(e.code)] ?? 0) + 1;
    else if (e.k === 'error') r.errors.push(`${e.code}: ${e.message}`);
    else if (e.k === 'end') r.end = e.reason;
  }
  if (at.length) {
    r.wallS = round1((at[at.length - 1] - at[0]) / 1000);
    r.contentS = round1((ts[ts.length - 1] - ts[0]) / 1e6);
    r.lagS = round1((offsets[offsets.length - 1] - offsets.reduce((p, q) => Math.min(p, q), Infinity)) / 1000);
  }
  const gap = median(chest.slice(1).map((s, i) => (s.t - chest[i].t) / 1000).filter((g) => g > 0));
  r.sampleGapMs = gap === null ? null : round1(gap);
  return r;
}
