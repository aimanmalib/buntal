// Real renderer-side SDK for live mode. Kept apart from live.ts so unit tests never load it.
import { SmartSpectraSDK, MetricType } from '@smartspectra/node-sdk/renderer';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';
import type { DecodedMetricsLike } from '../core/tape';
import type { LiveDeps, LiveSdk } from './live';

export function rendererSdkDeps(): LiveDeps {
  return {
    create: (options) => new SmartSpectraSDK(options) as unknown as LiveSdk,
    decode: (buf) => decodeMetrics(buf) as unknown as DecodedMetricsLike,
    metricType: MetricType as unknown as Readonly<Record<string, number>>,
    getUserMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
  };
}
