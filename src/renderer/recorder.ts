// Demo recorder, renderer side (PRD 4.5). Captures the app's own window (main answers getDisplayMedia with this
// window only), encodes VP9 WebM with MediaRecorder and sends each chunk to main, in order, with the session tape.
import type { GameConfig } from '../core/config';
import { encodeLine, type TapeLine } from '../core/tape';
import type { BuntalBridge } from './source';

type RecCfg = GameConfig['recorder'];
export type RecStop = { ok: boolean; name?: string; full?: boolean };

/** The first MIME type in the config list this Chromium can encode, or null. */
export function pickMime(list: readonly string[], supported: (m: string) => boolean): string | null {
  return list.find((m) => supported(m)) ?? null;
}

export class DemoRecorder {
  private rec: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private lines: string[] = [];
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly cfg: RecCfg,
    private readonly bridge: BuntalBridge,
  ) {}

  get active(): boolean {
    return this.rec !== null;
  }

  /** Starts a take; false when the recorder, the window capture or the encoder is not available. */
  async start(header: TapeLine): Promise<boolean> {
    const api = this.bridge.recorder;
    if (this.rec || !api || !navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined') return false;
    const mime = pickMime(this.cfg.mimeTypes, (m) => MediaRecorder.isTypeSupported(m));
    if (!mime) return false;
    let stream: MediaStream;
    try {
      const c = this.cfg;
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { width: { ideal: c.width, max: c.width }, height: { ideal: c.height, max: c.height }, frameRate: { ideal: c.fps, max: c.fps } },
        audio: false,
      });
    } catch {
      return false;
    }
    const opened = await api.start().catch(() => ({ ok: false }));
    if (!opened.ok) {
      for (const t of stream.getTracks()) t.stop();
      return false;
    }
    this.stream = stream;
    this.lines = [encodeLine(header)];
    this.chain = Promise.resolve();
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: this.cfg.videoBitsPerSecond });
    rec.ondataavailable = (ev) => {
      const blob = ev.data;
      const lines = this.lines.splice(0);
      // One chain keeps chunks in order even when arrayBuffer() resolves out of order.
      this.chain = this.chain.then(async () => {
        if (blob.size) await api.chunk(await blob.arrayBuffer());
        if (lines.length) await api.tape(lines);
      });
    };
    rec.start(this.cfg.timesliceMs);
    this.rec = rec;
    return true;
  }

  /** Every session event while recording also goes to the take's tape. */
  tape(line: TapeLine): void {
    if (this.rec) this.lines.push(encodeLine(line));
  }

  /** Finishes the take: the last chunk and tape lines are written before main closes the files. */
  async stop(): Promise<RecStop | null> {
    const rec = this.rec;
    const api = this.bridge.recorder;
    if (!rec || !api) return null;
    this.rec = null;
    if (rec.state !== 'inactive') {
      await new Promise<void>((done) => {
        rec.addEventListener('stop', () => done(), { once: true });
        rec.stop();
      });
    }
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
    const rest = this.lines.splice(0);
    await this.chain.catch(() => undefined);
    if (rest.length) await api.tape(rest).catch(() => false);
    return api.stop().catch(() => ({ ok: false }));
  }
}
