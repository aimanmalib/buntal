import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { findBanned, loadRules, scan } from '../scripts/kata-larangan.mjs';

const rules = loadRules();

describe('banned-claims gate', () => {
  it.each([
    'Breathing like this reduces stress.',
    'A gentle stress relief game.',
    'It can help with anxiety.',
    'Not a diagnosis tool.',
    'Use it as therapy.',
    'Buntal detects emotions.',
    'Track your mood.',
    'Get your health score.',
    'Permainan ini membantu terapi pernafasan.',
  ])('rejects %j', (text) => {
    expect(findBanned(text, rules).length).toBeGreaterThan(0);
  });

  it.each([
    'Buntal is a game. It does not diagnose, treat or give health advice.',
    'Buntal ialah permainan. Ia tidak mendiagnosis, merawat atau memberi nasihat kesihatan.',
    'Your breathing rate is shown only when the reading is stable.',
    'The key is stored securely and the trace is accurate.',
  ])('allows %j', (text) => {
    expect(findBanned(text, rules)).toEqual([]);
  });

  it('rejects a banned word placed next to the allowed disclaimer', () => {
    const text = 'Buntal is a game. It does not diagnose, treat or give health advice. It helps you heal.';
    expect(findBanned(text, rules).map((h) => h.match.toLowerCase())).toEqual(['heal']);
  });

  it('scans every public text file: app text, README, post, consent, video script, measurements', () => {
    for (const t of ['lang', 'README.md', 'docs/hantar', 'docs/CONSENT.md', 'docs/VIDEO-SCRIPT.md', 'docs/MEASUREMENTS.md', 'video/skrip.json', 'video/filem.json']) {
      expect(rules.scan).toContain(t);
    }
  });

  it('finds nothing in the shipped public text', () => {
    const root = resolve(__dirname, '..');
    expect(scan(rules.scan.map((t: string) => resolve(root, t)), rules)).toEqual([]);
  });
});
