// Replays tape events at their recorded pace (`at`, milliseconds). Used by tape mode so a session plays without the
// SDK and without spending credits (PRD 4.4). Timers are injected for tests.
import type { TapeEvent } from '../core/tape';

export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** Emits each event at its `at`; ends with the tape's own end event or a synthetic 'complete'. Returns stop(). */
export function replayTape(events: TapeEvent[], emit: (e: TapeEvent) => void, timers: Scheduler): () => void {
  const handles: unknown[] = [];
  let stopped = false;
  let lastAt = 0;
  const hasEnd = events.some((e) => e.k === 'end');
  const fire = (e: TapeEvent) => {
    if (stopped) return;
    if (e.k === 'end') stopped = true; // nothing plays after the end, and stop() adds no second end
    emit(e);
  };
  for (const e of events) {
    lastAt = Math.max(lastAt, e.at);
    handles.push(timers.setTimeout(() => fire(e), Math.max(0, e.at)));
  }
  if (!hasEnd) handles.push(timers.setTimeout(() => fire({ k: 'end', at: lastAt, reason: 'complete' }), lastAt));
  return () => {
    if (stopped) return;
    stopped = true;
    handles.forEach((h) => timers.clearTimeout(h));
    emit({ k: 'end', at: lastAt, reason: 'stopped' });
  };
}
