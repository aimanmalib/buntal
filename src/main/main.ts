import { app, BrowserWindow, session } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { config, resolveInputMode } from '../core/config';
import { isAppOrigin, windowOptions } from './window-options';

const inputMode = resolveInputMode(process.env[config.input.envVar]);
const rendererDir = join(__dirname, '..', 'renderer');
const appUrlPrefix = pathToFileURL(rendererDir).href;

function createWindow(): void {
  const win = new BrowserWindow(windowOptions(config, join(__dirname, '..', 'preload', 'preload.js'), '#0b1a1c'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppOrigin(url, appUrlPrefix)) event.preventDefault();
  });
  void win.loadFile(join(rendererDir, 'index.html'), { query: { input: inputMode } });
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    callback(permission === 'media' && isAppOrigin(wc.getURL(), appUrlPrefix));
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
