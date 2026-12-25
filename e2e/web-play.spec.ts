import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, resolve } from 'node:path';

// The committed page in docs/play, served the way GitHub Pages serves it: the docs folder under /buntal/.
const docs = resolve(__dirname, '..', 'docs');
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let server: Server;
let base = '';
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
    const file = path.startsWith('/buntal/') ? join(docs, path.slice('/buntal/'.length), path.endsWith('/') ? 'index.html' : '') : '';
    try {
      const data = readFileSync(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/buntal/play/`;
});
test.afterAll(() => server.close());

const shots = process.env.SHOTS_DIR;
// Playwright adds a style of its own while it takes a picture in WebKit, and the page's policy refuses it.
const WEBKIT_SHOT = /^Refused to apply a stylesheet/;
async function look(page: Page, name: string): Promise<void> {
  // On every screen: nothing sideways, the label up, and every control big enough for a thumb.
  const wide = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of [document.documentElement, document.body, ...document.querySelectorAll('#app, .screen, .end-panel:not([hidden]), .bar, .pad')]) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth) out.push(`${el.className || el.id || el.tagName} ${el.scrollWidth}>${el.clientWidth}`);
    }
    for (const el of document.querySelectorAll('.bar *, .pad *, .copy *, .hud *, .end-panel:not([hidden]) *')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.left < -1 || r.right > innerWidth + 1)) out.push(`${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return out;
  });
  expect(wide, name).toEqual([]);
  await expect(page.locator('#mode')).toBeVisible();
  await expect(page.locator('#mode')).toHaveText(/^Simula/);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('button, a')]
      .map((b) => ({ id: b.id || b.textContent, r: b.getBoundingClientRect(), v: getComputedStyle(b).visibility }))
      .filter((b) => b.r.width > 0 && b.v === 'visible' && (b.r.height < 43.5 || b.r.width < 43.5))
      .map((b) => `${b.id} ${Math.round(b.r.width)}x${Math.round(b.r.height)}`),
  );
  expect(small, name).toEqual([]);
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.waitForTimeout(600); // the end panel rises into place
  await page.screenshot({ path: join(shots, `jr9-${test.info().project.name}-${name}.png`) });
}

async function hold(page: Page, name: 'belly' | 'chest' | 'talk', ms: number): Promise<void> {
  const b = page.locator(`#pad-${name}`);
  const pointer = { pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true };
  await b.evaluate((el) => ((el as HTMLElement).setPointerCapture = () => undefined)); // a made-up pointer can't be captured
  await b.dispatchEvent('pointerdown', pointer);
  await expect(b).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(ms);
  await b.dispatchEvent('pointerup', pointer);
  await expect(b).toHaveAttribute('aria-pressed', 'false');
}
async function press(page: Page, selector: string): Promise<void> {
  const b = page.locator(selector);
  if (test.info().project.use.hasTouch) await b.tap();
  else await b.click();
}
async function toReady(page: Page, query = ''): Promise<string[]> {
  const bad: string[] = [];
  page.on('console', (m) => m.type() === 'error' && !(shots && WEBKIT_SHOT.test(m.text())) && bad.push(m.text()));
  page.on('pageerror', (e) => bad.push(String(e)));
  page.on('request', (r) => !r.url().startsWith(base) && !/^(data|blob):/.test(r.url()) && bad.push(`outside: ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url()}`));
  await page.goto(base + query);
  await expect(page.locator('#start')).toBeVisible();
  return bad;
}

