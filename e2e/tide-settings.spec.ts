import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { profileDir, withProfile } from './profile';

// S7 Settings and data and S6 Tide card in simulation, keyboard first (PRD 4.1, 4.6, P3b): settings persist across
// launches, high contrast and reduced motion apply at once, a round ends on a tide card that saves PNG + JSON, Done
// turns the camera off, Export log writes a text-only zip, and Delete everything resets settings.
const root = resolve(__dirname, '..');
const shots = process.env.SHOTS_DIR;

async function shot(page: Page, name: string): Promise<void> {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `p3b-${name}.png`) });
}

async function breathe(page: Page, key: 'b' | 'c', times: number): Promise<void> {
  for (let i = 0; i < times; i++) {
    await page.keyboard.down(key);
    await page.waitForTimeout(2500);
    await page.keyboard.up(key);
    await page.waitForTimeout(3000);
  }
}

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('settings persist and apply; a round ends on a tide card that saves; export and delete work', async () => {
  test.setTimeout(240_000);
  const logDir = mkdtempSync(join(tmpdir(), 'buntal-log-e2e-'));
  const cardDir = mkdtempSync(join(tmpdir(), 'buntal-card-e2e-'));
  const profile = profileDir();
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: 'sim', BUNTAL_ROUND_S: '15', BUNTAL_LOG_DIR: logDir, BUNTAL_CARD_DIR: cardDir };
  delete env.SMARTSPECTRA_API_KEY;
  const launch = () => electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env, profile) });
  let app: ElectronApplication = await launch();
  try {
    let page = await app.firstWindow();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('#start')).toBeFocused();

    // Welcome -> Settings with the keyboard (in simulation "Try without a camera" is hidden, so it is the next stop).
    await page.keyboard.press('Tab');
    await expect(page.locator('#open-settings')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#app')).toHaveAttribute('data-screen', 'settings');
    await expect(page.locator('#set-back')).toBeFocused();
    await expect(page.locator('#set-telemetry')).toHaveText('Telemetry: off (fixed in code)');
    await expect(page.locator('#set-export-log')).toBeDisabled();
    await expect(page.locator('#set-key-state')).toHaveText(/No key yet/);
    await shot(page, 's7-settings');

    // High contrast and reduced motion apply at once; Malay from the language buttons.
    const contrast = page.locator('#set-highContrast');
    await contrast.focus();
    await page.keyboard.press('Space');
    await expect(contrast).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
    await page.locator('#set-reducedMotion').press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
    const held = await page.locator('#world').getAttribute('data-travel');
    await page.waitForTimeout(1200);
    await expect(page.locator('#world')).toHaveAttribute('data-travel', held ?? '');
    await page.locator('#set-lang-ms').press('Enter');
    await expect(page.locator('#settings-title')).toHaveText('Tetapan dan data');
    await expect(page.locator('#set-lang-ms')).toHaveAttribute('aria-pressed', 'true');
    await shot(page, 's7-settings-ms-contrast');
    await page.setViewportSize({ width: 1024, height: 640 });
    await page.waitForTimeout(200);
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    await shot(page, 's7-settings-1024');

    // Saved on this computer: a new launch with the same profile comes back the same.
    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ms');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
    await page.locator('#lang').press('Enter');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    // One short Level 1 round in simulation.
    await page.locator('#start').press('Enter');
    await page.keyboard.press('Enter');
    await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 25_000 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(3000);
    await breathe(page, 'c', 4);
    await breathe(page, 'b', 4);
    await expect(page.locator('.calib')).toHaveAttribute('data-result', 'pass', { timeout: 15_000 });
    await page.keyboard.press('Enter');
    await expect(page.locator('#app')).toHaveAttribute('data-screen', 'l1');
    await breathe(page, 'b', 2);
    await expect(page.locator('.play.l1')).toHaveAttribute('data-done', 'true', { timeout: 30_000 });

    // S6 tide card: three lines, the chart, Save card writes PNG + JSON, nothing else.
    await expect(page.locator('#l1-end')).toBeVisible();
    await expect(page.locator('#l1-to-l2')).toBeFocused();
    const lines = page.locator('#l1-tide-lines li');
    await expect(lines).toHaveCount(3);
    await expect(lines.nth(0)).toHaveText(/^Plankton: \d+$/);
    await expect(lines.nth(1)).toHaveText(/^Belly breaths: \d+ of \d+$/);
    await expect(lines.nth(2)).toHaveText(/^Breathing rate: (\d+ breaths a minute at the start, \d+ at the end|Not enough stable readings)$/);
    const card = JSON.parse((await page.locator('#l1-end .tide').getAttribute('data-card')) ?? '{}');
    expect(card.points).toBeGreaterThan(10);
    await expect(page.locator('#l1-save-status')).toHaveText('Nothing is kept unless you press Save card.');
    await expect(page.locator('#l1-end .wave-tag.chest')).toHaveText('chest');
    await expect(page.locator('#l1-end .wave-tag.belly')).toHaveText('belly');
    await shot(page, 's6-tide-card-contrast');
    await page.locator('#l1-save').press('Enter');
    await expect(page.locator('#l1-save-status')).toHaveText(/^Saved buntal-card-\d{8}-\d{4}\.png and its JSON file\.$/);
    const saved = readdirSync(cardDir).sort();
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatch(/^buntal-card-\d{8}-\d{4}\.json$/);
    expect(saved[1]).toMatch(/^buntal-card-\d{8}-\d{4}\.png$/);
    expect(readFileSync(join(cardDir, saved[1])).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    const json = JSON.parse(readFileSync(join(cardDir, saved[0]), 'utf8'));
    expect(json).toMatchObject({ schema: 1, level: 'l1' });
    expect(json.chart.chest.length).toBe(card.points);
    if (shots) {
      mkdirSync(shots, { recursive: true });
      // The saved PNG itself, for the reviewer.
      copyFileSync(join(cardDir, saved[1]), join(shots, 'p3b-saved-card.png'));
    }
    // The card at the smallest window: no sideways scroll, all of it reachable.
    await page.setViewportSize({ width: 1024, height: 640 });
    await page.waitForTimeout(200);
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    await shot(page, 's6-tide-card-1024');
    await page.setViewportSize({ width: 1280, height: 800 });

    // Done ends the session: camera off, back to Welcome.
    await page.locator('#l1-done').press('Enter');
    await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
    await expect(page.locator('#app')).toHaveAttribute('data-ended', 'stopped');
    await expect(page.locator('#notice')).toHaveText('Stopped. The camera is off.');

    // Export log from Settings: a text-only zip.
    await page.locator('#open-settings').press('Enter');
    await expect(page.locator('#set-export-log')).toBeEnabled();
    await page.locator('#set-export-log').press('Enter');
    await expect(page.locator('#notice')).toContainText(/Saved buntal-log-\d{8}-\d{4}\.zip/);
    const logs = readdirSync(logDir);
    expect(logs).toHaveLength(1);
    const zip = readFileSync(join(logDir, logs[0]));
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(zip.includes(Buffer.from('"metricsPackets"'))).toBe(true);
    expect(zip.includes(Buffer.from('\x89PNG', 'latin1'))).toBe(false);

    // Delete everything asks first, then resets settings to defaults.
    await page.locator('#set-delete').press('Enter');
    await expect(page.locator('#set-delete-confirm')).toBeVisible();
    await expect(page.locator('#set-delete-no')).toBeFocused();
    await shot(page, 's7-delete-confirm');
    await page.locator('#set-delete-yes').press('Enter');
    await expect(page.locator('#notice')).toHaveText('Settings and saved key deleted.');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', '');
    await expect(page.locator('html')).toHaveAttribute('data-motion', '');
    await expect(page.locator('#set-highContrast')).toHaveAttribute('aria-checked', 'false');
    await shot(page, 's7-settings-default');
    await page.keyboard.press('Escape');
    await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
  } finally {
    await app.close();
    rmSync(logDir, { recursive: true, force: true });
    rmSync(cardDir, { recursive: true, force: true });
  }
});
