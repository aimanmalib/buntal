// Builds the browser simulation: the app's own renderer with the simulator only. Camera, SDK and recorder modules are
// swapped for src/web/no-live.ts at build time. Returns the files in memory, so a test can compare them with docs/play.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const SWAPPED = /(^|\/)(live|live-sdk|recorder)$/;
const FONTS = ['figtree-latin.woff2', 'figtree-latin-ext.woff2', 'OFL-Figtree.txt'];

const simulationOnly = {
  name: 'simulation-only',
  setup(b) {
    b.onResolve({ filter: SWAPPED }, () => ({ path: join(ROOT, 'src/web/no-live.ts') }));
    // Comments in the settings file are for people reading the repository, not for the page.
    b.onLoad({ filter: /[\\/]config[\\/][^\\/]+\.json$/ }, ({ path }) => ({
      contents: JSON.stringify(JSON.parse(readFileSync(path, 'utf8')), (k, v) => (k === '$comment' ? undefined : v)),
      loader: 'json',
    }));
  },
};

function fill(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    if (!(name in vars)) throw new Error(`head.html: no value for ${name}`);
    return String(vars[name]).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  });
}

function swap(html, from, to) {
  if (!from.test(html)) throw new Error(`index.html changed: ${from} not found`);
  return html.replace(from, () => to);
}

/** @returns {Promise<Map<string, Buffer>>} file name inside docs/play -> contents */
export async function buildWeb() {
  const common = { absWorkingDir: ROOT, bundle: true, minify: true, write: false, logLevel: 'warning', charset: 'utf8', legalComments: 'none' };
  // No template literals in the output: long strings would bring raw line breaks into the one-line file.
  const [js, css] = await Promise.all([
    build({ ...common, target: ['es2022', 'safari16'], entryPoints: ['src/web/main.ts'], platform: 'browser', format: 'iife', plugins: [simulationOnly],
      supported: { 'template-literal': false } }),
    build({ ...common, target: ['chrome111', 'safari16'], entryPoints: ['src/web/play.css'], external: ['fonts/*'] }),
  ]);
  const script = Buffer.from(js.outputFiles[0].contents);
  const style = Buffer.from(css.outputFiles[0].contents);
  const hash = (b) => createHash('sha256').update(b).digest('hex').slice(0, 10);
  const web = JSON.parse(read('config/web.json'));
  const head = fill(read('src/web/head.html'), {
    ...web, coverPath: web.cover.path, coverWidth: web.cover.width, coverHeight: web.cover.height, cssHash: hash(style),
  });
  let html = read('src/renderer/index.html');
  html = swap(html, /  <title>[\s\S]*(?=<\/head>)/, head);
  html = swap(html, /content="width=device-width, initial-scale=1"/, 'content="width=device-width, initial-scale=1, viewport-fit=cover"');
  html = swap(html, /<html lang="en">/, '<html lang="en" class="web">');
  html = swap(html, /src="renderer\.js"/, `src="play.min.js?v=${hash(script)}"`);
  const mark = /MARK = `(<svg[\s\S]*?<\/svg>)`/.exec(read('src/renderer/art.ts'));
  if (!mark) throw new Error('art.ts: MARK not found');
  const colors = Object.fromEntries([...read('src/renderer/styles.css').matchAll(/^\s*--([\w-]+):\s*(#[0-9a-f]{6});/gm)].map((m) => [m[1], m[2]]));
  const icon = mark[1]
    .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    .replace(/var\(--([\w-]+)\)/g, (_, name) => colors[name]);
  const files = new Map([
    ['index.html', Buffer.from(html)],
    ['play.min.js', script],
    ['play.min.css', style],
    ['favicon.svg', Buffer.from(`${icon}\n`)],
  ]);
  for (const f of FONTS) files.set(`fonts/${f}`, readFileSync(join(ROOT, 'assets/fonts', f)));
  return files;
}

export async function writeWeb(dir = join(ROOT, 'docs/play')) {
  const files = await buildWeb();
  rmSync(dir, { recursive: true, force: true });
  for (const [name, data] of files) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), data);
  }
  return files;
}
