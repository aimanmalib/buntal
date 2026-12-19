// Writes the film's captions as SubRip (for the video page) from the generated video/index.html: one cue per caption
// the video kit placed, same start and length as the burned-in caption.
//   node video/srt.mjs [out.srt]   (default video/out/demo.srt)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? join(here, 'out', 'demo.srt');
const html = readFileSync(join(here, 'index.html'), 'utf8');
const cues = [...html.matchAll(/class="clip cap" data-start="([\d.]+)" data-duration="([\d.]+)"[^>]*><span>([^<]*)<\/span>/g)];
if (!cues.length) throw new Error('No captions in video/index.html: run the video kit first');
const stamp = (s) => {
  const ms = Math.round(s * 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
const unescape = (t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"');
const srt = cues.map(([, st, du, text], i) => `${i + 1}\n${stamp(+st)} --> ${stamp(+st + +du)}\n${unescape(text)}\n`).join('\n');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, srt);
console.log(`${out}: ${cues.length} cues`);
