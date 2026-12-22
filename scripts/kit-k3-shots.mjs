// Pictures for the recording-day note: where to save the Presage API key, taken from the real app in simulation.
//   npm run build && xvfb-run -a node scripts/kit-k3-shots.mjs docs/media
// The key typed here is a dummy in a throwaway profile; nothing is sent anywhere. Writes k3-settings.png,
// k3-key.png and k3-saved.png, each with a ring around the control to click.
import { _electron as electron } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? 'docs/media');
const VIEW = { width: 1280, height: 800 };
const CROP = { width: 640, height: 400 };
const RING_PAD = 6;
const PLACEHOLDER = 'x'.repeat(25); // the field shows dots, so only the length is visible
mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'buntal-kit-'));
const env = { ...process.env, BUNTAL_INPUT: 'sim', BUNTAL_PROFILE_DIR: profile };
delete env.SMARTSPECTRA_API_KEY;

/** Saves a crop of the window centred on `target`, with a ring drawn around it for the picture only. */
async function ringed(page, target, step) {
  const name = `k3-${step}.png`;
  await page.locator(target).scrollIntoViewIfNeeded();
  const b = await page.locator(target).boundingBox();
  await page.evaluate(([r, pad]) => {
    const d = document.createElement('div');
    d.id = 'kit-ring';
    d.style.cssText = `position:fixed;z-index:9999;pointer-events:none;border:4px solid #ff2f00;border-radius:12px;left:${r.x - pad}px;top:${r.y - pad}px;width:${r.width + 2 * pad}px;height:${r.height + 2 * pad}px;box-sizing:border-box`;
    document.body.append(d);
  }, [b, RING_PAD]);
  const within = (centre, size, max) => Math.round(Math.min(Math.max(centre - size / 2, 0), max - size));
  const clip = { x: within(b.x + b.width / 2, CROP.width, VIEW.width), y: within(b.y + b.height / 2, CROP.height, VIEW.height), ...CROP };
  await page.screenshot({ path: join(out, name), clip });
  await page.evaluate(() => document.getElementById('kit-ring')?.remove());
  console.log(`wrote ${name}`);
}

const app = await electron.launch({ args: [root, '--no-sandbox', '--password-store=basic'], cwd: root, env });
try {
  // Linux without a keyring: allow the plain backend for this throwaway profile, so the dummy key can be saved.
  await app.evaluate(({ safeStorage }) => safeStorage.setUsePlainTextEncryption?.(true));
  const page = await app.firstWindow();
  await page.setViewportSize(VIEW);
  await page.locator('#start').waitFor();
  await page.waitForTimeout(1500); // let the title settle
  await ringed(page, '#open-settings', 'settings');
  await page.locator('#open-settings').click();
  await page.locator('#set-key-input').fill(PLACEHOLDER);
  await ringed(page, '#set-key-input', 'key');
  await page.locator('#set-key-save').click();
  await page.getByText('A key is saved on this computer', { exact: false }).waitFor({ timeout: 5000 });
  await ringed(page, '#set-key-state', 'saved');
} finally {
  await app.close();
  rmSync(profile, { recursive: true, force: true });
}
