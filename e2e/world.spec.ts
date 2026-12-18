import { _electron as electron, expect, test } from '@playwright/test';
import { withProfile } from './profile';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

// The estuary and sound (PRD 4.6, P3a): the canvas is painted, the layers drift, reduced motion keeps them still,
// Buntal has his three faces, and the sound switch says what it does. SHOTS_DIR saves the welcome screen.
const root = resolve(__dirname, '..');

test('the estuary is painted and drifts, reduced motion holds it still, and sound can be switched off', async () => {
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: 'sim' };
  delete env.SMARTSPECTRA_API_KEY;
  const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env) });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('#start')).toBeFocused();

  // Painted: the canvas holds the mangrove silhouettes, so its pixels are not all one colour.
  await expect.poll(() => page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('#world canvas');
    if (!c || !c.width) return 0;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2] | (d[i + 3] << 24));
    return seen.size;
  })).toBeGreaterThan(8);

  // Drifts on its own, then holds still once the system asks for reduced motion.
  const t0 = Number(await page.locator('#world').getAttribute('data-travel'));
  await expect.poll(async () => Number(await page.locator('#world').getAttribute('data-travel')), { timeout: 8000 }).toBeGreaterThan(t0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(300);
  const held = await page.locator('#world').getAttribute('data-travel');
  await page.waitForTimeout(1500);
  await expect(page.locator('#world')).toHaveAttribute('data-travel', held ?? '');
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // Buntal carries all three faces; calm shows by default.
  await expect(page.locator('.buntal .face-calm')).toBeVisible();
  await expect(page.locator('.buntal .face-hiccup')).toBeHidden();
  await expect(page.locator('.buntal .face-sleepy')).toBeHidden();

  // The sound switch names its state and toggles it; it also works in Malay.
  const sound = page.locator('#sound');
  await expect(sound).toHaveText('Sound on');
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.press('Enter');
  await expect(sound).toHaveText('Sound off');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#lang').press('Enter');
  await expect(sound).toHaveText('Bunyi mati');
  await page.locator('#lang').press('Enter');
  await sound.press('Enter');
  await expect(sound).toHaveText('Sound on');

  const shots = process.env.SHOTS_DIR;
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: join(shots, 'p3a-s0-welcome.png') });
  }
  await app.close();
});
