// The browser page has no main process. This stands in for the preload bridge with the simulator only: no key, no file,
// no recorder, no log export and no card file. Screens read `web` and leave those controls out.
import web from '../../config/web.json';
import type { BuntalBridge } from '../renderer/source';

export const webBridge: BuntalBridge = {
  web: { repoUrl: web.repoUrl },
  readiness: async () => ({ verdict: 'blocked', reason: '' }),
  key: { status: async () => 'none', get: async () => null, set: async () => false, clear: async () => true },
  source: { start: async () => ({ ok: false, reason: 'unknown' }), stop: async () => true, onEvent: () => undefined },
};
(window as unknown as { buntal: BuntalBridge }).buntal = webBridge;
