// Runs the LIVE camera path end to end without a person at the machine: the real app in live mode, with a recorded clip
// as Chromium's fake camera. The script clicks through consent, Ready, calibration and one round, then uses Export log.
// It is a path test, not a webcam session: say so wherever its numbers appear. Spends SDK credit: one run per call.
// Usage: node scripts/live-fake-camera.mjs --video clip.mp4 --out <new folder> [--key-file path/.env] [--size 406x720]
//          [--scale 1] [--camera-s 90] [--round-s 30] [--max-s 300]
// --scale 0.75 shrinks the picture inside a plain border. Needs ffmpeg, unzip, `npm run build`, and a display (xvfb-run).
// The API key comes from SMARTSPECTRA_API_KEY or from that line in --key-file. It is never printed or written.
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadTs, repoRoot } from './lib/load-ts.mjs';

const { values: a } = parseArgs({
  options: {
    video: { type: 'string' }, out: { type: 'string' }, 'key-file': { type: 'string' }, size: { type: 'string', default: '406x720' },
    scale: { type: 'string', default: '1' }, 'camera-s': { type: 'string', default: '90' }, 'round-s': { type: 'string', default: '30' },
    'max-s': { type: 'string', default: '300' },
  },
});
const size = /^(\d+)x(\d+)$/.exec(a.size);
if (!a.video || !a.out || !size) {
  console.error('usage: node scripts/live-fake-camera.mjs --video <clip> --out <new folder> [--key-file .env] [--size WxH] [--scale 0.75]');
  process.exit(2);
}
const { readEnvValue } = await loadTs('src/input/sdk-options.ts');
const { cameraFilter, summarizeLive } = await loadTs('src/core/live-report.ts');
const cfg = JSON.parse(readFileSync(join(repoRoot, 'config', 'game.json'), 'utf8'));
const keyName = cfg.sdk.apiKeyEnvVar;
const apiKey = process.env[keyName] || (a['key-file'] ? readEnvValue(readFileSync(a['key-file'], 'utf8'), keyName) : undefined);
if (!apiKey) {
  console.error(`no API key: set ${keyName} or pass --key-file`);
  process.exit(2);
}

process.umask(0o077);
mkdirSync(a.out); // a new folder on purpose: a second run never overwrites the first
const work = mkdtempSync(join(tmpdir(), 'buntal-live-'));
const camera = join(work, 'camera.mjpeg');
const filter = cameraFilter(Number(size[1]), Number(size[2]), Number(a.scale), cfg.live.camera.fps);
execFileSync('ffmpeg', ['-v', 'error', '-stream_loop', '-1', '-i', a.video, '-t', a['camera-s'], '-an', '-vf', filter, '-c:v', 'mjpeg', '-q:v', '3', '-f', 'mjpeg', camera]);

