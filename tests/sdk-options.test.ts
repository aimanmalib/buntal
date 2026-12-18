import { describe, expect, it } from 'vitest';
import { MetricType, cardioMetrics, edaMetrics, micromotionMetrics } from '@smartspectra/node-sdk';
import { config } from '../src/core/config';
import { buildSdkOptions, metricCodes, readEnvValue } from '../src/input/sdk-options';

const types = MetricType as unknown as Record<string, number>;

describe('SDK options', () => {
  it('requests the four allowed metrics with telemetry and accumulated output off', () => {
    const o = buildSdkOptions(config, ' key ', types);
    expect(o.apiKey).toBe('key');
    expect(o.enableTelemetry).toBe(false);
    expect(o.enableAccumulatedOutput).toBe(false);
    expect([...o.requestedMetrics].sort((a, b) => a - b)).toEqual(
      [MetricType.CHEST_BREATHING, MetricType.ABDOMEN_BREATHING, MetricType.BREATHING_RATE, MetricType.TALKING].sort((a, b) => a - b),
    );
    for (const banned of [...cardioMetrics, ...edaMetrics, ...micromotionMetrics, MetricType.EXPRESSIONS, MetricType.FACE_LANDMARKS, MetricType.BLINKING]) {
      expect(o.requestedMetrics).not.toContain(banned);
    }
  });

  it('refuses a config that asks for anything outside the allowed four', () => {
    expect(() => metricCodes(['CHEST_BREATHING', 'PULSE_RATE'], types)).toThrow(/not allowed: PULSE_RATE/);
    expect(() => metricCodes(['EXPRESSIONS'], types)).toThrow(/not allowed/);
    expect(() => metricCodes(['TALKING'], {})).toThrow(/unknown to this SDK/);
  });

  it('refuses an empty key', () => {
    expect(() => buildSdkOptions(config, '  ', types)).toThrow(/key missing/);
  });
});

describe('readEnvValue', () => {
  it('reads plain and quoted values and ignores other keys', () => {
    const text = '# c\nOTHER=1\nSMARTSPECTRA_API_KEY="abc"\n';
    expect(readEnvValue(text, 'SMARTSPECTRA_API_KEY')).toBe('abc');
    expect(readEnvValue("K='x y'", 'K')).toBe('x y');
    expect(readEnvValue('KEY=1', 'K')).toBeUndefined();
  });
});
