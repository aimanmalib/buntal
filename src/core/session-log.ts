// Session log for Export log (PRD 4.1 S7, K2/H3). Pure code: it counts what the input sources emitted and keeps the
// tape lines, in memory only. Nothing is written until the player exports it; the export never holds video, images
// or the API key (the main process checks that again before it writes the zip).
import type { Calibration } from './calib';
import type { GameConfig, InputMode } from './config';
import type { TapeEvent, TapeLine } from './tape';
import { TAPE_VERSION } from './tape';

export interface SessionSummary {
  mode: InputMode;
  startedAt: string;
  startFailed: string | null;
  events: number;
  metricsPackets: number;
  upperSamples: number;
  lowerSamples: number;
  /** Packets whose lower (belly) trace was empty: the waist was out of view (PRD 4.1 S2). */
  lowerEmptyPackets: number;
  /** Trace samples per second of wall clock, the SDK's effective frame rate. Null before two packets. */
  samplesPerSecond: number | null;
  rateReadings: number;
  rateStable: number;
  validation: Record<string, number>;
  /** Share of ValidationStatus reports that were OK (H3). Null when none arrived. */
  validationOkShare: number | null;
  frameRateTooLow: number;
  errors: { code: number; message: string }[];
  end: string | null;
  /** Where play was when the input ended on its own (error, or a recording running out): the level and the cause
   * the player was shown (lang halt.cause.*). Null when the session ended by Stop, Done or a finished round. */
  interrupted: { screen: string; cause: string } | null;
  calibration: Pick<Calibration, 'pass' | 'shareChest' | 'shareBelly' | 'difference' | 'correct' | 'total' | 'failure'> | null;
  tapeTruncated: boolean;
  durationS: number;
}

interface Entry {
  summary: SessionSummary;
  firstAt: number | null;
  lastAt: number;
  lines: string[];
}

export interface LogPayload {
  summary: { schema: 1; sessions: SessionSummary[] };
  /** One JSONL tape per session, same order as summary.sessions. */
  tapes: string[];
}

/** The first tape line of a session in this mode (Export log and the demo recorder's tape). */
export function tapeHeader(mode: InputMode): TapeLine {
  const source = mode === 'live' ? 'sdk-live' : mode === 'sim' ? 'sim' : 'sdk-file';
  return { k: 'header', v: TAPE_VERSION, source, note: `buntal ${mode}` };
}

export class SessionLog {
  private entries: Entry[] = [];

  constructor(private readonly cfg: GameConfig['log']) {}

  /** A new session starts (live, file, tape or sim). Old sessions beyond maxSessions are dropped. */
  begin(mode: InputMode, now: Date): void {
    this.entries.push({ summary: emptySummary(mode, now), firstAt: null, lastAt: 0, lines: [JSON.stringify(tapeHeader(mode))] });
    while (this.entries.length > this.cfg.maxSessions) this.entries.shift();
  }

  get isEmpty(): boolean {
    return this.entries.length === 0;
  }

  startFailed(reason: string): void {
    const e = this.current();
    if (e) e.summary.startFailed = reason;
  }

  /** The input ended during a level and the level showed this cause (P3e). */
  interrupted(screen: string, cause: string): void {
    const e = this.current();
    if (e) e.summary.interrupted = { screen, cause };
  }

  calibration(c: Calibration): void {
    const e = this.current();
    if (!e) return;
    const { pass, shareChest, shareBelly, difference, correct, total, failure } = c;
    e.summary.calibration = { pass, shareChest, shareBelly, difference, correct, total, failure };
  }

  push(ev: TapeEvent): void {
    const e = this.current();
    if (!e) return;
    const s = e.summary;
    s.events++;
    if (e.lines.length < this.cfg.maxTapeLinesPerSession) e.lines.push(JSON.stringify(ev));
    else s.tapeTruncated = true;
    if (ev.k === 'metrics') {
      s.metricsPackets++;
      s.upperSamples += ev.upper.length;
      s.lowerSamples += ev.lower.length;
      if (ev.lower.length === 0) s.lowerEmptyPackets++;
      s.rateReadings += ev.rate.length;
      s.rateStable += ev.rate.filter((r) => r.stable).length;
      if (e.firstAt === null) e.firstAt = ev.at;
      const span = (ev.at - e.firstAt) / 1000;
      s.samplesPerSecond = span > 0 ? round2(s.upperSamples / span) : null;
    } else if (ev.k === 'validation') {
      s.validation[String(ev.code)] = (s.validation[String(ev.code)] ?? 0) + 1;
      if (ev.code === this.cfg.frameRateTooLowCode) s.frameRateTooLow++;
      const all = Object.values(s.validation).reduce((a, b) => a + b, 0);
      s.validationOkShare = round2((s.validation[String(this.cfg.okCode)] ?? 0) / all);
    } else if (ev.k === 'error') {
      s.errors.push({ code: ev.code, message: ev.message });
    } else if (ev.k === 'end') {
      s.end = ev.reason;
    }
    if ('at' in ev) e.lastAt = Math.max(e.lastAt, ev.at);
    s.durationS = round2(e.lastAt / 1000);
  }

  payload(): LogPayload {
    return {
      summary: { schema: 1, sessions: this.entries.map((e) => ({ ...e.summary })) },
      tapes: this.entries.map((e) => e.lines.join('\n') + '\n'),
    };
  }

  private current(): Entry | null {
    return this.entries[this.entries.length - 1] ?? null;
  }
}

function emptySummary(mode: InputMode, now: Date): SessionSummary {
  return {
    mode, startedAt: now.toISOString(), startFailed: null, events: 0, metricsPackets: 0, upperSamples: 0, lowerSamples: 0,
    lowerEmptyPackets: 0, samplesPerSecond: null, rateReadings: 0, rateStable: 0, validation: {}, validationOkShare: null,
    frameRateTooLow: 0, errors: [], end: null, interrupted: null, calibration: null, tapeTruncated: false, durationS: 0,
  };
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
