// Bundles main, preload and renderer into dist/. The SDK and Electron stay external (native code, loaded at runtime).
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

const common = { bundle: true, sourcemap: true, logLevel: 'warning', target: 'es2022' };
const external = ['electron', '@smartspectra/node-sdk', '@smartspectra/node-sdk/*', 'koffi'];

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/renderer', { recursive: true });

await Promise.all([
  build({ ...common, entryPoints: ['src/main/main.ts'], outfile: 'dist/main/main.js', platform: 'node', format: 'cjs', external }),
  build({ ...common, entryPoints: ['src/preload/preload.ts'], outfile: 'dist/preload/preload.js', platform: 'node', format: 'cjs', external }),
  build({ ...common, entryPoints: ['src/renderer/main.ts'], outfile: 'dist/renderer/renderer.js', platform: 'browser', format: 'iife' }),
]);
for (const f of ['index.html', 'styles.css', 'panels.css', 'rec.css']) cpSync(`src/renderer/${f}`, `dist/renderer/${f}`);
// Bundled OFL font (no CDN): the app works offline except for the SDK key check.
cpSync('assets/fonts', 'dist/renderer/fonts', { recursive: true });
console.log('build: dist/ ready');
