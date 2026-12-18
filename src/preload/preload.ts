import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC } from '../core/ipc';

// The SDK's own bridge (window.__smartspectraBridge) for the renderer-side SDK in live mode.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('@smartspectra/node-sdk/preload');

type Listener = (event: unknown) => void;
let sourceListener: Listener | null = null;
ipcRenderer.on(IPC.sourceEvent, (_e: IpcRendererEvent, event: unknown) => sourceListener?.(event));

contextBridge.exposeInMainWorld('buntal', {
  versions: { electron: process.versions.electron, node: process.versions.node, chrome: process.versions.chrome },
  platform: process.platform,
  key: {
    status: () => ipcRenderer.invoke(IPC.keyStatus),
    get: () => ipcRenderer.invoke(IPC.keyGet),
    set: (key: string) => ipcRenderer.invoke(IPC.keySet, key),
    clear: () => ipcRenderer.invoke(IPC.keyClear),
  },
  readiness: () => ipcRenderer.invoke(IPC.readiness),
  log: { export: (payload: unknown) => ipcRenderer.invoke(IPC.logExport, payload) },
  card: { save: (payload: unknown) => ipcRenderer.invoke(IPC.cardSave, payload) },
  file: { choose: () => ipcRenderer.invoke(IPC.fileChoose) },
  recorder: {
    start: () => ipcRenderer.invoke(IPC.recStart),
    chunk: (data: ArrayBuffer) => ipcRenderer.invoke(IPC.recChunk, data),
    tape: (lines: string[]) => ipcRenderer.invoke(IPC.recTape, lines),
    stop: () => ipcRenderer.invoke(IPC.recStop),
  },
  source: {
    start: (mode?: string) => ipcRenderer.invoke(IPC.sourceStart, mode),
    stop: () => ipcRenderer.invoke(IPC.sourceStop),
    /** One listener: a later call replaces the earlier one. */
    onEvent: (cb: Listener) => {
      sourceListener = typeof cb === 'function' ? cb : null;
    },
  },
});
