// Checks every cut of the rendered film before it ships (D25):
//   1. a contact sheet per cut: frames at cue-0.05, +0.03, +0.17, +0.33, +0.5 s (look at them yourself);
//   2. the app window's mean luma (YAVG) on every frame from cue-0.05 to cue+0.5 stays between its two ends, give or
//      take semak_potong.luma_lebih (a jump like 24 -> 49 -> 23 means a wrong screen flashed in);
//   3. no frame of the whole film has a window darker than semak_potong.gelap (a dip to black).
//   node video/semak-potong.mjs [film.mp4] [sheet-folder]     exit 1 when 2 or 3 fails
// Cues are read from the generated video/index.html (the crossfade list), so they always match the render.
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const film = process.argv[2] ?? join(here, 'demo.mp4');
const sheets = process.argv[3] ?? join(here, 'out', 'potong');
const conf = JSON.parse(readFileSync(join(here, 'filem.json'), 'utf8')).semak_potong;
const html = readFileSync(join(here, 'index.html'), 'utf8');
const list = /\[(\["#[\w-]+", [\d.]+\](?:, \["#[\w-]+", [\d.]+\])*)\]\.forEach/.exec(html)?.[1];
if (!list) throw new Error('crossfade list not found in video/index.html: run the video kit first');
const cues = [...list.matchAll(/\["#([\w-]+)", ([\d.]+)\]/g)].map((m) => ({ id: m[1], at: +m[2] }));
const [cx, cy, cw, ch] = conf.tetingkap; // the app window inside the 1920 x 1080 frame

const ff = (args) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-threads', '2', ...args], { encoding: 'utf8', maxBuffer: 256 << 20 });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${String(r.stderr).slice(-400)}`);
  return r.stderr;
};
const lumas = (log) => [...log.matchAll(/pts_time:([\d.]+)[\s\S]*?lavfi\.signalstats\.YAVG=([\d.]+)/g)].map((m) => ({ t: +m[1], y: +m[2] }));
const statsVf = `crop=${cw}:${ch}:${cx}:${cy},scale=368:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG`;

const work = mkdtempSync(join(tmpdir(), 'semak-potong-'));
const fails = [];
try {
  // 1. contact sheet frames, in cue order, five per cue
  let n = 0;
  for (const c of cues) {
    for (const d of conf.bingkai) {
      ff(['-ss', String(Math.max(0, c.at + d)), '-i', film, '-frames:v', '1', '-vf', 'scale=384:-2', join(work, `f_${String(n++).padStart(3, '0')}.png`)]);
    }
  }
  mkdirSync(sheets, { recursive: true });
  const rows = conf.baris_helaian;
  ff(['-y', '-i', join(work, 'f_%03d.png'), '-vf', `tile=${conf.bingkai.length}x${rows}:padding=4:color=white`, join(sheets, 'j2-potong-%d.png')]);

  // The whole film's luma is read once; the cut check and the dark check share it.
  const all = lumas(ff(['-i', film, '-vf', statsVf, '-f', 'null', '-']));

  // 2. luma across each cut
  for (const c of cues) {
    const from = c.at + conf.bingkai[0];
    const span = conf.bingkai[conf.bingkai.length - 1] - conf.bingkai[0];
    const ys = all.filter((v) => v.t >= from - 1e-3 && v.t <= from + span + 0.01);
    if (ys.length < 10) throw new Error(`${c.id}: only ${ys.length} frames around ${c.at} s, is this the right film?`);
    const a = ys[0].y, b = ys[ys.length - 1].y;
    const lo = Math.min(a, b) - conf.luma_lebih, hi = Math.max(a, b) + conf.luma_lebih;
    const out = ys.filter((v) => v.y < lo || v.y > hi);
    const line = `${c.id} @ ${c.at}: ${ys.length} frames, ends ${a.toFixed(1)} -> ${b.toFixed(1)}, range ${Math.min(...ys.map((v) => v.y)).toFixed(1)}..${Math.max(...ys.map((v) => v.y)).toFixed(1)}`;
    console.log(`${out.length ? 'FAIL' : 'ok  '} ${line}`);
    if (out.length) fails.push(`${line}; outside [${lo.toFixed(1)}, ${hi.toFixed(1)}] at ${out.map((v) => v.t.toFixed(2)).join(', ')}`);
  }

  // 3. dark frames over the whole film
  const dark = all.filter((v) => v.y < conf.gelap);
  const min = all.reduce((m, v) => (v.y < m.y ? v : m), all[0]);
  console.log(`whole film: ${all.length} frames, darkest window ${min.y.toFixed(1)} at ${min.t.toFixed(2)} s, dark (< ${conf.gelap}): ${dark.length}`);
  if (dark.length) fails.push(`dark frames at ${dark.slice(0, 10).map((v) => v.t.toFixed(2)).join(', ')}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(`cuts: ${cues.length}, sheets in ${sheets}`);
if (fails.length) {
  console.error(fails.join('\n'));
  process.exit(1);
}
