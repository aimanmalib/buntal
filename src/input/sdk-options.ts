// Builds the SmartSpectra constructor options from config. Privacy settings are fixed here in code on purpose:
// they are not tunable values, and no setting or config file can turn telemetry on (PRD KP3, KP4).
import type { GameConfig } from '../core/config';

/** The only metrics Buntal may ever request: two breathing waves, breathing rate, talking. */
export const ALLOWED_METRICS = ['CHEST_BREATHING', 'ABDOMEN_BREATHING', 'BREATHING_RATE', 'TALKING'] as const;

export interface BuntalSdkOptions {
  apiKey: string;
  requestedMetrics: number[];
  enableTelemetry: false;
  enableAccumulatedOutput: false;
}

/** Maps configured metric names to SDK codes. Throws on any name outside ALLOWED_METRICS or unknown to the SDK. */
export function metricCodes(names: readonly string[], metricType: Readonly<Record<string, number>>): number[] {
  return names.map((name) => {
    if (!(ALLOWED_METRICS as readonly string[]).includes(name)) throw new Error(`metric not allowed: ${name}`);
    const code = metricType[name];
    if (typeof code !== 'number') throw new Error(`metric unknown to this SDK: ${name}`);
    return code;
  });
}

export function buildSdkOptions(cfg: GameConfig, apiKey: string, metricType: Readonly<Record<string, number>>): BuntalSdkOptions {
  if (!apiKey.trim()) throw new Error('API key missing');
  return {
    apiKey: apiKey.trim(),
    requestedMetrics: metricCodes(cfg.sdk.requestedMetrics, metricType),
    enableTelemetry: false,
    enableAccumulatedOutput: false,
  };
}

/** Reads one KEY=value from .env-style text without printing or exporting anything. */
export function readEnvValue(text: string, key: string): string | undefined {
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith(`${key}=`)) continue;
    return line.slice(key.length + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return undefined;
}
