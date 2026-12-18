import { _electron as electron, expect, test, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { withProfile } from './profile';

// Demo recorder in simulation (PRD 4.5, P3c): off by default, switched on from Consent; while a session runs the
// header shows REC and the dock shows the camera tile and the live strip; stopping writes a playable VP9 WebM named
// buntal-demo-<YYYYMMDD-HHMM>.webm and the session tape next to it. The dock never covers a button or the caption.
const root = resolve(__dirname, '..');
const shots = process.env.SHOTS_DIR;

async function shot(page: Page, name: string): Promise<void> {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `p3c-${name}.png`) });
}

async function breathe(page: Page, key: 'b' | 'c', times: number): Promise<void> {
  for (let i = 0; i < times; i++) {
    await page.keyboard.down(key);
    await page.waitForTimeout(2500);
    await page.keyboard.up(key);
    await page.waitForTimeout(3000);
  }
}

/** Visible buttons and captions that overlap the dock (should be none). */
const coveredByDock = (page: Page) =>
  page.evaluate(() => {
    const dock = document.getElementById('rec-dock');
    if (!dock || dock.hidden) return ['dock hidden'];
    const d = dock.getBoundingClientRect();
    const hit: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('#screen button, #screen .caption, #screen h2, #sim-hint, .bar button')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
      if (r.left < d.right && r.right > d.left && r.top < d.bottom && r.bottom > d.top) hit.push(el.id || el.className);
    }
    return hit;
  });

test('the demo recorder records the window and the tape while a session runs', async () => {
  test.setTimeout(240_000);
  const videoDir = mkdtempSync(join(tmpdir(), 'buntal-video-e2e-'));
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: 'sim', BUNTAL_ROUND_S: '20', BUNTAL_VIDEO_DIR: videoDir };
  delete env.SMARTSPECTRA_API_KEY;
  const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env) });
  try {
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('#start')).toBeFocused();
    await page.keyboard.press('Enter');

    // S1: off by default; Space on the switch arms it (the same saved setting as in Settings).
    const sw = page.locator('#consent-recorder');
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('#rec')).toBeHidden();
    await sw.focus();
    await page.keyboard.press('Space');
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await shot(page, 's1-consent-recorder');
    await page.locator('#consent-go').focus();
    await page.keyboard.press('Enter');

    // Recording: REC in the header. S2 Ready already shows the framing preview and the strip, so the dock waits.
    await expect(page.locator('#app')).toHaveAttribute('data-rec', 'on', { timeout: 15_000 });
    await expect(page.locator('#rec')).toBeVisible();
    await expect(page.locator('#rec')).toContainText('REC');
    await expect(page.locator('#rec-dock')).toBeHidden();
    await expect(page.locator('.ready .wave')).toBeVisible();
    await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 25_000 });
    await expect(page.locator('#rec-time')).not.toHaveText('0:00');
    await shot(page, 's2-ready-rec');
    await page.keyboard.press('Enter');

    // S3 on: the dock (no-camera tile in simulation, the live strip, the rate) takes the screen strip's place.
    await expect(page.locator('#app')).toHaveAttribute('data-screen', 'calib');
    await expect(page.locator('#rec-dock')).toBeVisible();
    await expect(page.locator('#rec-dock .rec-nocam')).toHaveText('No camera in this mode');
    await expect(page.locator('.calib .wave')).toBeHidden();
    await page.waitForTimeout(3000);
    await breathe(page, 'c', 4);
    await breathe(page, 'b', 4);
    await expect(page.locator('.calib')).toHaveAttribute('data-result', 'pass', { timeout: 15_000 });
    await expect(page.locator('#rec-rate')).toHaveText(/\d+ per minute/);
    expect(await coveredByDock(page)).toEqual([]);
    await shot(page, 's3-calib-rec');
    await page.setViewportSize({ width: 1024, height: 640 });
    await page.waitForTimeout(400);
    expect(await coveredByDock(page)).toEqual([]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('#calib-next').focus();
    await page.keyboard.press('Enter');

    // Level 1 with the dock where the level's strip was: the person (tile), the signal and the fish in one frame.
    await expect(page.locator('#app')).toHaveAttribute('data-screen', 'l1');
    await page.keyboard.down('b');
    await page.waitForTimeout(1800);
    expect(await coveredByDock(page)).toEqual([]);
    await shot(page, 's4-l1-rec');
    await page.keyboard.up('b');
    await page.setViewportSize({ width: 1024, height: 640 });
    await page.waitForTimeout(600);
    expect(await coveredByDock(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await shot(page, 's4-l1-rec-1024');
    await page.setViewportSize({ width: 1280, height: 800 });

    // Round over: the dock steps aside for the tide card; REC stays.
    await expect(page.locator('#l1-end')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#rec-dock')).toBeHidden();
    await expect(page.locator('#rec')).toBeVisible();

    // Esc stops the session and the take: the notice names the file, REC is gone.
    await page.keyboard.press('Escape');
    await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
    await expect(page.locator('#notice')).toContainText(/Saved buntal-demo-\d{8}-\d{4}\.webm/, { timeout: 15_000 });
    await expect(page.locator('#rec')).toBeHidden();
    await expect(page.locator('#rec-dock')).toBeHidden();
    await shot(page, 's0-saved');

    // Settings shows the same switch on.
    await page.locator('#open-settings').click();
    await expect(page.locator('#set-recorder')).toHaveAttribute('aria-checked', 'true');
    await page.locator('#set-recorder').scrollIntoViewIfNeeded();
    await shot(page, 's7-settings-recorder');
    await page.setViewportSize({ width: 1024, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  } finally {
    await app.close();
  }

  const files = readdirSync(videoDir).sort();
  expect(files).toHaveLength(2);
  const [jsonl, webm] = files;
  expect(webm).toMatch(/^buntal-demo-\d{8}-\d{4}\.webm$/);
  expect(jsonl).toBe(webm.replace(/\.webm$/, '.jsonl'));
  const bytes = readFileSync(join(videoDir, webm));
  expect(bytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3'); // EBML: a WebM file
  expect(bytes.length).toBeGreaterThan(20_000);
  const tape = readFileSync(join(videoDir, jsonl), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { k: string; source?: string });
  expect(tape[0]).toMatchObject({ k: 'header', source: 'sim' });
  expect(tape.filter((l) => l.k === 'metrics').length).toBeGreaterThan(50);

  // Playable: ffprobe reads a VP9 stream and counts its frames (skipped only where ffprobe is not installed).
  const probe = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,nb_read_frames', '-of', 'csv=p=0', join(videoDir, webm)], { encoding: 'utf8' });
  if (!probe.error) {
    expect(probe.status).toBe(0);
    const [codec, frames] = probe.stdout.trim().split(',');
    expect(codec).toBe('vp9');
    expect(Number(frames)).toBeGreaterThan(100);
  }
  rmSync(videoDir, { recursive: true, force: true });
});
