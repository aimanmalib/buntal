// Replaces input/live.ts, input/live-sdk.ts and renderer/recorder.ts in the browser page (scripts/web-build.mjs), so the
// page carries no camera, SDK or screen-recording code at all. Nothing here can start; the page only offers the simulator.
export function createLiveSession() {
  return { start: async () => false, stop: async () => undefined, stream: () => null };
}
export function rendererSdkDeps(): never {
  throw new Error('No camera on this page');
}
export class DemoRecorder {
  start = async () => false;
  stop = async () => null;
  tape(): void {
    /* nothing records here */
  }
}
