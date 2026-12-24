import { app, BrowserWindow, dialog, ipcMain, safeStorage, session } from 'electron';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { release } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { config, resolveInputMode } from '../core/config';
import { IPC } from '../core/ipc';
import { loadNodeSdk } from '../input/file';
import { cardFiles } from './card-save';
import { createKeyStore } from './key-store';
import { buildLogZip, isLogPayload, logFileName } from './log-export';
import { checkReadiness, nodeReadinessDeps } from './readiness';
import { allowOwnWindowCapture, registerRecorderIpc } from './recorder';
import { mainSourceFor, startMainSource } from './sources';
import { allowPermission, isAppOrigin, windowOptions } from './window-options';

const inputMode = resolveInputMode(process.env[config.input.envVar]);
const rendererDir = join(__dirname, '..', 'renderer');
const appUrlPrefix = pathToFileURL(rendererDir).href;
// One profile folder for settings and the saved key; tests point it at a fresh folder so runs never share state.
const profileDir = process.env[config.prefs.profileDirEnvVar];
if (profileDir) app.setPath('userData', profileDir);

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
  // Settings > Play from a video file: the path stays in main; the renderer only learns the file name.
  let chosenFile: string | null = null;
  ipcMain.handle(IPC.fileChoose, async (e) => {
    if (!fromApp(e)) return { ok: false };
    const r = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters: [{ name: 'Video', extensions: [...config.fileInput.extensions] }],
    });
    if (r.canceled || !r.filePaths[0]) return { ok: false };
    chosenFile = r.filePaths[0];
    return { ok: true, name: basename(chosenFile) };
  });
  ipcMain.handle(IPC.sourceStart, (e, requested: unknown) => {
    if (!fromApp(e)) return { ok: false, reason: 'not-main-mode' };
    stop?.();
    const pick = mainSourceFor(requested, inputMode, chosenFile, process.env, config.input.fileEnvVar);
    const r = startMainSource(pick.mode, {
      cfg: config,
      env: pick.env,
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
  // Save card: only when the player asks, to a folder they pick (BUNTAL_CARD_DIR in tests). Returns the PNG name.
  ipcMain.handle(IPC.cardSave, async (e, payload: unknown) => {
    if (!fromApp(e)) return { ok: false };
    const files = cardFiles(payload, config.card, new Date());
    if (!files) return { ok: false };
    let dir = process.env[config.card.dirEnvVar];
    if (!dir) {
      const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
      dir = r.filePaths[0];
    }
    try {
      writeFileSync(join(dir, files.png.name), files.png.data);
      writeFileSync(join(dir, files.json.name), files.json.data);
      return { ok: true, name: files.png.name };
    } catch {
      return { ok: false };
    }
  });
  // Demo recorder (PRD 4.5): the app's own window only, written to Videos/Buntal.
  allowOwnWindowCapture(win, (url) => isAppOrigin(url, appUrlPrefix));
  const stopTake = registerRecorderIpc(config.recorder, fromApp);
  win.on('closed', () => {
    stop?.();
    stopTake();
    chosenFile = null;
    for (const ch of Object.values(IPC)) ipcMain.removeHandler(ch);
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
  // Tests and demos: BUNTAL_SIM_FAULT=<SDK error code> lets the fault key end a sim session with that error;
  // BUNTAL_SIM_FAULT=belly-hidden (config sim.hide) starts the sim with the belly wave missing.
  const fault = process.env[config.input.simFaultEnvVar] ?? '';
  if (inputMode === 'sim' && (/^\d+$/.test(fault) || fault === config.sim.hide.value)) query.simFault = fault;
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
