// Builds the variant-B film's stage: a copy of the repo (theme files for pakej) whose video/ holds index.tmpl with the
// shots and waves filled in, filem.json, skrip.json and the assets. Inputs: a take folder (video/record.mjs with
// video/b/take.json: take.mp4, marks.json with `sesi`) and a pita folder (video/b/pita.mjs: pita.jsonl, klip.mp4).
// Exit 3 = the take lags behind its marks and has to be recorded again.
//   node video/b/bina.mjs --take <folder> --pita <folder> --stage <folder> --papan <papan.json>
// Shot edges keep potong_jarak clear of every real screen change in take.mp4 (video/potong.mjs), moved inward if not.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { markSvg } from '../mark.mjs';
import { cardHtml } from './cards.mjs';
import { lateMarks, planShots, planVoices, wavePaths } from './plan.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const { values: a } = parseArgs({ options: { take: { type: 'string' }, pita: { type: 'string' }, stage: { type: 'string' }, papan: { type: 'string' } } });
if (!a.take || !a.pita || !a.stage || !a.papan) {
  console.error('usage: node video/b/bina.mjs --take <folder> --pita <folder> --stage <folder> --papan <papan.json>');
  process.exit(2);
}
const papan = JSON.parse(readFileSync(a.papan, 'utf8'));
const marks = JSON.parse(readFileSync(join(a.take, 'marks.json'), 'utf8'));
if (typeof marks.sesi !== 'number') throw new Error('marks.json has no sesi: record the take with video/record.mjs <out> video/b/take.json');
const takeMp4 = join(a.take, 'take.mp4');
// Measured once per take and kept beside it (cuts.json, measured again when take.mp4 is newer), since the scan reads
// the whole take.
const cutsFile = join(a.take, 'cuts.json');
if (!existsSync(cutsFile) || statSync(cutsFile).mtimeMs < statSync(takeMp4).mtimeMs) writeFileSync(cutsFile, execFileSync('node', [join(root, 'video', 'potong.mjs'), takeMp4], { encoding: 'utf8' }).trim().split('\n')[0] + '\n');
const cuts = JSON.parse(readFileSync(cutsFile, 'utf8'));
const takeLen = cuts[cuts.length - 1];
const late = papan.filem.tanda_lewat ? lateMarks(marks.marks, marks.screens, cuts, papan.filem.tanda_lewat) : [];
if (late.length) {
  console.error(`the picture lags behind these marks: ${late.join(', ')} (marks ${JSON.stringify(marks.marks)}, cuts ${JSON.stringify(cuts)})`);
  process.exit(3);
}
const pita = readFileSync(join(a.pita, 'pita.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const info = JSON.parse(readFileSync(join(a.pita, 'pita.json'), 'utf8'));
const klipLen = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(a.pita, 'klip.mp4')], { encoding: 'utf8' });

const f = papan.filem;
const terminal = JSON.parse(readFileSync(join(here, 'terminal.json'), 'utf8'));
const facts = { marks: marks.marks, screens: marks.screens, h1: papan.h1 };
const plan = planShots({ f, ...facts, sesi: marks.sesi, leadS: info.lead_ms / 1000, cuts, takeLen, klipLen });
const waves = wavePaths(pita, info.from, f.saat_gelombang, 1784, 188);

const html = plan.shots.map((s, i) => {
  if (s.kad) return `<div id="${s.id}" class="shot card c-${s.kad}">${cardHtml(s.kad, root, terminal)}</div>`;
  const v = (cls, src, media, track) => `<div class="panel p-${cls}"><video id="v-${s.id.slice(2)}-${cls}" src="assets/${src}" data-start="${s.start}" data-duration="${s.dur}" data-media-start="${media}" data-track-index="${track}" muted playsinline></video></div>`;
  const parts = [v('game', 'take.mp4', s.media, 10 + (i % 2) * 2)];
  if (s.klip !== null) {
    parts.unshift(v('clip', 'klip.mp4', s.klip, 11 + (i % 2) * 2));
    const w = waves.forRange(s.klip, s.klip + s.dur);
    s.wave = { x0: w.x0, x1: w.x1 };
    parts.push(`<div class="waves"><svg width="${w.width}" viewBox="0 0 ${w.width} 188"><path d="${w.upper}" fill="none" stroke="var(--dakwat)" stroke-width="3" stroke-linejoin="round"/><path d="${w.lower}" fill="none" stroke="var(--aksen)" stroke-width="4" stroke-linejoin="round"/></svg><div class="names"><span class="u">breathing.upperTrace</span><span class="l">breathing.lowerTrace${w.lower ? '' : ': waist out of the picture'}</span></div><div class="now"></div></div>`);
  }
  return `<div id="${s.id}" class="shot${s.penuh ? ' full' : ''}">${parts.join('')}</div>`;
}).join('\n      ');
const js = JSON.stringify(plan.shots.map(({ id, start, dur, wave, kad }) => ({ id, start, dur, wave: wave ?? null, kad: !!kad })));
const tmpl = readFileSync(join(here, 'index.tmpl'), 'utf8')
  .replace('<!--SYOT-->', html).replace('/*SYOT_JS*/', js).replace('/*PUDAR*/', String(f.pudar)).replaceAll('/*TUTUP*/', String(plan.close));

const stage = resolve(a.stage);
const vd = join(stage, 'video');
mkdirSync(join(vd, 'assets'), { recursive: true });
// Theme files pakej reads (deck/JANA.json names them) come from this checkout as committed.
const tar = spawnSync('bash', ['-c', `git -C "${root}" archive HEAD deck src/renderer brand | tar -x -C "${stage}"`], { stdio: 'inherit' });
if (tar.status !== 0) throw new Error('git archive failed');
writeFileSync(join(vd, 'index.tmpl'), tmpl);
for (const f of ['hyperframes.json', 'garis.json']) copyFileSync(join(root, 'video', f), join(vd, f));
copyFileSync(join(root, terminal.gambar.fail), join(vd, 'assets', 'sim.jpg'));
copyFileSync(takeMp4, join(vd, 'assets', 'take.mp4'));
copyFileSync(join(a.pita, 'klip.mp4'), join(vd, 'assets', 'klip.mp4'));
writeFileSync(join(vd, 'assets', 'mark.svg'), markSvg(root));
const { baris } = JSON.parse(readFileSync(join(here, 'skrip.json'), 'utf8'));
const { lines, suara } = planVoices({ f, baris, shots: plan.shots, close: plan.close, tempoh: plan.tempoh, ...facts });
writeFileSync(join(vd, 'skrip.json'), JSON.stringify({ baris: lines }, null, 1) + '\n');
writeFileSync(join(vd, 'filem.json'), JSON.stringify({ tempoh: plan.tempoh, pudar: f.pudar, jeda_suara: f.jeda_suara, sari: papan.sari, suara, teks: papan.teks }, null, 1) + '\n');
const shots = plan.shots.map(({ id, start, dur, media, klip }) => ({ id, start, dur, media, klip }));
const summary = { tempoh: plan.tempoh, close: plan.close, moved: plan.moved, dropped: plan.dropped, shots };
writeFileSync(join(stage, 'plan.json'), JSON.stringify(summary, null, 1) + '\n');
console.log(JSON.stringify(summary));