const env = {
  ...process.env, [keyName]: apiKey, BUNTAL_INPUT: 'live', [cfg.input.roundSecondsEnvVar]: a['round-s'],
  [cfg.log.dirEnvVar]: a.out, [cfg.prefs.profileDirEnvVar]: join(work, 'profile'),
};
const app = await electron.launch({
  // No GPU here: software drawing is far cheaper than an emulated one, and leaves the processor to the SDK.
  args: ['--disable-gpu', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${camera}`, repoRoot, '--no-sandbox'],
  cwd: repoRoot, env,
});
const sdkLog = [];
app.process().stderr?.on('data', (d) => sdkLog.push(String(d)));
const t0 = Date.now();
const steps = [];
try {
  const page = await app.firstWindow();
  page.on('console', (m) => sdkLog.push(`[renderer] ${m.text()}\n`));
  await page.setViewportSize({ width: 1024, height: 640 });
  // Reduced motion for the same reason; it changes no signal and no rule of play.
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ reducedMotion: true })), cfg.prefs.storageName);
  await page.reload();
  await page.locator('#start').click();
  await page.locator('#consent-go').click();
  let last = '';
  let camInfo = null;
  let stop = '';
  while (!stop) {
    const s = await page.evaluate(() => {
      const shown = (id) => {
        const e = document.getElementById(id);
        return !!e && !e.hidden && !e.disabled;
      };
      const d = document.getElementById('app').dataset;
      const play = document.querySelector('.play')?.dataset ?? {};
      const v = document.querySelector('.preview-video');
      const q = v?.getVideoPlaybackQuality?.();
      return {
        screen: d.screen, ended: d.ended ?? '', status: document.getElementById('ready-status')?.textContent ?? '',
        check: shown('ready-check') ? document.getElementById('ready-check').textContent : '',
        step: document.getElementById('calib-step')?.textContent ?? '', result: document.querySelector('.calib')?.dataset.result ?? '',
        pause: play.pause ?? '', halt: play.halt ?? '', done: play.done === 'true',
        go: shown('ready-go'), chestOnly: shown('ready-chest-only'), anyway: shown('ready-anyway'), next: shown('calib-next'),
        cam: v?.srcObject ? { ...v.srcObject.getVideoTracks()[0].getSettings(), frames: q?.totalVideoFrames ?? 0 } : null,
      };
    });
    const at = Math.round((Date.now() - t0) / 100) / 10;
    if (s.cam) {
      const { width, height, frameRate, frames } = s.cam;
      camInfo = { width, height, frameRate, from: camInfo?.from ?? { at, frames }, to: { at, frames } };
    }
    const { cam: _cam, ...rest } = s;
    const now = JSON.stringify(rest);
    if (now !== last) {
      last = now;
      steps.push({ at, ...rest });
      await page.screenshot({ path: join(a.out, `${String(steps.length).padStart(3, '0')}-${s.screen}.png`) }).catch(() => undefined);
    }
    if (s.done) stop = 'round finished';
    else if (s.ended || s.halt) stop = `input ended: ${s.ended || s.halt}`;
    else if (at > Number(a['max-s'])) stop = 'time limit';
    else if (s.screen === 'ready' && s.anyway) await page.locator('#ready-anyway').click();
    else if (s.screen === 'ready' && s.chestOnly) await page.locator('#ready-chest-only').click();
    else if (s.screen === 'ready' && s.go) await page.locator('#ready-go').click();
    else if (s.screen === 'calib' && s.next) await page.locator('#calib-next').click();
    if (!stop) await page.waitForTimeout(500);
  }
  if (steps.at(-1).ended === '' && !camInfo) throw new Error(`the camera never opened: ${stop}`);
  if ((await page.locator('#app').getAttribute('data-screen')) !== 'welcome') await page.keyboard.press('Escape');
  await page.locator('#open-settings').click();
  await page.locator('#set-export-log').click();
  await page.locator('#notice').filter({ hasText: cfg.log.filePrefix }).waitFor({ timeout: 30_000 });
  const zip = readdirSync(a.out).find((f) => f.endsWith('.zip'));
  if (!zip) throw new Error('no log was exported');
  execFileSync('unzip', ['-q', '-o', join(a.out, zip), '-d', join(a.out, 'log')]);
  const tape = readdirSync(join(a.out, 'log'), { recursive: true }).map(String).filter((f) => f.endsWith('.jsonl')).sort().pop();
  const report = { stop, camera: camInfo, ...summarizeLive(readFileSync(join(a.out, 'log', tape), 'utf8')) };
  writeFileSync(join(a.out, 'report.json'), JSON.stringify({ ...report, steps }, null, 1));
  console.log(JSON.stringify(report, null, 1));
} finally {
  writeFileSync(join(a.out, 'sdk.log'), sdkLog.join('').replaceAll(apiKey, '[key]'));
  writeFileSync(join(a.out, 'steps.json'), JSON.stringify(steps, null, 1));
  await app.close().catch(() => undefined);
  rmSync(work, { recursive: true, force: true });
}
for (const f of readdirSync(a.out)) if (!f.startsWith('log')) chmodSync(join(a.out, f), 0o600);
