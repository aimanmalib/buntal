import { describe, expect, it } from 'vitest';
import { calibrate, classifyShare } from '../src/core/calib';
import { config } from '../src/core/config';

const b = (share: number, aLow = 10) => ({ share, aLow });

describe('calibrate (PRD 4.3 step 5)', () => {
  it('passes when belly and chest shares differ and all six sit on the right side', () => {
    const c = calibrate([b(0.1), b(0.15), b(0.2)], [b(0.8, 8), b(0.85, 10), b(0.9, 12)]);
    expect(c.pass).toBe(true);
    expect(c.shareChest).toBeCloseTo(0.15, 9);
    expect(c.shareBelly).toBeCloseTo(0.85, 9);
    expect(c.theta).toBeCloseTo(0.5, 9);
    expect(c.correct).toBe(6);
    expect(c.k).toBeCloseTo(1 / 10, 9);
  });

  it('fails when the difference is below minShareDifference', () => {
    const c = calibrate([b(0.45), b(0.46), b(0.47)], [b(0.5), b(0.51), b(0.52)]);
    expect(c.difference).toBeLessThan(config.calibration.minShareDifference);
    expect(c).toMatchObject({ pass: false, failure: 'difference-too-small' });
  });

  it('fails when fewer than 5 of 6 breaths fall on the right side of theta', () => {
    // Means differ by 0.2 but one chest and one belly breath cross the midpoint.
    const c = calibrate([b(0.1), b(0.2), b(0.75)], [b(0.3), b(0.8), b(0.85)]);
    expect(c.difference).toBeGreaterThanOrEqual(config.calibration.minShareDifference);
    expect(c.correct).toBe(4);
    expect(c).toMatchObject({ pass: false, failure: 'too-few-correct' });
  });

  it('passes with exactly 5 of 6 correct', () => {
    const c = calibrate([b(0.1), b(0.2), b(0.6)], [b(0.7), b(0.8), b(0.9)]);
    expect(c.correct).toBe(5);
    expect(c.pass).toBe(true);
  });

  it('needs three breaths of each kind and ignores extras', () => {
    expect(calibrate([b(0.1), b(0.1)], [b(0.9), b(0.9), b(0.9)]).failure).toBe('too-few-breaths');
    const c = calibrate([b(0.1), b(0.1), b(0.1), b(0.99)], [b(0.9), b(0.9), b(0.9), b(0.01)]);
    expect(c.correct).toBe(6);
  });
});

describe('classifyShare (PRD 4.3 step 6 hysteresis)', () => {
  const h = config.level1.hysteresis;
  it('reads belly above theta + h, chest below theta - h, keeps the last lead in between', () => {
    expect(classifyShare(0.6, 0.5, h, null)).toBe('belly');
    expect(classifyShare(0.4, 0.5, h, null)).toBe('chest');
    expect(classifyShare(0.51, 0.5, h, 'chest')).toBe('chest');
    expect(classifyShare(0.49, 0.5, h, 'belly')).toBe('belly');
    expect(classifyShare(0.5, 0.5, h, null)).toBeNull();
  });
});
