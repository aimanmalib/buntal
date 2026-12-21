// The app's own header mark (src/renderer/art.ts) as a standalone SVG, colour variables resolved from styles.css.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function markSvg(root) {
  const art = readFileSync(join(root, 'src', 'renderer', 'art.ts'), 'utf8');
  const css = readFileSync(join(root, 'src', 'renderer', 'styles.css'), 'utf8');
  const mark = /export const MARK = `([\s\S]*?)`;/.exec(art)?.[1];
  if (!mark) throw new Error('MARK not found in art.ts');
  const svg = mark
    .replace(/ class="mark"| aria-hidden="true"| focusable="false"/g, '')
    .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    .replace(/var\((--[\w-]+)\)/g, (_, name) => {
      const v = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{3,8})`).exec(css)?.[1];
      if (!v) throw new Error(`${name} not found in styles.css`);
      return v;
    });
  return svg + '\n';
}
