// Export log (PRD 4.1 S7): turns the renderer's session log into buntal-log-<YYYYMMDD-HHMM>.zip. Pure: the caller
// writes the bytes. The payload comes from the renderer, so its shape is checked and the API key is scrubbed from
// every byte before it goes in the zip. Only text files: no video, no images, no key.
import type { LogPayload } from '../core/session-log';
import { buildZip, type ZipFile } from './zip';

export interface ExportMeta {
  app: string;
  sdk: string;
  electron: string;
  os: { platform: string; release: string; arch: string };
}

export const KEY_MASK = '[removed]';

/** YYYYMMDD-HHMM in local time: the stamp every file Buntal writes carries. */
export function stamp(when: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${when.getFullYear()}${p(when.getMonth() + 1)}${p(when.getDate())}-${p(when.getHours())}${p(when.getMinutes())}`;
}

/** buntal-log-YYYYMMDD-HHMM.zip, local time. */
export function logFileName(prefix: string, when: Date): string {
  return `${prefix}${stamp(when)}.zip`;
}

export function isLogPayload(x: unknown): x is LogPayload {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  const s = o.summary as Record<string, unknown> | undefined;
  return (
    !!s && s.schema === 1 && Array.isArray(s.sessions) && Array.isArray(o.tapes) &&
    o.tapes.length === s.sessions.length && o.tapes.every((t) => typeof t === 'string')
  );
}

function scrub(text: string, secrets: (string | null | undefined)[]): string {
  let out = text;
  for (const s of secrets) if (s && s.length >= 8) out = out.split(s).join(KEY_MASK);
  return out;
}

export function buildLogZip(payload: LogPayload, meta: ExportMeta, secrets: (string | null | undefined)[], when: Date): Uint8Array {
  const enc = new TextEncoder();
  const summary = { ...payload.summary, exportedAt: when.toISOString(), ...meta };
  const files: ZipFile[] = [
    { name: 'summary.json', data: enc.encode(scrub(JSON.stringify(summary, null, 2) + '\n', secrets)) },
    ...payload.tapes.map((t, i) => ({ name: `tape-${i + 1}.jsonl`, data: enc.encode(scrub(t, secrets)) })),
  ];
  return buildZip(files, when);
}
