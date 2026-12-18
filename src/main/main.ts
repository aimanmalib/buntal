import { app, BrowserWindow, ipcMain, safeStorage, session } from 'electron';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { release } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { config, resolveInputMode } from '../core/config';
import { IPC } from '../core/ipc';
import { loadNodeSdk } from '../input/file';
import { createKeyStore } from './key-store';
import { buildLogZip, isLogPayload, logFileName } from './log-export';
import { checkReadiness, nodeReadinessDeps } from './readiness';
import { startMainSource } from './sources';
import { allowPermission, isAppOrigin, windowOptions } from './window-options';

const inputMode = resolveInputMode(process.env[config.input.envVar]);
const rendererDir = join(__dirname, '..', 'renderer');
const appUrlPrefix = pathToFileURL(rendererDir).href;

function keyStore() {
  const file = join(app.getPath('userData'), 'api-key.bin');
  return createKeyStore(
    safeStorage,
    {
      read: () => (existsSync(file) ? readFileSync(file) : null),
      write: (data) => writeFileSync(file, data, { mode: 0o600 }),
      remove: () => rmSync(file, { force: true }),
    },
    process.env[config.sdk.apiKeyEnvVar],
  );
}

function registerIpc(win: BrowserWindow): void {
  const keys = keyStore();
  const fromApp = (e: Electron.IpcMainInvokeEvent) => isAppOrigin(e.senderFrame?.url ?? '', appUrlPrefix);
  ipcMain.handle(IPC.keyStatus, (e) => (fromApp(e) ? keys.source() : 'none'));
  // The renderer-side SDK takes the key in its constructor, so live mode has to read it here.
  ipcMain.handle(IPC.keyGet, (e) => (fromApp(e) ? keys.get() : null));
  ipcMain.handle(IPC.keySet, (e, key: unknown) => {
    if (!fromApp(e) || typeof key !== 'string') return false;
    keys.set(key);
    return true;
  });
  ipcMain.handle(IPC.keyClear, (e) => {
    if (fromApp(e)) keys.clear();
    return true;
  });
  let stop: (() => void) | null = null;
  ipcMain.handle(IPC.sourceStart, (e) => {
    if (!fromApp(e)) return { ok: false, reason: 'not-main-mode' };
    stop?.();
    const r = startMainSource(inputMode, {
      cfg: config,
      env: process.env,
      readText: (p) => readFileSync(p, 'utf8'),
      apiKey: () => keys.get(),
      loadSdk: loadNodeSdk,
      timers: { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
      send: (ev) => {
        if (!win.isDestroyed()) win.webContents.send(IPC.sourceEvent, ev);
      },
    });
    stop = r.ok ? r.stop : null;
    return r.ok ? { ok: true } : r;
  });
  ipcMain.handle(IPC.sourceStop, (e) => {
    if (fromApp(e)) stop?.();
    stop = null;
    return true;
  });
  // Live only, before the renderer opens the camera (PRD 4.1 S2). Other inputs have no camera to check.
  ipcMain.handle(IPC.readiness, (e) =>
    fromApp(e) && inputMode === 'live'
      ? checkReadiness(nodeReadinessDeps(config, () => keys.get()))
      : { verdict: 'inconclusive', reason: 'not-live' },
  );
  // Export log: written only when the player asks, to Downloads (or BUNTAL_LOG_DIR in tests). Returns the file name.
  ipcMain.handle(IPC.logExport, (e, payload: unknown) => {
    if (!fromApp(e) || !isLogPayload(payload)) return { ok: false };
    const when = new Date();
    const zip = buildLogZip(payload, exportMeta(), [keys.get(), process.env[config.sdk.apiKeyEnvVar]], when);
    const dir = process.env[config.log.dirEnvVar] || app.getPath('downloads');
    const name = logFileName(config.log.filePrefix, when);
    try {
      writeFileSync(join(dir, name), zip);
      return { ok: true, name };
    } catch {
      return { ok: false };
    }
  });
  win.on('closed', () => {
    stop?.();
    for (const ch of [IPC.keyStatus, IPC.keyGet, IPC.keySet, IPC.keyClear, IPC.sourceStart, IPC.sourceStop, IPC.readiness, IPC.logExport]) ipcMain.removeHandler(ch);
  });
}

function exportMeta() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sdk = (require('@smartspectra/node-sdk/package.json') as { version: string }).version;
  return { app: app.getVersion(), sdk, electron: process.versions.electron, os: { platform: process.platform, release: release(), arch: process.arch } };
}

function createWindow(): void {
  const win = new BrowserWindow(windowOptions(config, join(__dirname, '..', 'preload', 'preload.js'), '#0b1a1c'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppOrigin(url, appUrlPrefix)) event.preventDefault();
  });
  registerIpc(win);
  if (inputMode === 'live') {
    // Loaded only in live mode, so sim/tape sessions never load the SDK's native library.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { bindSmartSpectraIpc } = require('@smartspectra/node-sdk/main');
    bindSmartSpectraIpc(win);
  }
  const query: Record<string, string> = { input: inputMode };
  const roundS = Number(process.env[config.input.roundSecondsEnvVar]);
  if (Number.isFinite(roundS) && roundS > 0) query.roundS = String(roundS);
  void win.loadFile(join(rendererDir, 'index.html'), { query });
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(allowPermission(permission, details?.requestingUrl || wc.getURL(), appUrlPrefix));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin) =>
    allowPermission(permission, requestingOrigin, 'file://'),
  );
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
