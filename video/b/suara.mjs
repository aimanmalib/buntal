// After the narration is spoken: moves a line later when the one before it is still talking, in <stage>/video/filem.json.
//   node video/b/suara.mjs <stage>
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { placeVoices } from './plan.mjs';

const vd = join(process.argv[2], 'video');
const film = JSON.parse(readFileSync(join(vd, 'filem.json'), 'utf8'));
const lengths = Object.fromEntries(film.suara.map((v) => [v.id, +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(vd, 'work', 'suara', `${v.id}.mp3`)], { encoding: 'utf8' })]));
const placed = placeVoices(film.suara, lengths, film.jeda_suara, film.tempoh);
const moved = placed.filter((v, i) => v.mula !== film.suara[i].mula).map((v) => `${v.id} -> ${v.mula}`);
writeFileSync(join(vd, 'filem.json'), JSON.stringify({ ...film, suara: placed }, null, 1) + '\n');
console.log(`${placed.length} voices, moved: ${moved.join(', ') || 'none'}`);
