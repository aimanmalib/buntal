import { _electron as electron, expect, test } from '@playwright/test';
import { withProfile } from './profile';
import { resolve } from 'node:path';

const root = resolve(__dirname, '..');

async function launch(input: string) {
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: input };
  delete env.SMARTSPECTRA_API_KEY; // never a real key in tests
  return electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env) });
}

test('sim mode boots without SDK, key or camera and plays keyboard breaths', async () => {
  const app = await launch('sim');
  const page = await app.firstWindow();
  await expect(page.locator('#mode')).toHaveText('Simulation: keyboard-driven, no camera');
  await expect(page.locator('#start')).toBeFocused();
  await page.keyboard.press('Enter'); // Welcome -> Consent
  await page.keyboard.press('Enter'); // Consent -> Ready, the session starts
  await expect(page.locator('#app')).toHaveAttribute('data-source', 'sim');
  await expect(page.locator('#sim-hint')).toContainText('Hold B');
  await page.keyboard.down('b');
  await page.waitForTimeout(1200);
  await page.keyboard.up('b');
  await expect.poll(async () => Number(await page.locator('#app').getAttribute('data-metrics'))).toBeGreaterThan(3);
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-ended', 'stopped');
  await app.close();
});

test('tape mode without a tape says so instead of crashing', async () => {
  const app = await launch('tape');
  const page = await app.firstWindow();
  await expect(page.locator('#mode')).toHaveText('Replay of a recorded session');
  await page.locator('#start').click();
  await page.locator('#consent-go').click();
  await expect(page.locator('#ready-status')).toHaveText('No recording was chosen to replay.');
  await app.close();
});

test('tape mode replays a committed synthetic tape through the main process', async () => {
  const env: Record<string, string> = { ...(process.env as Record<string, string>), BUNTAL_INPUT: 'tape', BUNTAL_TAPE: resolve(root, 'fixtures', 'sim-belly.jsonl') };
  delete env.SMARTSPECTRA_API_KEY;
  const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env: withProfile(env) });
  const page = await app.firstWindow();
  await page.locator('#start').click();
  await page.locator('#consent-go').click();
  await expect.poll(async () => Number(await page.locator('#app').getAttribute('data-metrics')), { timeout: 10_000 }).toBeGreaterThan(5);
  await page.keyboard.press('Escape');
  await expect(page.locator('#app')).toHaveAttribute('data-ended', /stopped|complete/);
  await app.close();
});
