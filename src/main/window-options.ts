// BrowserWindow options kept pure so the security settings are unit-tested without Electron.
import type { GameConfig } from '../core/config';

export interface WindowOptions {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  show: boolean;
  backgroundColor: string;
  title: string;
  autoHideMenuBar: boolean;
  webPreferences: {
    preload: string;
    contextIsolation: true;
    nodeIntegration: false;
    sandbox: boolean;
    webSecurity: true;
    spellcheck: false;
  };
}

export function windowOptions(cfg: GameConfig, preloadPath: string, backgroundColor: string): WindowOptions {
  return {
    width: cfg.window.width,
    height: cfg.window.height,
    minWidth: cfg.window.minWidth,
    minHeight: cfg.window.minHeight,
    show: false,
    backgroundColor,
    title: 'Buntal',
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      // The SDK preload bridge needs require() in the preload, so the renderer sandbox stays off (official Electron pattern).
      sandbox: false,
      webSecurity: true,
      spellcheck: false,
    },
  };
}

/** Permissions the app's own pages may use: the camera, and capturing its own window for the demo recorder
 * (main's display-media handler then hands over only the app's own page). Every other permission is denied. */
const ALLOWED_PERMISSIONS = new Set(['media', 'display-capture']);

export function allowPermission(permission: string, url: string, appUrlPrefix: string): boolean {
  return ALLOWED_PERMISSIONS.has(permission) && isAppOrigin(url, appUrlPrefix);
}

/** Only the app's own file:// origin may ask for camera/microphone-free media access. */
export function isAppOrigin(url: string, appUrlPrefix: string): boolean {
  return url.startsWith(appUrlPrefix);
}
