// Cover picture for the DEV post: the real welcome screen, framed at the post's cover size.
//   npm run build && xvfb-run -a node scripts/cover.mjs docs/media/cover.png
// Only controls and small print are hidden and the title is set larger; the fish, estuary, name and tagline are the app's own.
import { _electron as electron } from '@playwright/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? 'docs/media/cover.png');
const SIZE = { width: 1000, height: 420 }; // DEV cover ratio
const SETTLE_MS = 1500;
const FRAMING = `
  .bar, .sim-hint, .sound-caption, .welcome .actions, .welcome #open-settings, .welcome .fineprint, .welcome .notice { display: none !important; }
  .welcome .wordmark { font-size: 128px; }
  .welcome .lede { font-size: 28px; line-height: 1.25; max-width: none; text-wrap: balance; }
  html, body, main { overflow: hidden !important; scrollbar-width: none !important; }
`;
const profile = mkdtempSync(join(tmpdir(), 'buntal-cover-'));
const env = { ...process.env, BUNTAL_INPUT: 'sim', BUNTAL_PROFILE_DIR: profile };
delete env.SMARTSPECTRA_API_KEY;

const app = await electron.launch({ args: [root, '--no-sandbox', '--password-store=basic', '--force-device-scale-factor=1'], cwd: root, env });
try {
  const page = await app.firstWindow();
  await page.locator('#start').waitFor();
  const win = await app.browserWindow(page);
  await win.evaluate((w, s) => {
    w.setMinimumSize(1, 1);
    w.setContentSize(s.width, s.height);
  }, SIZE);
  await win.evaluate((w, css) => w.webContents.insertCSS(css), FRAMING);
  await page.waitForTimeout(SETTLE_MS); // let the resized estuary draw
  const png = await win.evaluate(async (w) => (await w.webContents.capturePage()).toPNG().toString('base64'));
  const file = Buffer.from(png, 'base64');
  const got = { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
  if (got.width !== SIZE.width || got.height !== SIZE.height) throw new Error(`cover is ${got.width}x${got.height}, expected ${SIZE.width}x${SIZE.height}`);
  writeFileSync(out, file);
  console.log(`wrote ${out} ${got.width}x${got.height}`);
} finally {
  await app.close();
  rmSync(profile, { recursive: true, force: true });
}
