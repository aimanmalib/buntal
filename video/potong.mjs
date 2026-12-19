// Measures where the picture really changes in the take (screen to screen), so shot boundaries in video/index.tmpl are
// chosen from the video itself and not from marks.json (which drifts -0.6..+0.7 s from the picture).
//   node video/potong.mjs [take.mp4]          prints the cut list for filem.json "ambilan_potong"
//   node video/potong.mjs [take.mp4] --tulis  also writes it into video/filem.json
// A cut at c means the frame at c already shows the new screen. The take's own end is the last entry.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const take = args.find((a) => !a.startsWith('--')) ?? join(here, 'assets', 'take.mp4');
const filmPath = join(here, 'filem.json');
const film = JSON.parse(readFileSync(filmPath, 'utf8'));
const { skala, ambang } = film.potong_ukur;
// showinfo writes to stderr; the exit status is checked so a missing ffmpeg is not read as "no cuts".
const run = spawnSync(
  'ffmpeg',
  ['-hide_banner', '-nostats', '-threads', '2', '-i', take, '-vf', `scale=${skala}:-1,select='gt(scene,${ambang})',showinfo`, '-f', 'null', '-'],
  { encoding: 'utf8', maxBuffer: 64 << 20 },
);
if (run.status !== 0) throw new Error(`ffmpeg failed (${run.status ?? run.error}): ${String(run.stderr).slice(-400)}`);
const log = run.stderr;
const r1 = (s) => Math.round(s * 10) / 10;
const cuts = [...log.matchAll(/pts_time:([\d.]+)/g)].map((m) => r1(+m[1]));
const end = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', take], { encoding: 'utf8' });
const list = [...new Set([...cuts, Math.floor(end * 10) / 10])];
console.log(JSON.stringify(list));
if (args.includes('--tulis')) {
  const text = readFileSync(filmPath, 'utf8').replace(/"ambilan_potong": \[[^\]]*\]/, `"ambilan_potong": ${JSON.stringify(list).replace(/,/g, ', ')}`);
  writeFileSync(filmPath, text);
  console.log('video/filem.json: ambilan_potong written');
}
