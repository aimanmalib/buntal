// Tape = one JSON object per line. It holds what the SDK (or the simulator) emitted, in order, so a session can be
// replayed without the SDK and without spending credits. Pure code: no file system, no SDK import.

export const TAPE_VERSION = 1;

/** One point of a breathing trace. `t` is the SDK timestamp in microseconds, `v` the trace value. */
export interface Sample {
  t: number;
  v: number;
}
/** One breathing-rate reading. `c` = confidence, `stable` = SDK verdict (confidence >= 45). */
export interface RateSample extends Sample {
  c: number;
  stable: boolean;
}
/** One talking detection. */
export interface TalkSample {
  t: number;
  d: boolean;
}

export type TapeSource = 'sdk-file' | 'sdk-live' | 'sim';

export interface TapeHeader {
  k: 'header';
  v: typeof TAPE_VERSION;
  source: TapeSource;
  /** Short free text, for example the clip name. Never a personal path. */
  note?: string;
}
export interface MetricsEvent {
  k: 'metrics';
  /** Milliseconds since the tape started (wall clock of the recorder). */
  at: number;
  /** SDK timestamp of the packet in microseconds. */
  ts: number;
  upper: Sample[];
  lower: Sample[];
  rate: RateSample[];
  talking: TalkSample[];
}
export interface ValidationEvent {
  k: 'validation';
  at: number;
  ts: number;
  code: number;
}
export interface StatusEvent {
  k: 'status';
  at: number;
  status: number;
}
export interface ErrorEvent {
  k: 'error';
  at: number;
  code: number;
  message: string;
}
export interface EndEvent {
  k: 'end';
  at: number;
  reason: 'complete' | 'stopped' | 'error';
}
export type TapeEvent = MetricsEvent | ValidationEvent | StatusEvent | ErrorEvent | EndEvent;
export type TapeLine = TapeHeader | TapeEvent;

/** Protobuf int64 fields arrive as number or as a Long-like object. */
type LongLike = number | { toNumber(): number } | null | undefined;
function num(x: LongLike): number {
  if (x === null || x === undefined) return 0;
  return typeof x === 'number' ? x : x.toNumber();
}

interface DecodedMeasurement {
  value?: number | null;
  timestamp?: LongLike;
  stable?: boolean | null;
  confidence?: number | null;
}
interface DecodedDetection {
  detected?: boolean | null;
  timestamp?: LongLike;
}
/** The subset of the decoded SDK Metrics message that Buntal reads. Everything else is ignored on purpose. */
export interface DecodedMetricsLike {
  breathing?: {
    upperTrace?: DecodedMeasurement[] | null;
    lowerTrace?: DecodedMeasurement[] | null;
    rate?: DecodedMeasurement[] | null;
  } | null;
  face?: { talking?: DecodedDetection[] | null } | null;
}

const toSample = (m: DecodedMeasurement): Sample => ({ t: num(m.timestamp), v: m.value ?? 0 });

/** Keeps only breathing traces, breathing rate and talking from a decoded SDK packet. */
export function fromDecodedMetrics(decoded: DecodedMetricsLike, ts: number, at: number): MetricsEvent {
  const b = decoded.breathing ?? {};
  return {
    k: 'metrics',
    at,
    ts,
    upper: (b.upperTrace ?? []).map(toSample),
    lower: (b.lowerTrace ?? []).map(toSample),
    rate: (b.rate ?? []).map((m) => ({ ...toSample(m), c: m.confidence ?? 0, stable: m.stable === true })),
    talking: (decoded.face?.talking ?? []).map((d) => ({ t: num(d.timestamp), d: d.detected === true })),
  };
}

export function encodeLine(line: TapeLine): string {
  return JSON.stringify(line);
}

export class TapeFormatError extends Error {}

const EVENT_KINDS = new Set(['metrics', 'validation', 'status', 'error', 'end']);

/** Parses a whole tape. The first line must be a version-1 header; blank lines are skipped. */
export function parseTape(text: string): { header: TapeHeader; events: TapeEvent[] } {
  const lines = text.split('\n').filter((l) => l.trim() !== '');
  if (lines.length === 0) throw new TapeFormatError('empty tape');
  const parsed = lines.map((l, i) => {
    try {
      return JSON.parse(l) as TapeLine;
    } catch {
      throw new TapeFormatError(`line ${i + 1}: not JSON`);
    }
  });
  const header = parsed[0];
  if (header.k !== 'header') throw new TapeFormatError('line 1: header missing');
  if (header.v !== TAPE_VERSION) throw new TapeFormatError(`unsupported tape version ${String(header.v)}`);
  const events = parsed.slice(1).map((e, i) => {
    if (!EVENT_KINDS.has(e.k)) throw new TapeFormatError(`line ${i + 2}: unknown kind ${String(e.k)}`);
    return e as TapeEvent;
  });
  return { header, events };
}

/** Writes header then events through `write` (one line per call), stamping `at` from `now`. */
export function createTapeRecorder(write: (line: string) => void, header: Omit<TapeHeader, 'k' | 'v'>, now: () => number = Date.now) {
  const start = now();
  write(encodeLine({ k: 'header', v: TAPE_VERSION, ...header }));
  return {
    /** Milliseconds since the recorder started. */
    elapsed: () => now() - start,
    record(event: TapeEvent): void {
      write(encodeLine(event));
    },
  };
}

export interface TapeSummary {
  packets: number;
  upper: number;
  lower: number;
  rate: number;
  stableRate: number;
  talking: number;
  validation: Record<number, number>;
  errors: number;
  /** Span of trace timestamps in seconds (0 when no trace samples). */
  traceSeconds: number;
  ended: EndEvent['reason'] | null;
}

/** Counts what a tape holds. Used for proofs in MEASUREMENTS.md and for tests. */
export function summarizeTape(events: TapeEvent[]): TapeSummary {
  const s: TapeSummary = { packets: 0, upper: 0, lower: 0, rate: 0, stableRate: 0, talking: 0, validation: {}, errors: 0, traceSeconds: 0, ended: null };
  let tMin = Infinity;
  let tMax = -Infinity;
  for (const e of events) {
    if (e.k === 'metrics') {
      s.packets++;
      s.upper += e.upper.length;
      s.lower += e.lower.length;
      s.rate += e.rate.length;
      s.stableRate += e.rate.filter((r) => r.stable).length;
      s.talking += e.talking.length;
      for (const p of [...e.upper, ...e.lower]) {
        tMin = Math.min(tMin, p.t);
        tMax = Math.max(tMax, p.t);
      }
    } else if (e.k === 'validation') s.validation[e.code] = (s.validation[e.code] ?? 0) + 1;
    else if (e.k === 'error') s.errors++;
    else if (e.k === 'end') s.ended = e.reason;
  }
  if (tMax > tMin) s.traceSeconds = (tMax - tMin) / 1e6;
  return s;
}
