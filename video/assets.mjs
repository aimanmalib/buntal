// Fills video/assets/ for the film from things the repo already has: the take and its last still (video/record.mjs
// output folder, default video/work/take) and the app's own header mark from src/renderer/art.ts, with its colour
// variables resolved from src/renderer/styles.css so the SVG stands alone.
//   node video/assets.mjs [take-folder]
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const take = resolve(process.argv[2] ?? join(here, 'work', 'take'));
const out = join(here, 'assets');
mkdirSync(out, { recursive: true });
for (const f of ['take.mp4', 'settings-delete.png']) copyFileSync(join(take, f), join(out, f));

const art = readFileSync(join(root, 'src', 'renderer', 'art.ts'), 'utf8');
const css = readFileSync(join(root, 'src', 'renderer', 'styles.css'), 'utf8');
const mark = /export const MARK = `([\s\S]*?)`;/.exec(art)?.[1];
if (!mark) throw new Error('MARK not found in art.ts');
const svg = mark
  .replace(/ class="mark"| aria-hidden="true"| focusable="false"/g, '')
  .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
  .replace(/var\((--[\w-]+)\)/g, (_, name) => {
    const v = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{3,8})`).exec(css)?.[1];
    if (!v) throw new Error(`${name} not found in styles.css`);
    return v;
  });
writeFileSync(join(out, 'mark.svg'), svg + '\n');
console.log('video/assets: take.mp4, settings-delete.png, mark.svg');