test('calibration and a Belly round with the hold buttons, the label up on every screen', async ({ page }) => {
  test.setTimeout(150_000);
  const bad = await toReady(page, '?roundS=9');
  await look(page, 'welcome');
  await press(page, '#start');
  await expect(page.locator('#consent-title')).toBeInViewport();
  await look(page, 'consent');
  await press(page, '#consent-go');
  await expect(page.locator('#ready-title')).toBeInViewport();
  await look(page, 'ready');
  await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 30_000 });
  await press(page, '#ready-go');
  await expect(page.locator('.pad')).toBeVisible();
  await page.waitForTimeout(2500);
  for (const kind of ['chest', 'belly'] as const) {
    for (let i = 0; i < 4; i++) {
      await hold(page, kind, 1800);
      await page.waitForTimeout(2200);
    }
    if (kind === 'belly') continue;
    for (const part of ['#calib-title', '#calib-step', '.calib .wave', '#calib-redo']) await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
    await look(page, 'calib');
  }
  await expect(page.locator('.calib')).toHaveAttribute('data-result', 'pass', { timeout: 15_000 });
  await look(page, 'calib-pass');
  await press(page, '#calib-next');
  const l1 = page.locator('.play.l1');
  await expect(l1).toBeVisible();
  await page.waitForTimeout(1200);
  const down = hold(page, 'belly', 2500);
  await expect.poll(async () => Number(await l1.getAttribute('data-y')), { timeout: 6000 }).toBeGreaterThan(0.4);
  await look(page, 'level1');
  await down;
  await hold(page, 'talk', 1500);
  await expect(page.locator('#l1-end')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.pad')).toBeHidden();
  await look(page, 'level1-end');
  for (const part of ['#l1-end-title', '#l1-to-l2', '#l1-done']) await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
  expect(bad).toEqual([]);
});

test('a whole Firefly Bend round with the hold buttons, on the chest wave alone', async ({ page }) => {
  test.setTimeout(120_000);
  const bad = await toReady(page, '?roundS=14&simFault=belly-hidden');
  await press(page, '#start');
  await press(page, '#consent-go');
  await expect(page.locator('#ready-chest-only')).toBeVisible({ timeout: 40_000 });
  await look(page, 'ready-chest-only');
  await press(page, '#ready-chest-only');
  const l2 = page.locator('.play.l2');
  await expect(l2).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await hold(page, 'chest', 1800);
    await page.waitForTimeout(1300);
    if (i === 1) await look(page, 'level2');
    await page.waitForTimeout(1200);
  }
  expect(Number(await l2.getAttribute('data-distance'))).toBeGreaterThan(0.5);
  await expect(page.locator('#l2-end')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#l2-save')).toBeHidden(); // no card file on this page
  await look(page, 'level2-end');
  for (const part of ['#l2-end-title', '#l2-done']) await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
  await press(page, '#l2-done');
  await expect(page.locator('#app')).toHaveAttribute('data-screen', 'welcome');
  expect(bad).toEqual([]);
});

test('settings and Malay fit, also at 320 pixels, and offer no camera, key, file, log or recorder', async ({ page }) => {
  const bad = await toReady(page);
  if (test.info().project.name === 'web-iphone') await page.setViewportSize({ width: 320, height: 568 });
  await press(page, '#lang');
  await look(page, 'welcome-ms-narrow');
  await press(page, '#open-settings');
  await look(page, 'settings-ms-narrow');
  for (const id of ['set-camera', 'set-key-input', 'set-play-file', 'set-recorder', 'set-export-log']) await expect(page.locator(`#${id}`)).toHaveCount(0);
  await page.locator('#set-delete').scrollIntoViewIfNeeded();
  await press(page, '#set-delete');
  await look(page, 'delete-ms-narrow');
  await press(page, '#set-delete-yes');
  await expect(page.locator('#notice')).toHaveText('Settings deleted.');
  await press(page, '#lang');
  await press(page, '#set-back');
  await press(page, '#start');
  await expect(page.locator('#consent-recorder')).toHaveCount(0);
  await look(page, 'consent-ms-narrow');
  await press(page, '#consent-go');
  await look(page, 'ready-ms-narrow');
  await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 30_000 });
  await press(page, '#ready-go');
  await look(page, 'calib-ms-narrow');
  expect(bad).toEqual([]);
});

test('a held breath ends when the page loses focus, and Space holds a focused button', async ({ page }) => {
  await toReady(page);
  await press(page, '#start');
  await press(page, '#consent-go');
  await expect(page.locator('#ready-go')).toBeEnabled({ timeout: 30_000 });
  await press(page, '#ready-go');
  const belly = page.locator('#pad-belly');
  await belly.focus();
  await page.keyboard.down('Space');
  await expect(belly).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.up('Space');
  await expect(belly).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.down('c');
  await expect(page.locator('#pad-chest')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('#pad-chest')).toHaveAttribute('aria-pressed', 'false');
});
