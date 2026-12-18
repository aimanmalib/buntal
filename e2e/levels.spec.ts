import { _electron as electron, expect, test, type Page } from '@playwright/test';
import { withProfile } from './profile';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

// S4 Level 1 "Belly" and S5 Level 2 "Firefly Bend" in simulation, keyboard only (PRD 4.1, P2c). Short rounds through
// BUNTAL_ROUND_S so both levels reach their end panel. When SHOTS_DIR is set, key moments are saved as PNGs.
const root = resolve(__dirname, '..');
const shots = process.env.SHOTS_DIR;

async function shot(page: Page, name: string): Promise<void> {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `p2c-${name}.png`) });
}

async function breathe(page: Page, key: 'b' | 'c', times: number, inMs = 2500, outMs = 3000): Promise<void> {
  for (let i = 0; i < times; i++) {
    await page.keyboard.down(key);
    await page.waitForTimeout(inMs);
    await page.keyboard.up(key);
    await page.waitForTimeout(outMs);
  }
}

async function endPanelHoldsAcrossLanguages(page: Page, id: 'l1' | 'l2', title: string): Promise<void> {
  // Round over: no caption from play survives a language switch, and Pause is gone from behind the panel.
  await expect(page.locator(`#${id}-pause`)).toBeHidden();
  await expect(page.locator(`#${id}-caption`)).toHaveText('');
  await page.locator('#lang').press('Enter');
  await expect(page.locator(`#${id}-title`)).toHaveText(title);
  await expect(page.locator(`#${id}-caption`)).toHaveText('');
  await expect(page.locator(`#${id}-pause`)).toBeHidden();
  await shot(page, `${id}-end-ms`);
  await page.locator('#lang').press('Enter');
  await expect(page.locator(`#${id}-caption`)).toHaveText('');
}

const num = async (page: Page, sel: string, attr: string) => Number((await page.locator(sel).getAttribute(attr)) ?? 'NaN');

test('both levels play from the keyboard: belly lifts, chest hiccups, breathing out drives the river', async () => {
  test.setTimeout(420_000);
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: 'sim', BUNTAL_ROUND_S: '40' };
  delete env.SMARTSPECTRA_API_KEY;
  const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env) });
  const page = await app.firstWindow();
  const cspErrors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') cspErrors.push(m.text());
  });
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

  // Level 1
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'l1');
  const l1 = page.locator('.play.l1');
  await expect(page.locator('#l1-pause')).toBeFocused();
  let maxY = 0;
  for (let i = 0; i < 4; i++) {
    await page.keyboard.down('b');
    for (let k = 0; k < 5; k++) {
      await page.waitForTimeout(500);
      maxY = Math.max(maxY, await num(page, '.play.l1', 'data-y'));
    }
    if (i === 2) await shot(page, 'l1-belly');
    await page.keyboard.up('b');
    await page.waitForTimeout(3000);
  }
  expect(maxY).toBeGreaterThan(0.5);
  expect(await num(page, '.play.l1', 'data-eaten')).toBeGreaterThanOrEqual(1);
  await expect(page.locator('#l1-count')).toHaveText(String(await num(page, '.play.l1', 'data-eaten')));

  await expect(l1).not.toHaveAttribute('data-hiccups', /.+/);
  await page.keyboard.down('c');
  await expect(l1).toHaveAttribute('data-hiccups', /[1-9]/, { timeout: 4000 });
  await expect(page.locator('#l1-caption')).toHaveText('That one came from your chest. Let your belly lead.');
  // The hiccup has a sound, and the sound has a caption (PRD 4.6).
  await expect(page.locator('#app')).toHaveAttribute('data-last-sound', 'sound.hiccup', { timeout: 2000 });
  await shot(page, 'l1-hiccup');
  const chestY = await num(page, '.play.l1', 'data-y');
  await page.keyboard.up('c');
  expect(chestY).toBeLessThan(0.35);

  await page.keyboard.press('p');
  await expect(l1).toHaveAttribute('data-pause', 'user');
  await expect(page.locator('#l1-pause')).toHaveText('Resume');
  await expect(page.locator('.l1 .fish')).toHaveAttribute('data-mood', 'sleepy');
  await page.locator('#lang').press('Enter');
  await expect(page.locator('#l1-title')).toHaveText('Perut');
  await shot(page, 'l1-paused-ms');
  await page.locator('#lang').press('Enter');
  // The smallest window still fits the level: no sideways scroll, the title and the count do not touch.
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.waitForTimeout(300);
  const fit = await page.evaluate(() => {
    const a = document.querySelector('.l1 .hud-title')!.getBoundingClientRect();
    const b = document.querySelector('.l1 .hud-side')!.getBoundingClientRect();
    const w = document.querySelector('.l1 .hud-low .wave')!.getBoundingClientRect();
    return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, gap: b.left - a.right, waveBottom: w.bottom, h: innerHeight };
  });
  expect(fit.overflow).toBeLessThanOrEqual(0);
  expect(fit.gap).toBeGreaterThan(0);
  expect(fit.waveBottom).toBeLessThanOrEqual(fit.h);
  await shot(page, 'l1-min-1024');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.keyboard.press('p');
  await expect(l1).toHaveAttribute('data-pause', '');

  // Round time runs on signal frames, so a loaded machine plays a 40 s round slower than 40 s of wall time.
  await expect(l1).toHaveAttribute('data-done', 'true', { timeout: 120_000 });
  await expect(page.locator('#l1-end')).toBeVisible();
  await expect(page.locator('#l1-to-l2')).toBeFocused();
  await shot(page, 'l1-end');
  await endPanelHoldsAcrossLanguages(page, 'l1', 'Perut');
  await page.locator('#l1-to-l2').focus();
  await page.keyboard.press('Enter');

  // Level 2
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'l2');
  const l2 = page.locator('.play.l2');
  await page.waitForTimeout(1500);
  await breathe(page, 'b', 2, 2500, 4000);
  const moved = await num(page, '.play.l2', 'data-distance');
  expect(moved).toBeGreaterThan(0.5);
  await page.keyboard.down('b');
  await page.waitForTimeout(700); // the out-breath before has ended
  const atInhale = await num(page, '.play.l2', 'data-distance');
  const travelAtInhale = await num(page, '#world', 'data-travel');
  await page.waitForTimeout(1800);
  expect(await num(page, '.play.l2', 'data-distance')).toBeCloseTo(atInhale, 1);
  await page.keyboard.up('b');
  await expect(l2).toHaveAttribute('data-flowing', 'true', { timeout: 3000 });
  await shot(page, 'l2-flowing');
  await page.waitForTimeout(3500);
  expect(await num(page, '.play.l2', 'data-distance')).toBeGreaterThan(atInhale);
  // The estuary layers follow the river: breathing out moves the world too.
  expect(await num(page, '#world', 'data-travel')).toBeGreaterThan(travelAtInhale);

  await expect(l2).toHaveAttribute('data-done', 'true', { timeout: 120_000 });
  await expect(page.locator('#l2-end')).toBeVisible();
  await expect(page.locator('#l2-again')).toBeFocused();
  await expect(page.locator('#l2-to-l1')).toBeVisible();
  await shot(page, 'l2-end');
  await endPanelHoldsAcrossLanguages(page, 'l2', 'Selekoh Kelip-Kelip');

  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
  await expect(page.locator('#app')).toHaveAttribute('data-ended', 'stopped');
  expect(cspErrors).toEqual([]);
  await app.close();
});
