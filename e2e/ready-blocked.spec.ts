import { _electron as electron, expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { IPC } from '../src/core/ipc';
import { withProfile } from './profile';

// The device check can say "blocked" while the window's own camera works (it opens another camera, in the main process).
// Ready must then warn, keep the camera off, and leave a way on. Main runs in simulation, so no SDK and no camera is
// touched: only the window is told it is live, and the check's answer is replaced.
const root = resolve(__dirname, '..');
const shots = process.env.SHOTS_DIR;
const REASON = 'Input unavailable.';

test('a blocked device check warns and still lets the player open the camera', async () => {
  test.setTimeout(90_000);
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: 'sim' };
  delete env.SMARTSPECTRA_API_KEY;
  const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env) });
  try {
    const page = await app.firstWindow();
    await expect(page.locator('#start')).toBeFocused();
    await app.evaluate(({ ipcMain, BrowserWindow }, a) => {
      const answer = (channel: string, value: unknown) => {
        ipcMain.removeHandler(channel);
        ipcMain.handle(channel, () => value);
      };
      answer(a.readiness, { verdict: 'blocked', reason: a.reason });
      answer(a.keyStatus, 'env');
      answer(a.keyGet, null); // stops the start right after the player's yes, before any SDK or camera
      const win = BrowserWindow.getAllWindows()[0];
      const url = new URL(win.webContents.getURL());
      url.searchParams.set('input', 'live');
      return win.loadURL(url.href);
    }, { readiness: IPC.readiness, keyStatus: IPC.keyStatus, keyGet: IPC.keyGet, reason: REASON });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('#start').press('Enter');
    await page.locator('#consent-go').press('Enter');

    const anyway = page.locator('#ready-anyway');
    await expect(anyway).toBeVisible();
    await expect(anyway).toBeFocused();
    await expect(page.locator('#ready-check')).toContainText(REASON);
    await expect(page.locator('#ready-status')).toHaveText(/camera is still off/);
    await expect(page.locator('#ready-go')).toBeHidden();
    await expect(page.locator('#ready-try-sim')).toBeVisible();
    for (const lang of ['en', 'ms']) {
      if (shots) {
        mkdirSync(shots, { recursive: true });
        await page.screenshot({ path: join(shots, `ready-blocked-${lang}.png`) });
      }
      await page.setViewportSize({ width: 1024, height: 640 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.locator('#lang').click();
    }

    // Yes: the session start is tried, and its own answer (here: no key) replaces the question.
    await anyway.press('Enter');
    await expect(page.locator('#ready-status')).toHaveText(/Add your Presage API key/);
    await expect(anyway).toBeHidden();
    await expect(page.locator('#ready-go')).toBeVisible();
    await expect(page.locator('#ready-try-sim')).toBeFocused();
  } finally {
    await app.close();
  }
});
