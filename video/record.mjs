// Records one take of Buntal for a demo film: the real app driven from the keyboard by a take file (default
// video/take.json, the simulated fallback take; video/b/take.json replays a clip's SDK tape, BUNTAL_TAPE), captured from
// the X display at normal speed. Writes <out>/take.mp4, <out>/marks.json (second of each named moment, and `sesi`: the
// second in take.mp4 where the session's clock started, from the first frame's wall clock) and one still per mark.
// Run under Xvfb with a screen the size of the take file's screen:
//   xvfb-run -a -s "-screen 0 1280x800x24" node video/record.mjs <out-folder> [take.json]
import { _electron as electron } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const out = resolve(process.argv[2] ?? join(root, 'video', 'work', 'take'));
const take = JSON.parse(readFileSync(resolve(process.argv[3] ?? join(here, 'take.json')), 'utf8'));
const { width, height, fps } = take.screen;
if (!process.env.DISPLAY) throw new Error('No DISPLAY: run under xvfb-run with a ' + width + 'x' + height + ' screen');
mkdirSync(out, { recursive: true });

const scratch = mkdtempSync(join(tmpdir(), 'buntal-take-'));
const env = { ...process.env, ...take.env, BUNTAL_PROFILE_DIR: join(scratch, 'profile'), BUNTAL_VIDEO_DIR: join(scratch, 'videos') };
delete env.SMARTSPECTRA_API_KEY;

const app = await electron.launch({ args: [root, '--no-sandbox'], cwd: root, env });
const page = await app.firstWindow();
// The window fills the screen exactly, so the capture is the app and nothing else.
await app.evaluate(({ BrowserWindow }, b) => BrowserWindow.getAllWindows()[0].setBounds(b), { x: 0, y: 0, width, height });
// The session clock: the wall time of the first input event main sends, minus that event's own `at`.
await app.evaluate(({ BrowserWindow }) => {
  const wc = BrowserWindow.getAllWindows()[0].webContents;
  const send = wc.send.bind(wc);
  globalThis.__sesi = null;
  wc.send = (ch, ...args) => {
    if (globalThis.__sesi === null && ch === 'buntal:source:event' && typeof args[0]?.at === 'number') globalThis.__sesi = Date.now() - args[0].at;
    return send(ch, ...args);
  };
});

const ff = spawn('nice', ['-n', '10', 'ffmpeg', '-y', '-loglevel', 'info', '-nostats', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', String(fps),
  '-video_size', `${width}x${height}`, '-i', process.env.DISPLAY, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14',
  '-threads', '2', '-pix_fmt', 'yuv420p', join(out, 'take.mp4')], { stdio: ['pipe', 'inherit', 'pipe'] });
// x11grab stamps frames with the wall clock; "start: <s>" is the first frame's, which is second 0 of take.mp4.
let ffLog = '';
ff.stderr.on('data', (d) => { ffLog += d; });
const t0 = Date.now();
const marks = {};
const sleep = (ms) => page.waitForTimeout(ms);

try {
  for (const s of take.steps) {
    if (s.mark) {
      marks[s.mark] = Math.round((Date.now() - t0) / 100) / 10;
      await page.screenshot({ path: join(out, `${s.mark}.png`) });
    } else if (s.wait) await sleep(s.wait);
    else if (s.press) await page.keyboard.press(s.press);
    else if (s.focus) await page.locator(s.focus).focus();
    else if (s.until) {
      // soft: the take goes on when the screen never comes (a tape that ends before the round does).
      const seen = page.locator(s.until).first().waitFor({ state: 'attached', timeout: s.ms });
      if (s.soft) await seen.catch(() => console.log('soft until passed: ' + s.until));
      else await seen;
    }
    else if (s.hold) {
      for (let i = 0; i < s.times; i++) {
        await page.keyboard.down(s.hold);
        await sleep(s.inMs);
        await page.keyboard.up(s.hold);
        await sleep(s.outMs);
      }
    } else throw new Error('Unknown step ' + JSON.stringify(s));
  }
  const facts = await page.evaluate(() => ({ screen: document.getElementById('app')?.dataset.screen }));
  const sesiMs = await app.evaluate(() => globalThis.__sesi);
  const start = Number(/start: ([\d.]+)/.exec(ffLog)?.[1]);
  const sesi = sesiMs && start ? Math.round((sesiMs / 1000 - start) * 1000) / 1000 : null;
  writeFileSync(join(out, 'marks.json'), JSON.stringify({ fps, width, height, marks, sesi, last: facts }, null, 1) + '\n');
} finally {
  ff.stdin.write('q');
  await new Promise((r) => ff.on('close', r));
  if (ff.exitCode) console.error(ffLog.slice(-600));
  await app.close().catch(() => {});
  rmSync(scratch, { recursive: true, force: true });
}
console.log(JSON.stringify(marks));
