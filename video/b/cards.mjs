// The two drawn cards of the variant-B film. The code card quotes this checkout's own files at build time, so the film
// can never show code the app does not run; the terminal card shows video/b/terminal.json.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The lines the code card quotes: the four metrics in config, and the options that go to the SDK. */
export function codeParts(root) {
  const lines = (p) => readFileSync(join(root, p), 'utf8').split('\n');
  const cfg = lines('config/game.json').find((l) => l.includes('"requestedMetrics"'));
  const opts = lines('src/input/sdk-options.ts');
  const from = opts.findIndex((l) => l.includes('requestedMetrics: metricCodes('));
  const to = opts.findIndex((l, i) => i > from && l.includes('enableAccumulatedOutput: false'));
  if (!cfg || from < 0 || to < 0) throw new Error('code card: requestedMetrics or the SDK options are not where they were');
  return [
    { file: 'config/game.json', lines: [cfg.trim()] },
    { file: 'src/input/sdk-options.ts', lines: opts.slice(from, to + 1).map((l) => l.trim()) },
  ];
}

const codeCard = (root) =>
  codeParts(root)
    .map(({ file, lines }) => `<div class="file">${esc(file)}</div><pre>${lines.map((l) => esc(l).replace(/"[A-Z_]+"|\bfalse\b/g, '<b>$&</b>')).join('\n')}</pre>`)
    .join('');

const terminalCard = (t) => {
  const line = (b) => `<div class="tl" data-pada="${b.pada}">${b.cmd ? `<i>$</i> <b>${esc(b.cmd)}</b>` : esc(b.out)}</div>`;
  return `<div class="term">${t.baris.map(line).join('')}</div><figure class="tl" data-pada="${t.gambar.pada}"><img src="assets/sim.jpg" alt="" /><figcaption>${esc(t.gambar.label)}</figcaption></figure>`;
};

export function cardHtml(kind, root, terminal) {
  if (kind === 'kod') return codeCard(root);
  if (kind === 'terminal') return terminalCard(terminal);
  throw new Error(`unknown card ${kind}`);
}
