// Save card (PRD 4.1 S6): the renderer draws the card as a PNG and sends it with the card JSON; main checks both
// and writes buntal-card-<YYYYMMDD-HHMM>.png and .json to the folder the player picked. Pure: the caller writes.
import { isTideCard } from '../core/tide';
import { stamp } from './log-export';

const PNG_PREFIX = 'data:image/png;base64,';
const PNG_MAGIC = '89504e470d0a1a0a';

export interface CardFiles {
  png: { name: string; data: Uint8Array };
  json: { name: string; data: Uint8Array };
}

/** Checks the payload (a real PNG within maxPngBytes, a card JSON within maxJsonBytes) and names the two files. */
export function cardFiles(
  payload: unknown,
  limits: { maxPngBytes: number; maxJsonBytes: number; filePrefix: string },
  when: Date,
): CardFiles | null {
  if (!payload || typeof payload !== 'object') return null;
  const { png, card } = payload as { png?: unknown; card?: unknown };
  if (typeof png !== 'string' || !png.startsWith(PNG_PREFIX) || !isTideCard(card)) return null;
  const bytes = Buffer.from(png.slice(PNG_PREFIX.length), 'base64');
  if (bytes.length === 0 || bytes.length > limits.maxPngBytes || bytes.subarray(0, 8).toString('hex') !== PNG_MAGIC) return null;
  const json = Buffer.from(JSON.stringify(card, null, 2) + '\n', 'utf8');
  if (json.length > limits.maxJsonBytes) return null;
  const base = `${limits.filePrefix}${stamp(when)}`;
  return { png: { name: `${base}.png`, data: bytes }, json: { name: `${base}.json`, data: json } };
}
