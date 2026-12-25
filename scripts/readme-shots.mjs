// README pictures from the app as it is now: five screens in simulation plus the logo tile.
//   npm run build && xvfb-run -a node scripts/readme-shots.mjs [docs/media] [brand]
// The keyboard simulator plays both levels with the settings in config/readme-shots.json; nothing is drawn over the app.
// The logo is the app's own header mark (src/renderer/art.ts) on a tile in the app's night colour.
import { _electron as electron, chromium } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { logoSvg } from '../video/mark.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const media = resolve(process.argv[2] ?? 'docs/media');
const brand = resolve(process.argv[3] ?? 'brand');
const config = (name) => JSON.parse(readFileSync(join(root, 'config', name), 'utf8'));
const cfg = config('readme-shots.json');
const { packetMs } = config('game.json').sim;
for (const d of [media, brand]) mkdirSync(d, { recursive: true });

async function logo() {
  const svg = logoSvg(root, cfg.logo);
  writeFileSync(join(brand, 'logo.svg'), svg);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: cfg.logo.size, height: cfg.logo.size } });
    await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
    await page.screenshot({ path: join(brand, `logo-${cfg.logo.size}.png`), omitBackground: true });
  } finally {
    await browser.close();
  }
  console.log('wrote the logo');
}

async function screens() {
  const profile = mkdtempSync(join(tmpdir(), 'buntal-readme-'));
  const env = { ...process.env, BUNTAL_INPUT: 'sim', BUNTAL_ROUND_S: String(cfg.roundSeconds), BUNTAL_PROFILE_DIR: profile };
  delete env.SMARTSPECTRA_API_KEY;
  const app = await electron.launch({ args: [root, '--no-sandbox', '--password-store=basic'], cwd: root, env });
  try {
    const page = await app.firstWindow();
    await page.setViewportSize(cfg.view);
    const see = (selector) => page.locator(selector).waitFor({ timeout: cfg.waitMs });
    const { inMs, outMs } = cfg.breath;
    const save = async (name) => {
      await page.screenshot({ path: join(media, `${name}.jpg`), type: 'jpeg', quality: cfg.jpegQuality });
      console.log(`wrote ${name}.jpg`);
    };
    /** Waits in signal time, counted in simulator packets: on a busy machine the game runs slower than the clock. */
    const signal = async (ms) => {
      const packets = () => page.evaluate(() => Number(document.getElementById('app').dataset.metrics));
      const until = (await packets()) + Math.round(ms / packetMs);
      await page.waitForFunction((n) => Number(document.getElementById('app').dataset.metrics) >= n, until, { timeout: cfg.waitMs });
    };
    /** Holds a breath key; with a name, the picture is taken at the top of the breath in or `outShotMs` into the breath out. */
    const breathe = async (key, { top, out } = {}) => {
      await page.keyboard.down(key);
      await signal(inMs);
      if (top) await save(top);
      await page.keyboard.up(key);
      await signal(cfg.outShotMs);
      if (out) await save(out);
      await signal(outMs - cfg.outShotMs);
    };

    await see('#start:focus');
    await page.waitForTimeout(cfg.settleMs);
    await save('welcome');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await see('#ready-go:enabled');
    await page.keyboard.press('Enter');
    await see('#app[data-screen=calib]');
    await page.waitForTimeout(cfg.settleMs);
    // The app says which breath it wants next, so a breath it did not count is simply taken again.
    const phase = () => page.locator('.calib').getAttribute('data-phase');
    for (let i = 0, p; i < cfg.maxBreaths && (p = await phase()) !== 'done'; i++) await breathe(p === 'belly' ? 'b' : 'c');
    await see('.calib[data-result=pass]');
    await page.keyboard.press('Enter');

    await see('#app[data-screen=l1]');
    await breathe('b');
    await breathe('b', { top: 'belly' });
    await page.keyboard.down('c');
    await see('.l1 .fish[data-mood=hiccup]');
    await save('hiccup');
    await page.keyboard.up('c');
    await see('#l1-end');
    await page.locator('#l1-to-l2').press('Enter');

    await see('#app[data-screen=l2]');
    await breathe('b');
    await breathe('b');
    await breathe('b', { out: 'river' });
    for (let i = 0; i < cfg.maxBreaths && !(await page.locator('#l2-end').isVisible()); i++) await breathe('b');
    await see('#l2-end');
    await page.waitForTimeout(cfg.settleMs);
    await save('card');
  } finally {
    await app.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

await Promise.all([logo(), screens()]);
