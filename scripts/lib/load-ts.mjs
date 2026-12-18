// Lets plain Node scripts use the app's TypeScript modules: bundles one entry into dist/scripts/ (git-ignored) and loads it.
// Native packages stay external and resolve from the repo's node_modules.
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export async function loadTs(entry) {
  const outfile = join(repoRoot, 'dist', 'scripts', entry.replace(/[\\/]/g, '_').replace(/\.ts$/, '.cjs'));
  await build({
    entryPoints: [join(repoRoot, entry)],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    logLevel: 'warning',
    external: ['electron', '@smartspectra/node-sdk', '@smartspectra/node-sdk/*', 'koffi'],
  });
  return createRequire(import.meta.url)(outfile);
}
