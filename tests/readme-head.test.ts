import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The top of the README is what judges read first: a quick-start section, a deck link and anchors that resolve.
const root = resolve(__dirname, '..');
const readme = readFileSync(resolve(root, 'README.md'), 'utf8');
const lines = readme.split('\n');

/** GitHub heading anchor: lower case, punctuation dropped, spaces to hyphens. */
function slug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/ /g, '-');
}

describe('README head for judges', () => {
  it('has a judging quick start section in the first 60 lines', () => {
    const top = lines.slice(0, 60).join('\n');
    expect(top).toMatch(/^#+\s*Judging quick start\s*$/im);
  });

  it('links the deck PDF in the first 25 lines, with the slide count the deck was built with', () => {
    const top = lines.slice(0, 25).join('\n');
    const m = top.match(/<a href="([^"]+\.pdf)">[^<]*?(\d+) slides/);
    expect(m, 'deck link with slide count').not.toBeNull();
    expect(existsSync(resolve(root, m![1]))).toBe(true);
    const built = JSON.parse(readFileSync(resolve(root, 'deck/JANA.json'), 'utf8')) as { pdf: string; slaid: number };
    expect(m![1]).toBe(built.pdf);
    expect(Number(m![2])).toBe(built.slaid);
  });

  it('names one individual entrant, not two names side by side', () => {
    const byline = lines.slice(0, 25).find((l) => l.startsWith('Built in Malaysia by '));
    expect(byline, 'byline').toBeDefined();
    expect(byline).toContain('solo founder of');
  });

  it('every in-page anchor points at a heading', () => {
    const anchors = new Set(
      lines.filter((l) => /^#{1,6}\s/.test(l)).map((l) => slug(l.replace(/^#{1,6}\s+/, ''))),
    );
    const used = [...readme.matchAll(/(?:href="|\]\()#([^")]+)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const a of used) expect(anchors, `#${a}`).toContain(a);
  });
});
