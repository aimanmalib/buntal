// Plays one recorded video through the real SDK at 1x (file mode) and writes a tape. Spends SDK credit: one run per call.
// Usage: node scripts/file-session.mjs --video clip.mp4 --out tape.jsonl [--fps 30] [--note "text"] [--key-file path/.env]
// The API key comes from SMARTSPECTRA_API_KEY, or from that line in --key-file. It is never printed or written.
import { createWriteStream, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadTs, repoRoot } from './lib/load-ts.mjs';

const { values: a } = parseArgs({
  options: {
    video: { type: 'string' }, out: { type: 'string' }, fps: { type: 'string', default: '30' },
    note: { type: 'string' }, 'key-file': { type: 'string' }, 'max-s': { type: 'string' },
  },
});
if (!a.video || !a.out) {
  console.error('usage: node scripts/file-session.mjs --video <clip> --out <tape.jsonl> [--fps 30] [--key-file .env]');
  process.exit(2);
}
const { readEnvValue } = await loadTs('src/input/sdk-options.ts');
const { runFileSession, loadNodeSdk } = await loadTs('src/input/file.ts');
const { createTapeRecorder, parseTape, summarizeTape } = await loadTs('src/core/tape.ts');
const cfg = JSON.parse(readFileSync(join(repoRoot, 'config', 'game.json'), 'utf8'));

const keyName = cfg.sdk.apiKeyEnvVar;
const apiKey = process.env[keyName] || (a['key-file'] ? readEnvValue(readFileSync(a['key-file'], 'utf8'), keyName) : undefined);
if (!apiKey) {
  console.error(`no API key: set ${keyName} or pass --key-file`);
  process.exit(2);
}

const out = createWriteStream(a.out, { mode: 0o600 });
const tape = createTapeRecorder((line) => out.write(line + '\n'), { source: 'sdk-file', note: a.note ?? basename(a.video) });
const t0 = Date.now();
const reason = await runFileSession({
  videoPath: a.video,
  apiKey,
  fps: Number(a.fps),
  maxDurationMs: a['max-s'] ? Number(a['max-s']) * 1000 : undefined,
  cfg,
  sdk: loadNodeSdk(),
  elapsed: tape.elapsed,
  timeoutMs: 15 * 60 * 1000,
  onEvent: (e) => tape.record(e),
});
await new Promise((r) => out.end(r));
const { events } = parseTape(readFileSync(a.out, 'utf8'));
const s = summarizeTape(events);
const errs = events.filter((e) => e.k === 'error').map((e) => `${e.code}: ${e.message}`);
console.log(JSON.stringify({ reason, wallSeconds: Math.round((Date.now() - t0) / 100) / 10, ...s, errorMessages: errs }));
process.exit(reason === 'complete' ? 0 : 1);
