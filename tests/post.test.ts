import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const post = readFileSync('docs/hantar/POST.md', 'utf8');
const head = post.split('---')[1] ?? '';

describe('challenge post', () => {
  it('keeps the six template headings in order', () => {
    const headings = [...post.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(headings).toEqual([
      'What I Built', 'Demo', 'Code', 'How It Responds to Human Signals', 'Prize Categories', 'Consent and Data Handling',
    ]);
  });

  it('carries the challenge tags and stays unpublished in the repo', () => {
    expect(head).toMatch(/^tags: devchallenge, presagechallenge(,|$)/m);
    expect(head).toMatch(/^published: false$/m);
  });

  it('quotes SDK options that are in the source', () => {
    const src = readFileSync('src/input/sdk-options.ts', 'utf8');
    const block = /```ts\n([\s\S]*?)```/.exec(post)?.[1] ?? '';
    const lines = block.split('\n').map((l) => l.replace(/\/\/.*/, '').trim()).filter(Boolean);
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(src).toContain(l);
  });

  it('has a cover picture at the DEV cover size', () => {
    const png = readFileSync('docs/media/cover.png');
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1000, 420]);
  });
});
