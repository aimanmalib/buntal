// The variant-B film's settings: video/b/papan.json holds the defaults, and one JSON file per clip (kept outside this
// repo, next to the clip) changes only what that clip needs: which seconds, the chin-to-waist crop, shots, label, take
// settings and the H1 numbers. Pure helpers for tests/video-b.test.ts, plus the command video/b.sh runs first:
//   node video/b/papan.mjs <work-folder> [clip.json]     writes <work>/papan.json and <work>/take.json
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** Defaults with the clip's values on top. Lists are replaced whole. A key the defaults do not have is a typing error,
 * except inside a default that is null or an empty object (free-form: h1, klip.potong, take.env). */
export function mergePapan(base, over, path = '') {
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (k === '_nota') continue;
    const at = path ? `${path}.${k}` : k;
    if (!(k in base)) throw new Error(`clip file: unknown key ${at}`);
    out[k] = isObject(base[k]) && Object.keys(base[k]).length && isObject(v) ? mergePapan(base[k], v, at) : v;
  }
  return out;
}

/** ffmpeg filter that cuts the chin-to-waist box out of the clip as it is shown (after rotation) and fills the panel. */
export function cropFilter(potong, saiz, clip) {
  if (!potong) throw new Error('klip.potong is not set: look at frames of this clip and give the chin-to-waist box in its own pixels');
  const { x, y, w, h } = potong;
  if (![x, y, w, h].every(Number.isInteger) || w <= 0 || h <= 0 || x < 0 || y < 0 || x + w > clip.width || y + h > clip.height) {
    throw new Error(`klip.potong ${JSON.stringify(potong)} does not fit inside the ${clip.width}x${clip.height} clip`);
  }
  const [W, H] = saiz;
  return `crop=${w}:${h}:${x}:${y},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=30`;
}

/** Width and height as a player shows them. `stream` is ffprobe's: phones store upright clips sideways plus a rotation. */
export function shownSize(stream) {
  const rot = Math.abs(Number(stream.side_data_list?.find((d) => 'rotation' in d)?.rotation ?? 0));
  return rot % 180 === 90 ? { width: stream.height, height: stream.width } : { width: stream.width, height: stream.height };
}

/** H1 as the film says it: right and total test breaths of each kind, from `scripts/g1-analyse.mjs`. */
export function checkH1(h1) {
  if (h1 === null) return null;
  for (const kind of ['chest', 'belly']) {
    const [right, total] = Array.isArray(h1[kind]) ? h1[kind] : [];
    if (!Number.isInteger(right) || !Number.isInteger(total) || right < 0 || total < 1 || right > total) throw new Error(`h1.${kind} must be [right, total]`);
  }
  return h1;
}

/** The take file with this clip's changes: other environment values, or a whole other list of steps. */
export const mergeTake = (take, { env, steps }) => ({ ...take, env: { ...take.env, ...env }, steps: steps ?? take.steps });

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [work, clipFile] = process.argv.slice(2);
  if (!work) {
    console.error('usage: node video/b/papan.mjs <work-folder> [clip.json]');
    process.exit(2);
  }
  const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
  if (clipFile && realpathSync(clipFile).startsWith(resolve(here, '..', '..') + sep)) throw new Error('keep the clip file outside the repo: it describes a personal recording');
  const papan = mergePapan(read(join(here, 'papan.json')), clipFile ? read(clipFile) : {});
  checkH1(papan.h1);
  mkdirSync(work, { recursive: true, mode: 0o700 });
  writeFileSync(join(work, 'papan.json'), JSON.stringify(papan, null, 1) + '\n');
  writeFileSync(join(work, 'take.json'), JSON.stringify(mergeTake(read(join(here, 'take.json')), papan.take), null, 1) + '\n');
}
