import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The deck is a built PDF. These tests keep it built from the text in the repo, and keep its numbers equal to the
// measurements file, so a new SDK run or a new clip cannot leave an old number on a slide.
const root = resolve(__dirname, '..');
const read = (p: string): string => readFileSync(resolve(root, p), 'utf8');
const sha = (p: string): string => createHash('sha256').update(readFileSync(resolve(root, p))).digest('hex');

interface Slide { tajuk: string; angka?: { nilai: string; label: string }[]; kaki?: string[] }
const deck = JSON.parse(read('deck/kandungan.json')) as { slaid: Slide[] };
const built = JSON.parse(read('deck/JANA.json')) as { pdf: string; sha256_pdf: string; slaid: number; kandungan: { sha256: string } };
const measured = read('docs/MEASUREMENTS.md');
const figure = (label: RegExp): string => {
  const hits = deck.slaid.flatMap((s) => s.angka ?? []).filter((a) => label.test(a.label));
  expect(hits, `one figure for ${String(label)}`).toHaveLength(1);
  return hits[0]!.nilai;
};
const from = (re: RegExp): string => {
  const m = re.exec(measured);
  expect(m, `${String(re)} in MEASUREMENTS.md`).not.toBeNull();
  return m![1]!;
};

describe('judges deck', () => {
  it('is the PDF built from the text in the repo', () => {
    expect(sha('deck/kandungan.json')).toBe(built.kandungan.sha256);
    expect(sha(built.pdf)).toBe(built.sha256_pdf);
    expect(deck.slaid).toHaveLength(built.slaid);
  });

  it('shows the run count and delays of the measurements file', () => {
    expect(figure(/real SDK runs/)).toBe(from(/Total so far: (\d+) runs/));
    expect(figure(/median delay/)).toBe(from(/raw belly rise to fish height rise \| (\d+ ms)/));
    expect(figure(/p90/)).toBe(from(/raw belly rise to fish height rise \| \d+ ms \| (\d+ ms)/));
  });

  it('shows the samples of my own clip as run 5 gave them', () => {
    expect(figure(/chest samples/)).toBe(from(/Full \(run 5\) \| \d+ \| (\d+)/));
    expect(figure(/belly samples/)).toBe(from(/Full \(run 5\) \| \d+ \| \d+ \| (\d+)/));
    expect(figure(/frames in the clip/)).toBe(from(/Full \(run 5\) \| (\d+)/));
    expect(figure(/recorded 15 December/)).toBe(from(/my own clip from 15 December, ([\d.]+ s)/));
  });

  it('links the film the post embeds, and calls neither level the main one', () => {
    const film = /\{% embed (https:\/\/youtu\.be\/\S+) %\}/.exec(read('docs/hantar/POST.md'))?.[1];
    expect(film).toBeDefined();
    expect(deck.slaid[0]!.kaki?.join(' ')).toContain(film);
    expect(JSON.stringify(deck)).not.toMatch(/main mode/i);
  });
});
