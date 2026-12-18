import { _electron as electron, expect, test, type Page } from '@playwright/test';
import { withProfile } from './profile';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

// S0 -> S3 in simulation with the keyboard only (PRD 4.1, P2b). When SHOTS_DIR is set, each screen is saved as a PNG.
const root = resolve(__dirname, '..');
const shots = process.env.SHOTS_DIR;

async function launch(input: string) {
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: input };
  delete env.SMARTSPECTRA_API_KEY; // never a real key in tests
  return electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env) });
}

async function shot(page: Page, name: string): Promise<void> {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `p2b-${name}.png`) });
}

async function breathe(page: Page, key: 'b' | 'c', times: number): Promise<void> {
  for (let i = 0; i < times; i++) {
    await page.keyboard.down(key);
    await page.waitForTimeout(2500);
    await page.keyboard.up(key);
    await page.waitForTimeout(3000);
  }
}

test('simulation walks Welcome, Consent, Ready and Calibration with the keyboard only', async () => {
  test.setTimeout(150_000);
  const app = await launch('sim');
  const page = await app.firstWindow();
  const cspErrors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) cspErrors.push(m.text());
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
  await expect(page.locator('#start')).toBeFocused();
  await expect(page.locator('#try-sim')).toBeHidden();
  await page.waitForTimeout(1500); // let the title settle for the picture
  await shot(page, 's0-welcome');

  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'consent');
  await expect(page.locator('#consent-go')).toBeFocused();
  await expect(page.locator('#consent-go')).toHaveText('Continue with the camera off');
  await expect(page.locator('.consent li')).toHaveCount(7);
  await shot(page, 's1-consent');
  await page.locator('#lang').press('Enter');
  await expect(page.locator('#consent-title')).toHaveText('Sebelum kamera dihidupkan');
  await shot(page, 's1-consent-ms');
  await page.locator('#lang').press('Enter');
  await page.locator('#consent-go').focus();

  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'ready');
  await expect(page.locator('#app')).toHaveAttribute('data-source', 'sim');
  await expect(page.locator('#sim-hint')).toBeVisible();
  await expect(page.locator('#ready-go')).toBeDisabled();
  await page.waitForTimeout(4000);
  await shot(page, 's2-ready-progress');
  await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator('#ready-go')).toBeFocused();
  await expect(page.locator('#meter-flow')).toHaveClass(/done/);
  await shot(page, 's2-ready-passed');

  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'calib');
  await expect(page.locator('#calib-step')).toContainText('chest');
  await page.keyboard.down('c');
  await page.waitForTimeout(1500);
  await shot(page, 's3-calib-chest');
  await page.keyboard.up('c');
  await page.waitForTimeout(3000);
  await breathe(page, 'c', 3);
  await expect(page.locator('.calib')).toHaveAttribute('data-phase', /belly|done/, { timeout: 10_000 });
  await breathe(page, 'b', 4);
  await expect(page.locator('.calib')).toHaveAttribute('data-result', 'pass', { timeout: 15_000 });
  await expect(page.locator('#calib-result')).toContainText('Your camera can tell these apart');
  await expect(page.locator('#calib-next')).toBeFocused();
  await expect(page.locator('#calib-next')).toHaveText('Play Belly');
  await shot(page, 's3-calib-pass');

  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'l1');
  await expect(page.locator('.play')).toHaveAttribute('data-level', 'l1');

  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
  await expect(page.locator('#app')).toHaveAttribute('data-ended', 'stopped');
  await expect(page.locator('#notice')).toHaveText('Stopped. The camera is off.');
  await expect(page.locator('#stop')).toBeHidden();
  expect(cspErrors).toEqual([]);
  await app.close();
});

test('the smallest window still fits Consent and Ready without sideways scroll', async () => {
  const app = await launch('sim');
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1024, height: 640 });
  await expect(page.locator('#start')).toBeFocused();
  for (const step of ['consent', 'ready'] as const) {
    await page.keyboard.press('Enter');
    await expect(page.locator('#app')).toHaveAttribute('data-screen', step);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    if (step === 'ready') {
      // The no-camera note must not sit on the head, body or waistline outline.
      const hits = await page.evaluate(() => {
        const note = document.querySelector('.preview-empty')!.getBoundingClientRect();
        return ['.guide-head', '.guide-body', '.guide-waist'].filter((sel) => {
          const r = document.querySelector(sel)!.getBoundingClientRect();
          return note.left < r.right && r.left < note.right && note.top < r.bottom && r.top < note.bottom;
        });
      });
      expect(hits).toEqual([]);
    }
    await shot(page, `min-${step}`);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
  await app.close();
});

test('Not now and Esc on Consent go back without starting anything', async () => {
  const app = await launch('tape');
  const page = await app.firstWindow();
  await expect(page.locator('#start')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#consent-go')).toHaveText('Continue with the camera off');
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
  await page.locator('#try-sim').click();
  await expect(page.locator('#mode')).toHaveText('Simulation: keyboard-driven, no camera');
  await page.locator('#consent-not-now').click();
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
  await expect(page.locator('#app')).not.toHaveAttribute('data-source', /.+/);
  await app.close();
});
