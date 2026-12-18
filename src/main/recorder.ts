// Demo recorder, main side (PRD 4.5). The renderer asks for the screen with getDisplayMedia; this handler answers
// with the app window's own page (its main frame), never the whole screen or another window. Capturing the frame
// needs no window list, so it also works where desktopCapturer lists no windows (no window manager, as in CI). The
// renderer's MediaRecorder sends WebM chunks and tape lines here; they go to Videos/Buntal (BUNTAL_VIDEO_DIR in tests).
import { app, ipcMain, session, type BrowserWindow } from 'electron';
import { closeSync, existsSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import type { GameConfig } from '../core/config';
import { IPC } from '../core/ipc';
import { checkDemoNames, DemoTake, type RecFs } from './demo-take';

/** Fixed name prefix of every take: the owner's upload check matches buntal-demo-* (not a setting). */
export const DEMO_PREFIX = 'buntal-demo-';

const nodeFs: RecFs = {
  mkdir: (dir) => mkdirSync(dir, { recursive: true }),
  exists: (p) => existsSync(p),
  open: (p) => openSync(p, 'wx', 0o600),
  append: (fd, data) => {
    let off = 0;
    while (off < data.length) off += writeSync(fd, data, off, data.length - off);
  },
  close: (fd) => closeSync(fd),
};

export function recorderDir(cfg: GameConfig['recorder'], env: NodeJS.ProcessEnv): string {
  return env[cfg.dirEnvVar] || join(app.getPath('videos'), cfg.subfolder);
}

/** Lets the app's own page capture its own window, and nothing else. */
export function allowOwnWindowCapture(win: BrowserWindow, isApp: (url: string) => boolean): void {
  session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
    const own = win.isDestroyed() ? null : win.webContents.mainFrame;
    const f = request.frame;
    const same = !!own && !!f && f.processId === own.processId && f.routingId === own.routingId;
    if (!own || !same || !isApp(own.url)) return callback({});
    callback({ video: own });
  });
}

export function registerRecorderIpc(cfg: GameConfig['recorder'], fromApp: (e: Electron.IpcMainInvokeEvent) => boolean): () => void {
  checkDemoNames(cfg, DEMO_PREFIX);
  const take = new DemoTake(cfg, nodeFs, recorderDir(cfg, process.env), join);
  ipcMain.handle(IPC.recStart, (e) => (fromApp(e) ? take.start(new Date()) : { ok: false }));
  ipcMain.handle(IPC.recChunk, (e, data: unknown) => fromApp(e) && take.chunk(data));
  ipcMain.handle(IPC.recTape, (e, lines: unknown) => fromApp(e) && take.tape(lines));
  ipcMain.handle(IPC.recStop, (e) => (fromApp(e) ? take.stop() : { ok: false }));
  return () => void take.stop();
}
