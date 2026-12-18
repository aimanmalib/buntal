// Turns SDK callbacks into tape events. Shared by file mode (main process SDK) and live mode (renderer SDK), so both
// produce exactly the same event stream as the simulator and recorded tapes. Pure: no SDK import, no DOM.
import { fromDecodedMetrics, type DecodedMetricsLike, type TapeEvent } from '../core/tape';

/** The listener surface both SDK flavours share. */
export interface SdkEmitter {
  on(event: 'metrics', cb: (buf: Uint8Array, ts: number) => void): this;
  on(event: 'validationStatus', cb: (code: number, ts: number, hint: string) => void): this;
  on(event: 'processingStatus', cb: (status: number) => void): this;
  on(event: 'error', cb: (code: number, message: string, retryable: boolean) => void): this;
}

export interface WireOptions {
  decode: (buf: Uint8Array) => DecodedMetricsLike;
  elapsed: () => number;
  emit: (event: TapeEvent) => void;
  /** True once the session ended: later callbacks are dropped. */
  ended: () => boolean;
  onStatus?: (status: number) => void;
  onError?: () => void;
}

/** Registers exactly one listener per event: a second 'metrics' listener would replace the first (PRD 4.2). */
export function wireSdkEvents(sdk: SdkEmitter, o: WireOptions): void {
  sdk.on('metrics', (buf, ts) => {
    if (!o.ended()) o.emit(fromDecodedMetrics(o.decode(buf), ts, o.elapsed()));
  });
  sdk.on('validationStatus', (code, ts) => {
    if (!o.ended()) o.emit({ k: 'validation', at: o.elapsed(), ts, code });
  });
  sdk.on('processingStatus', (status) => {
    if (o.ended()) return;
    o.emit({ k: 'status', at: o.elapsed(), status });
    o.onStatus?.(status);
  });
  sdk.on('error', (code, message) => {
    if (o.ended()) return;
    o.emit({ k: 'error', at: o.elapsed(), code, message });
    o.onError?.();
  });
}

/** Normalises a thrown value into an error event. */
export function errorEvent(err: unknown, at: number): TapeEvent {
  const e = err as { code?: number; message?: string };
  return { k: 'error', at, code: typeof e?.code === 'number' ? e.code : -1, message: String(e?.message ?? err) };
}
