// Cuts the short GIF for the post out of the finished variant-B film: papan.json "gif" names the shot and the seconds.
//   node video/b/gif.mjs <work-folder>     reads papan.json, stage/plan.json and film.mp4, writes hook.gif
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const work = process.argv[2];
const read = (p) => JSON.parse(readFileSync(join(work, p), 'utf8'));
const { gif } = read('papan.json');
const { shots } = read('stage/plan.json');
const s = shots.find((x) => x.id === gif.syot);
if (!s) throw new Error(`gif: shot ${gif.syot} is not in this film`);
const from = s.start + gif.lepas;
if (gif.lepas + gif.tempoh > s.dur) throw new Error(`gif: shot ${gif.syot} is only ${s.dur} s long`);
const vf = `fps=${gif.fps},scale=${gif.lebar}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=${gif.warna}[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`;
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-threads', '2', '-ss', String(from), '-t', String(gif.tempoh), '-i', join(work, 'film.mp4'), '-vf', vf, join(work, 'hook.gif')], { stdio: 'inherit' });
if (r.status !== 0) throw new Error('ffmpeg failed: ' + r.status);
console.log(`${join(work, 'hook.gif')}: ${gif.tempoh} s from ${from} s`);
