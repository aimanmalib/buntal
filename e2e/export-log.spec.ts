import { _electron as electron, expect, test } from '@playwright/test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Export log (PRD 4.1 S7, K2): hidden before any session, shown on Welcome after one, writes buntal-log-*.zip.
const root = resolve(__dirname, '..');

test('Export log appears after a session and saves a text-only zip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'buntal-log-e2e-'));
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: 'sim', BUNTAL_LOG_DIR: dir };
  delete env.SMARTSPECTRA_API_KEY;
  const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env });
  try {
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1024, height: 640 });
    await expect(page.locator('#start')).toBeFocused();
    await expect(page.locator('#export-log')).toBeHidden();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(page.locator('#app')).toHaveAttribute('data-screen', 'ready');
    await page.keyboard.down('b');
    await page.waitForTimeout(2500);
    await page.keyboard.up('b');
    await page.waitForTimeout(1500);
    await page.keyboard.press('Escape');
    await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
    const exportBtn = page.locator('#export-log');
    await expect(exportBtn).toBeVisible();
    await expect(exportBtn).toHaveText('Export log');
    await exportBtn.click();
    await expect(page.locator('#notice')).toContainText(/Saved buntal-log-\d{8}-\d{4}\.zip/);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    if (process.env.SHOTS_DIR) await page.screenshot({ path: join(process.env.SHOTS_DIR, 'p2d-export-log.png') });
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^buntal-log-\d{8}-\d{4}\.zip$/);
    const zip = readFileSync(join(dir, files[0]));
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(zip.includes(Buffer.from('summary.json'))).toBe(true);
    expect(zip.includes(Buffer.from('"metricsPackets"'))).toBe(true);
    expect(zip.includes(Buffer.from('\x89PNG', 'latin1'))).toBe(false);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
