// Fills video/assets/ for the film from things the repo already has: the take and its last still (video/record.mjs
// output folder, default video/work/take) and the app's own header mark from src/renderer/art.ts, with its colour
// variables resolved from src/renderer/styles.css so the SVG stands alone. The nyata-* files come from video/nyata.mjs.
//   node video/assets.mjs [take-folder]
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { markSvg } from './mark.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const take = resolve(process.argv[2] ?? join(here, 'work', 'take'));
const out = join(here, 'assets');
mkdirSync(out, { recursive: true });
for (const f of ['take.mp4', 'settings-delete.png']) copyFileSync(join(take, f), join(out, f));

const { gambar } = JSON.parse(readFileSync(join(here, 'b', 'terminal.json'), 'utf8'));
copyFileSync(join(root, gambar.fail), join(out, 'sim.jpg'));
writeFileSync(join(out, 'mark.svg'), markSvg(root));
console.log('video/assets: take.mp4, settings-delete.png, sim.jpg, mark.svg');
