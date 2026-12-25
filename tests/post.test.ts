import { existsSync, readFileSync } from 'node:fs';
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

  it('has no slot left to fill', () => {
    expect(post).not.toMatch(/\[\[|\]\]|YOUTUBE_URL|COVER_IMAGE_URL/);
  });

  it('takes its measured numbers from MEASUREMENTS', () => {
    const doc = readFileSync('docs/MEASUREMENTS.md', 'utf8');
    const total = /Total so far: (\d+) runs, ([\d.]+) min/.exec(doc);
    expect(total, 'H7 total line').not.toBeNull();
    expect(post).toContain(`${total![1]} runs, ${total![2]} minutes of video`);
    const h2 = /raw belly rise to fish height rise \| (\d+) ms \| (\d+) ms \| (\d+) breaths/.exec(doc);
    expect(h2, 'H2 fish row').not.toBeNull();
    expect(post).toContain(`median ${h2![1]} ms, p90 ${h2![2]} ms, ${h2![3]} breaths`);
  });

  it('uses the media and the browser page that are in the repo', () => {
    const own = [...post.matchAll(/raw\.githubusercontent\.com\/aimanmalib\/buntal\/main\/([\w./-]+)/g)].map((m) => m[1]!);
    expect(own).toEqual(expect.arrayContaining(['docs/media/cover.png', 'docs/media/hook.gif']));
    for (const f of own) expect(existsSync(f), f).toBe(true);
    const page = /https:\/\/aimanmalib\.github\.io\/buntal\/([\w/-]+)\//.exec(post);
    if (page) expect(existsSync(`docs/${page[1]}/index.html`), page[0]).toBe(true);
  });
});
