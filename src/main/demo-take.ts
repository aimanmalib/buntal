// Demo recorder files (PRD 4.5): one take = buntal-demo-<YYYYMMDD-HHMM>.webm plus the session tape as
// buntal-demo-<YYYYMMDD-HHMM>.jsonl next to it. The names are fixed (the owner's upload check looks for buntal-demo-*);
// a second take in the same minute gets -2, -3 and so on. File access goes through RecFs so the rules are unit-tested.
import type { GameConfig } from '../core/config';
import { stamp } from './log-export';

export interface RecFs {
  mkdir(dir: string): void;
  exists(path: string): boolean;
  /** Opens a new file for writing and returns a handle. */
  open(path: string): number;
  append(fd: number, data: Uint8Array): void;
  close(fd: number): void;
}

type RecCfg = Pick<GameConfig['recorder'], 'fileTemplate' | 'tapeTemplate' | 'maxBytes' | 'maxChunkBytes' | 'maxTapeLineBytes'>;

const STAMP = '{YYYYMMDD-HHMM}';

/** Throws unless both templates start with `prefix` and carry the time stamp, so a config edit cannot rename takes
 * away from the name the owner's upload check looks for. */
export function checkDemoNames(cfg: Pick<RecCfg, 'fileTemplate' | 'tapeTemplate'>, prefix: string): void {
  for (const t of [cfg.fileTemplate, cfg.tapeTemplate]) {
    if (!t.startsWith(prefix) || !t.includes(STAMP)) throw new Error(`recorder template must start with ${prefix} and hold ${STAMP}`);
  }
}

/** Both file names for a take started at `when`, with a -n suffix when the video name is already taken. */
export function takeNames(cfg: RecCfg, when: Date, taken: (name: string) => boolean): { video: string; tape: string } {
  const base = stamp(when);
  for (let n = 1; ; n++) {
    const s = n === 1 ? base : `${base}-${n}`;
    const video = cfg.fileTemplate.replace(STAMP, s);
    if (!taken(video)) return { video, tape: cfg.tapeTemplate.replace(STAMP, s) };
  }
}

/** Accepts the shapes a renderer buffer arrives in over IPC (Uint8Array/Buffer or ArrayBuffer). */
export function asBytes(x: unknown): Uint8Array | null {
  if (x instanceof Uint8Array) return x;
  if (x instanceof ArrayBuffer) return new Uint8Array(x);
  return null;
}

export type StopResult = { ok: true; name: string; bytes: number; full: boolean } | { ok: false };

/** One take at a time. Every write outside start..stop, or of the wrong shape, is refused. */
export class DemoTake {
  private video: number | null = null;
  private tapeFd: number | null = null;
  private name = '';
  private bytes = 0;
  private full = false;

  constructor(
    private readonly cfg: RecCfg,
    private readonly fs: RecFs,
    private readonly dir: string,
    private readonly join: (a: string, b: string) => string,
  ) {}

  get active(): boolean {
    return this.video !== null;
  }

  start(when: Date): { ok: true; name: string } | { ok: false } {
    this.stop();
    try {
      this.fs.mkdir(this.dir);
      const names = takeNames(this.cfg, when, (n) => this.fs.exists(this.join(this.dir, n)));
      this.video = this.fs.open(this.join(this.dir, names.video));
      this.tapeFd = this.fs.open(this.join(this.dir, names.tape));
      this.name = names.video;
      this.bytes = 0;
      this.full = false;
      return { ok: true, name: names.video };
    } catch {
      this.closeAll();
      return { ok: false };
    }
  }

  /** Appends one video chunk. False once the take is over, the chunk is not bytes, or maxBytes is reached. */
  chunk(data: unknown): boolean {
    const b = asBytes(data);
    if (this.video === null || !b || b.length > this.cfg.maxChunkBytes || this.full) return false;
    if (this.bytes + b.length > this.cfg.maxBytes) {
      this.full = true;
      return false;
    }
    this.fs.append(this.video, b);
    this.bytes += b.length;
    return true;
  }

  /** Appends tape lines (each one JSON line without newlines). */
  tape(lines: unknown): boolean {
    if (this.tapeFd === null || !Array.isArray(lines)) return false;
    const ok = lines.every((l) => typeof l === 'string' && l.length <= this.cfg.maxTapeLineBytes && !l.includes('\n'));
    if (!ok || lines.length === 0) return ok;
    this.fs.append(this.tapeFd, new TextEncoder().encode(lines.join('\n') + '\n'));
    return true;
  }

  stop(): StopResult {
    if (this.video === null) return { ok: false };
    const r: StopResult = { ok: true, name: this.name, bytes: this.bytes, full: this.full };
    this.closeAll();
    return r;
  }

  private closeAll(): void {
    for (const fd of [this.video, this.tapeFd]) {
      if (fd === null) continue;
      try {
        this.fs.close(fd);
      } catch {
        /* already closed */
      }
    }
    this.video = null;
    this.tapeFd = null;
  }
}
