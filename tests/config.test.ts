import { describe, expect, it } from 'vitest';
import { MetricType } from '@smartspectra/node-sdk';
import { config, resolveInputMode } from '../src/core/config';
import pkg from '../package.json';

describe('config/game.json', () => {
  it('requests breathing waves, breathing rate and talking only', () => {
    expect([...config.sdk.requestedMetrics].sort()).toEqual(['ABDOMEN_BREATHING', 'BREATHING_RATE', 'CHEST_BREATHING', 'TALKING']);
    for (const name of config.sdk.requestedMetrics) expect(MetricType as Record<string, number>).toHaveProperty(name);
  });

  it('keeps window size within the minimums', () => {
    expect(config.window.width).toBeGreaterThanOrEqual(config.window.minWidth);
    expect(config.window.height).toBeGreaterThanOrEqual(config.window.minHeight);
  });

  it('has sane engine ranges', () => {
    const e = config.engine;
    expect(e.breathMinS).toBeLessThan(e.breathMaxS);
    expect(e.minAmplitudeOfMedian).toBeGreaterThan(0);
    expect(e.minAmplitudeOfMedian).toBeLessThan(1);
    expect(config.calibration.minCorrectOfSix).toBeLessThanOrEqual(config.calibration.chestBreaths + config.calibration.bellyBreaths);
    expect(config.level1.slowestPaceBreathsPerMin).toBeGreaterThanOrEqual(6);
  });

  it('keeps the demo recorder off by default and file names in the agreed shape', () => {
    expect(config.recorder.defaultOn).toBe(false);
    expect(config.recorder.fileTemplate).toMatch(/^buntal-demo-\{YYYYMMDD-HHMM\}\.webm$/);
    expect(config.exportLog.fileTemplate).toMatch(/^buntal-log-\{YYYYMMDD-HHMM\}\.zip$/);
  });

  it('picks the input source from the environment, else the default', () => {
    expect(resolveInputMode('sim')).toBe('sim');
    expect(resolveInputMode(' TAPE ')).toBe('tape');
    expect(resolveInputMode('webcam')).toBe(config.input.default);
    expect(resolveInputMode(undefined)).toBe(config.input.default);
  });
});

describe('SDK version pin', () => {
  it('pins @smartspectra/node-sdk to exactly 3.5.0', () => {
    expect(pkg.dependencies['@smartspectra/node-sdk']).toBe('3.5.0');
  });
});
