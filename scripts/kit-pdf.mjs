// Prints an owner setup note (Markdown) to an A4 PDF: pandoc makes the HTML, Electron's Chromium prints it.
//   xvfb-run -a npx electron --no-sandbox scripts/kit-pdf.mjs docs/SETUP-K3-BM.md out.pdf
// Light work (one page of text); no network; writes the PDF and a temporary HTML file beside this script, removed after.
import { app, BrowserWindow } from 'electron';
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(process.argv.findIndex((a) => a.endsWith('kit-pdf.mjs')) + 1);
const [src, out] = args;
if (!src || !out) {
  console.error('usage: electron scripts/kit-pdf.mjs <note.md> <out.pdf>');
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
// The HTML sits in scripts/ so the stylesheet's ../assets/fonts paths resolve; it is removed after printing.
const html = join(here, `.kit-${process.pid}.html`);

app.whenReady().then(async () => {
  let code = 0;
  try {
    execFileSync('pandoc', [resolve(src), '-s', '-o', html, '--css', 'kit-pdf.css', '--metadata', 'pagetitle=Buntal']);
    // Picture paths in the note are relative to the note, not to this temporary HTML file.
    const noteDir = pathToFileURL(dirname(resolve(src))).href;
    writeFileSync(html, readFileSync(html, 'utf8').replace(/(<img[^>]*\ssrc=")(?![a-z]+:)/g, `$1${noteDir}/`));
    const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
    await win.loadURL(pathToFileURL(html).href);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
    const broken = await win.webContents.executeJavaScript('[...document.images].filter((i) => !i.naturalWidth).map((i) => i.src)');
    if (broken.length) throw new Error(`pictures not found: ${broken.join(', ')}`);
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
    writeFileSync(resolve(out), pdf);
    console.log(`wrote ${out} (${pdf.length} bytes)`);
  } catch (e) {
    console.error(e);
    code = 1;
  } finally {
    rmSync(html, { force: true });
    app.exit(code);
  }
});
