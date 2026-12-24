import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { withProfile } from './profile';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

// The belly wave is missing (the waist is out of the picture): Ready must offer Firefly Bend on the chest wave, and a
// wave lost in the middle of a level is a pause with its name. BUNTAL_SIM_FAULT=belly-hidden starts the sim without a
// belly wave; X hides or shows the belly, Z the chest.
const root = resolve(__dirname, '..');
const shots = process.env.SHOTS_DIR;

async function shot(page: Page, name: string): Promise<void> {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `chest-${name}.png`) });
}

/** One picture per language, back in English afterwards. */
async function both(page: Page, name: string): Promise<void> {
  await shot(page, `${name}-en`);
  await page.evaluate(() => document.getElementById('lang')!.click());
  await shot(page, `${name}-ms`);
  await page.evaluate(() => document.getElementById('lang')!.click());
}

async function breathe(page: Page, key: 'b' | 'c', times: number): Promise<void> {
  for (let i = 0; i < times; i++) {
    await page.keyboard.down(key);
    await page.waitForTimeout(2500);
    await page.keyboard.up(key);
    await page.waitForTimeout(3000);
  }
}

async function toReady(roundS: string): Promise<{ app: ElectronApplication; page: Page }> {
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: 'sim', BUNTAL_ROUND_S: roundS, BUNTAL_SIM_FAULT: 'belly-hidden' };
  delete env.SMARTSPECTRA_API_KEY;
  const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env) });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('#start')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'ready');
  return { app, page };
}

const distance = async (page: Page) => Number(await page.locator('.play.l2').getAttribute('data-distance'));

test('belly out of the picture: Ready leads to Firefly Bend on the chest wave, and the card says so', async () => {
  test.setTimeout(180_000);
  const { app, page } = await toReady('15');
  await expect(page.locator('#ready-status')).toHaveText("We can't see your waistline. Sit back a little.", { timeout: 15_000 });
  const offer = page.locator('#ready-chest-only');
  await expect(offer).toBeVisible({ timeout: 25_000 });
  await expect(offer).toBeFocused();
  await expect(page.locator('#ready-go')).toBeHidden();
  await expect(page.locator('#ready-status')).toHaveText(/Belly mode is off/);
  // The chest wave the offer is about is on the strip: ink appears in the chest half, away from the head at the edge.
  await page.keyboard.down('c');
  await expect
    .poll(() => page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('.ready .wave-canvas')!;
      const px = c.getContext('2d')!.getImageData(0, 0, Math.floor(c.width * 0.95), Math.floor(c.height / 2)).data;
      return px.some((v, i) => i % 4 === 3 && v > 0);
    }), { timeout: 10_000 })
    .toBe(true);
  await page.keyboard.up('c');
  await both(page, 'ready');
  await page.keyboard.press('Enter');

  const l2 = page.locator('.play.l2');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'l2');
  await expect(l2).toHaveAttribute('data-chest-only', 'true');
  await expect(page.locator('#l2-caption')).toHaveText(/follows your chest wave/);
  await both(page, 'l2');
  await breathe(page, 'c', 2);
  expect(await distance(page)).toBeGreaterThan(0.5);
  await expect(l2).toHaveAttribute('data-done', 'true', { timeout: 90_000 });
  await expect(page.locator('#l2-tide-lines')).toContainText('not counted, because your belly was out of the picture');
  await expect(page.locator('#l2-to-l1')).toBeHidden();
  await both(page, 'card');
  await app.close();
});

test('a wave lost mid-round: Belly pauses with a way on, Firefly Bend goes on, no chest stops the round', async () => {
  test.setTimeout(240_000);
  const { app, page } = await toReady('60');
  await page.keyboard.press('x'); // the belly comes into the picture
  await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 25_000 });
  await expect(page.locator('#ready-chest-only')).toBeHidden();
  await page.locator('#ready-go').press('Enter');
  await page.waitForTimeout(3000);
  await breathe(page, 'c', 4);
  await breathe(page, 'b', 4);
  await expect(page.locator('.calib')).toHaveAttribute('data-result', 'pass', { timeout: 15_000 });
  // The belly leaves before Belly starts, so the level never gets a first frame. It must still name the reason. The
  // same loss in the middle of play is checked further down.
  await page.keyboard.press('x');
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  const l1 = page.locator('.play.l1');
  await expect(l1).toBeVisible();
  await expect(l1).toHaveAttribute('data-pause', 'belly', { timeout: 15_000 });
  await expect(page.locator('#l1-caption')).toHaveText(/your belly is out of the picture/);
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.evaluate(() => document.getElementById('lang')!.click()); // Malay is the longer text
  const fit = await page.evaluate(() => {
    const b = document.getElementById('l1-chest-only')!.getBoundingClientRect();
    const hint = document.getElementById('sim-hint')!.getBoundingClientRect();
    return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, gap: hint.top - b.bottom };
  });
  expect(fit.overflow).toBeLessThanOrEqual(0);
  expect(fit.gap).toBeGreaterThanOrEqual(0);
  await shot(page, 'l1-paused-ms-1024');
  await page.evaluate(() => document.getElementById('lang')!.click());
  await page.setViewportSize({ width: 1280, height: 800 });
  await both(page, 'l1-paused');
  await page.keyboard.press('x');
  await expect(l1).toHaveAttribute('data-pause', '', { timeout: 10_000 });
  await expect(page.locator('#l1-chest-only')).toBeHidden();
  await page.keyboard.press('x');
  await expect(l1).toHaveAttribute('data-pause', 'belly', { timeout: 15_000 });
  await page.locator('#l1-chest-only').click();

  const l2 = page.locator('.play.l2');
  await expect(l2).toHaveAttribute('data-chest-only', 'true');
  await breathe(page, 'c', 1);
  expect(await distance(page)).toBeGreaterThan(0.2);
  await page.keyboard.press('z'); // now the chest is gone too
  await expect(l2).toHaveAttribute('data-pause', 'waves', { timeout: 15_000 });
  await expect(page.locator('#l2-caption')).toHaveText(/can't see you breathing/);
  await both(page, 'l2-waves');
  const still = await distance(page);
  await breathe(page, 'c', 1);
  expect(await distance(page)).toBe(still);
  await page.keyboard.press('z');
  await expect(l2).toHaveAttribute('data-pause', '', { timeout: 10_000 });
  await app.close();
});
