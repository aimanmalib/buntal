// The real-signal segment of the fallback film: a few seconds of my own clip, chin to waist, beside the real app playing
// on the signals the SmartSpectra SDK read from it in file mode.
//   xvfb-run -a -s "-screen 0 1280x800x24" node video/nyata.mjs <clip> <tape.jsonl> <work-folder> <clip.json>
// clip.json lives outside this repo (the crop box describes a personal recording; see video/b/papan.mjs). Writes into
// video/assets/ (never committed): nyata-klip.mp4 and nyata-app.mp4, both on the clip's own clock (second s of either =
// second s of the clip), and nyata-gelombang.svg, the traces and talking samples of the same tape.
// Look at <work>/bingkai.png before using it: no mouth, no eyes, in any picture.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { colour } from './mark.mjs';
import { talkRuns, wavePaths } from './b/plan.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const args = process.argv.slice(2);
const keep = args.includes('--kekal'); // keep the take already in <work>: only cut and draw again
const [clip, tape, workArg, own] = args.filter((a) => a !== '--kekal');
if (!own) {
  console.error('usage: node video/nyata.mjs <clip> <tape.jsonl> <work-folder> <clip.json> [--kekal]');
  process.exit(2);
}
const work = resolve(workArg);
const conf = JSON.parse(readFileSync(join(here, 'nyata.json'), 'utf8'));
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
const ff = (...args) => run('nice', ['-n', '10', 'ffmpeg', '-y', '-loglevel', 'error', '-threads', '2', ...args]);

process.env.BUNTAL_TAPE = join(work, 'pita', 'pita.jsonl');
if (!keep) {
  run('npm', ['run', '--silent', 'build']); // dist/ is what gets recorded
  run('node', [join(here, 'b', 'papan.mjs'), work, own]);
  run('node', [join(here, 'b', 'pita.mjs'), '--tape', tape, '--clip', clip, '--out', join(work, 'pita'), '--papan', join(work, 'papan.json')]);
  run('node', [join(here, 'record.mjs'), join(work, 'take'), join(here, 'nyata.json')]);
}

const { lead_ms, from } = JSON.parse(readFileSync(join(work, 'pita', 'pita.json'), 'utf8'));
const { marks, sesi } = JSON.parse(readFileSync(join(work, 'take', 'marks.json'), 'utf8'));
const zero = sesi + lead_ms / 1000; // the take second that shows the clip's first frame
const { dari, tempoh, saat_gelombang } = conf.potongan;
if (marks[conf.siap] > zero + dari - 1) throw new Error(`the level opened at ${marks[conf.siap]} s, after the clip began at ${zero} s: raise pita.lead_ms in the clip file`);
if (marks.end < zero + dari + tempoh) throw new Error(`the recording ended at ${marks.end} s, inside the segment (to ${zero + dari + tempoh} s)`);

const out = join(here, 'assets');
mkdirSync(out, { recursive: true });
copyFileSync(join(work, 'pita', 'klip.mp4'), join(out, 'nyata-klip.mp4'));
ff('-ss', String(zero), '-i', join(work, 'take', 'take.mp4'), '-t', String(dari + tempoh + 0.2), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', join(out, 'nyata-app.mp4'));

const events = readFileSync(process.env.BUNTAL_TAPE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const { lebar, tinggi, gelombang, cakap } = conf.jalur;
const w = wavePaths(events, from, saat_gelombang, lebar, gelombang).forRange(dari, dari + tempoh);
const px = lebar / saat_gelombang;
const bars = talkRuns(events, from)
  .map(([a, b]) => [(a - dari + saat_gelombang) * px, (b - a) * px])
  .map(([x, len]) => `<rect x="${x.toFixed(1)}" y="${tinggi - cakap}" width="${len.toFixed(1)}" height="${cakap}"/>`)
  .join('');
writeFileSync(join(out, 'nyata-gelombang.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="${w.width}" height="${tinggi}" viewBox="0 0 ${w.width} ${tinggi}"><g fill="none" stroke-linejoin="round"><path d="${w.upper}" stroke="${colour(root, '--cream')}" stroke-width="3"/><path d="${w.lower}" stroke="${colour(root, '--amber')}" stroke-width="4"/></g><g fill="${colour(root, '--cream')}">${bars}</g></svg>\n`);
ff('-ss', String(dari), '-t', String(tempoh), '-i', join(out, 'nyata-klip.mp4'), '-vf', `fps=${conf.imbas.fps},scale=400:-2,tile=${conf.imbas.lajur}x${Math.ceil((tempoh * conf.imbas.fps) / conf.imbas.lajur)}`, '-frames:v', '1', join(work, 'bingkai.png'));
console.log(JSON.stringify({ zero, marks, strip: w.width, scroll: [0, -Math.round(tempoh * px * 100) / 100], sheet: join(work, 'bingkai.png') }));
