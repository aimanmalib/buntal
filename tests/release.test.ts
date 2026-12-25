import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// One version everywhere: package, lock file, changelog, and the zip the README sends people to.
const read = (f: string): string => readFileSync(resolve(__dirname, '..', f), 'utf8');
const { version } = JSON.parse(read('package.json')) as { version: string };
const zip = `buntal-win-x64-${version}.zip`;
const shas = (text: string): string[] => text.match(/\b[0-9a-f]{64}\b/g) ?? [];

describe('release', () => {
  it('lock file and newest changelog entry carry the package version', () => {
    const lock = JSON.parse(read('package-lock.json')) as { version: string; packages: Record<string, { version: string }> };
    expect(lock.version).toBe(version);
    expect(lock.packages['']!.version).toBe(version);
    expect(/^## (\S+)/m.exec(read('CHANGELOG.md'))?.[1]).toBe(version);
  });

  it('README names the zip and the release page of this version only', () => {
    const readme = read('README.md');
    expect([...new Set(readme.match(/buntal-win-x64-[\d.]+\.zip/g) ?? [])]).toEqual([zip]);
    expect([...new Set(readme.match(/releases\/tag\/v[\d.]+/g) ?? [])]).toEqual([`releases/tag/v${version}`]);
  });

  it('README gives the checksum MEASUREMENTS records for this zip (neither has one before the zip is built)', () => {
    const rows = read('docs/MEASUREMENTS.md').split('\n').filter((l) => l.startsWith('|') && l.includes(zip));
    expect(shas(read('README.md'))).toEqual(rows.flatMap(shas));
  });
});
