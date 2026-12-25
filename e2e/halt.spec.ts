import { _electron as electron, expect, test, type Page } from '@playwright/test';
import { withProfile } from './profile';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

// P3e: the input ends with an error in the middle of a level (the SDK stops with error 5 when it loses the network,
// H5/D18). Play must stop and say why, focus a way on, fit the smallest window, and Try again must start over.
// BUNTAL_SIM_FAULT=5 lets the fault key end the sim session the way the SDK does.
const root = resolve(__dirname, '..');
const shots = process.env.SHOTS_DIR;

async function shot(page: Page, name: string): Promise<void> {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `p3e-${name}.png`) });
}

async function breathe(page: Page, key: 'b' | 'c', times: number): Promise<void> {
  for (let i = 0; i < times; i++) {
    await page.keyboard.down(key);
    await page.waitForTimeout(2500);
    await page.keyboard.up(key);
    await page.waitForTimeout(3000);
  }
}

test('an SDK error mid-round stops play with a named cause, Try again starts a new session', async () => {
  test.setTimeout(180_000);
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: 'sim', BUNTAL_SIM_FAULT: '5' };
  delete env.SMARTSPECTRA_API_KEY;
  const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env) });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('#start')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 25_000 });
  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'calib');
  await page.waitForTimeout(3000);
  await breathe(page, 'c', 4);
  await breathe(page, 'b', 4);
  await expect(page.locator('.calib')).toHaveAttribute('data-result', 'pass', { timeout: 15_000 });
  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'l1');
  await breathe(page, 'b', 1);
  await expect(page.locator('#l1-halt')).toBeHidden();

  // The network drops: error 5, then the input ends.
  await page.keyboard.press('x');
  const l1 = page.locator('.play.l1');
  await expect(page.locator('#app')).toHaveAttribute('data-ended', 'error');
  await expect(page.locator('#l1-halt')).toBeVisible();
  await expect(page.locator('#l1-halt')).toHaveAttribute('role', 'alertdialog');
  await expect(l1).toHaveAttribute('data-halt', 'network');
  await expect(page.locator('#l1-halt-title')).toHaveText('The reading stopped');
  await expect(page.locator('#l1-halt-line')).toHaveText(/lost its connection to Presage/);
  await expect(page.locator('#l1-halt-retry')).toBeFocused();
  await expect(page.locator('#l1-pause')).toBeHidden();
  await expect(page.locator('#l1-caption')).toHaveText('');
  await expect(page.locator('#l1-rate')).toHaveText('no reading');
  await expect(page.locator('.l1 .fish')).toHaveAttribute('data-mood', 'sleepy');
  // Frozen in place: the fish does not move once the input is gone.
  const y0 = await l1.getAttribute('data-y');
  await page.waitForTimeout(1500);
  expect(await l1.getAttribute('data-y')).toBe(y0);
  await shot(page, 'l1-halt');

  // The cause follows the language switch.
  await page.locator('#lang').press('Enter');
  await expect(page.locator('#l1-halt-title')).toHaveText('Bacaan terhenti');
  await expect(page.locator('#l1-halt-line')).toHaveText(/terputus sambungan dengan Presage/);
  await expect(page.locator('#l1-halt-retry')).toHaveText('Cuba lagi');
  await expect(page.locator('#l1-rate')).toHaveText('tiada bacaan');
  await shot(page, 'l1-halt-ms');

  // The smallest window: no sideways scroll, the whole panel and both buttons inside the window.
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.waitForTimeout(300);
  const fit = await page.evaluate(() => {
    const p = document.querySelector('#l1-halt')!.getBoundingClientRect();
    const b = document.querySelector('#l1-halt-back')!.getBoundingClientRect();
    const se = document.scrollingElement!;
    return { overflow: se.scrollWidth - se.clientWidth, top: p.top, left: p.left, right: p.right, bottom: Math.max(p.bottom, b.bottom), w: innerWidth, h: innerHeight };
  });
  expect(fit.overflow).toBeLessThanOrEqual(0);
  expect(fit.top).toBeGreaterThanOrEqual(0);
  expect(fit.left).toBeGreaterThanOrEqual(0);
  expect(fit.right).toBeLessThanOrEqual(fit.w);
  expect(fit.bottom).toBeLessThanOrEqual(fit.h);
  await shot(page, 'l1-halt-min-1024-ms');
  await page.locator('#lang').press('Enter');
  await page.setViewportSize({ width: 1280, height: 800 });

  // Try again: back to Ready with a fresh session that reaches the gate again.
  await page.locator('#l1-halt-retry').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'ready');
  await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 25_000 });
  await expect(page.locator('#app')).not.toHaveAttribute('data-ended', /.+/);

  // Esc still backs out from there.
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
  await app.close();
});

test('an SDK error on Ready or in calibration names the same cause and offers a fresh start', async () => {
  test.setTimeout(120_000);
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: 'sim', BUNTAL_SIM_FAULT: '14' };
  delete env.SMARTSPECTRA_API_KEY;
  const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env) });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('#start')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.locator('#ready-status')).toHaveText(/Sit still/, { timeout: 15_000 });
  await page.keyboard.press('x');
  const retry = page.locator('#ready-retry');
  await expect(page.locator('#ready-status')).toHaveText(/came too slowly/);
  await expect(retry).toBeFocused();
  await expect(page.locator('#ready-go')).toBeHidden();
  await shot(page, 'ready-halt');

  await retry.press('Enter');
  await expect(retry).toBeHidden();
  await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 25_000 });
  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'calib');
  await page.keyboard.press('x');
  await expect(page.locator('#calib-step')).toHaveText(/came too slowly/);
  await expect(page.locator('#calib-redo')).toHaveText('Try again');
  await shot(page, 'calib-halt');
  await page.locator('#calib-redo').press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'ready');
  await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 25_000 });
  await app.close();
});
