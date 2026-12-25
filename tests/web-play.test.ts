import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import web from '../config/web.json';
import { buildWeb } from '../scripts/web-build.mjs';

const DIR = 'docs/play';
const list = (dir: string, prefix = ''): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? list(join(dir, d.name), `${prefix}${d.name}/`) : [prefix + d.name]));

describe('browser simulation (docs/play)', () => {
  let built: Map<string, Buffer>;
  beforeAll(async () => {
    built = await buildWeb();
  });

  it('is the build of this source: run npm run build:web after a change', () => {
    expect(list(DIR).sort()).toEqual([...built.keys()].sort());
    for (const [name, data] of built) expect(readFileSync(join(DIR, name)).equals(data), name).toBe(true);
    expect(existsSync('docs/.nojekyll')).toBe(true);
  });

  it('has no camera, screen recording, SDK or key code in it', () => {
    for (const [name, data] of built) {
      expect(data.toString('latin1'), name).not.toMatch(/getUserMedia|getDisplayMedia|MediaRecorder|requestInsight|SmartSpectraSDK|smartspectraBridge/);
    }
  });

  it('loads its own files only, by relative address', () => {
    const html = built.get('index.html')!.toString();
    const loaded = [...html.matchAll(/<(?:script|link rel="(?:stylesheet|icon)")[^>]*(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    expect(loaded.map((u) => u.replace(/\?.*/, '')).sort()).toEqual(['favicon.svg', 'play.min.css', 'play.min.js']);
    for (const m of built.get('play.min.css')!.toString().matchAll(/url\(([^)]+)\)/g)) expect(built.has(m[1].replace(/"/g, ''))).toBe(true);
    expect(built.get('favicon.svg')!.toString()).not.toMatch(/var\(|undefined/);
  });

  it('has a social card with absolute addresses and a picture that is in docs', () => {
    const html = built.get('index.html')!.toString();
    expect(html).toContain(`<meta property="og:image" content="${web.siteUrl}${web.cover.path}">`);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(web.siteUrl).toMatch(/^https:\/\/.+\/$/);
    const png = readFileSync(join('docs', web.cover.path));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([web.cover.width, web.cover.height]);
  });
});
