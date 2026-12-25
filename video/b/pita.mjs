// Prepares one clip and its SDK tape for the variant-B film (my own recording, run through the SDK in file mode, replayed
// at 1x). The SDK ran slower than real time on the build host (0.47x, docs/MEASUREMENTS.md), so the tape's own `at`
// drifts minutes behind the clip. Here every event is placed on the clip's clock instead: at = lead + (ts - from).
// Events without ts (status) go just before the first data; the end follows the last. The clip is cut to the same
// span and cropped to "klip.potong" (chin to waist), so second s of klip.mp4 = second s of the replay.
//   node video/b/pita.mjs --tape tape.jsonl --clip clip.mov --out <folder> --papan <papan.json>
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { cropFilter, shownSize } from './papan.mjs';
import { retime } from './retime.mjs';

const { values: a } = parseArgs({ options: { tape: { type: 'string' }, clip: { type: 'string' }, out: { type: 'string' }, papan: { type: 'string' } } });
if (!a.tape || !a.clip || !a.out || !a.papan) {
  console.error('usage: node video/b/pita.mjs --tape <tape.jsonl> --clip <clip> --out <folder> --papan <papan.json>');
  process.exit(2);
}
const papan = JSON.parse(readFileSync(a.papan, 'utf8'));
const { dari: from, hingga: to } = papan.klip;
// Checked before anything is written: a wrong box must stop the run, not show more of me than chin to waist.
const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation', '-of', 'json', a.clip], { encoding: 'utf8' }));
const crop = cropFilter(papan.klip.potong, papan.klip.saiz, shownSize(probe.streams[0]));
const lead = papan.pita.lead_ms;

const events = readFileSync(a.tape, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const out = resolve(a.out);
mkdirSync(out, { recursive: true, mode: 0o700 });
const tape = retime(events, from, to, lead);
writeFileSync(join(out, 'pita.jsonl'), tape.map((e) => JSON.stringify(e)).join('\n') + '\n', { mode: 0o600 });

const ff = spawnSync('nice', ['-n', '10', 'ffmpeg', '-y', '-loglevel', 'error', '-threads', '2', '-ss', String(from), '-to', String(to), '-i', a.clip,
  '-vf', crop, '-an',
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', join(out, 'klip.mp4')], { stdio: 'inherit' });
if (ff.status !== 0) throw new Error('ffmpeg failed: ' + ff.status);
const data = tape.filter((e) => e.k === 'metrics');
const summary = { from, to, lead_ms: lead, events: tape.length, metrics: data.length, first_at: data[0]?.at, last_at: data.at(-1)?.at };
writeFileSync(join(out, 'pita.json'), JSON.stringify(summary, null, 1) + '\n');
console.log(JSON.stringify(summary));
