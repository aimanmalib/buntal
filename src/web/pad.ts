// Hold buttons for phones (and mice): each one holds a simulator key while it is pressed, through the same key events the
// keyboard sends, so the game has one input path. Everything is let go when the page loses focus or a finger slides off.
import web from '../../config/web.json';
import { config } from '../core/config';
import type { SimKeys } from '../input/sim';
import { h } from '../renderer/dom';

type Name = keyof SimKeys;
const names = web.padButtons as Name[];
const keyOf = (name: Name): string => (config.sim.keys as Record<Name, string>)[name];
const held = new Set<Name>();
const buttons = new Map<Name, HTMLButtonElement>();

function send(name: Name, down: boolean): void {
  if (held.has(name) === down) return;
  window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: keyOf(name) }));
}
function releaseAll(): void {
  for (const name of [...held]) send(name, false);
}

function holdButton(name: Name): HTMLButtonElement {
  const b = h(
    'button',
    { type: 'button', id: `pad-${name}`, class: `pad-btn ${name}`, 'aria-pressed': 'false' },
    h('span', { class: 'pad-label', i18n: `web.pad.${name}` }),
    h('kbd', { class: 'pad-key', 'aria-hidden': 'true' }, keyOf(name).toUpperCase()),
  );
  b.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    b.setPointerCapture(e.pointerId);
    send(name, true);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(type, () => send(name, false));
  b.addEventListener('mousedown', (e) => e.preventDefault()); // focus stays on the game's own button
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  // Focused with Tab: Space or Enter holds the breath too.
  const press = (down: boolean) => (e: KeyboardEvent) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    send(name, down);
  };
  b.addEventListener('keydown', press(true));
  b.addEventListener('keyup', press(false));
  b.addEventListener('blur', () => send(name, false));
  buttons.set(name, b);
  return b;
}

/** The buttons light up for the keyboard as well, so both ways of playing look the same. */
function show(e: KeyboardEvent, down: boolean): void {
  const name = names.find((n) => keyOf(n) === e.key.toLowerCase());
  if (!name) return;
  if (down) held.add(name);
  else held.delete(name);
  buttons.get(name)?.setAttribute('aria-pressed', String(down));
}
window.addEventListener('keydown', (e) => show(e, true));
window.addEventListener('keyup', (e) => show(e, false));
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => document.hidden && releaseAll());

document.body.append(
  h(
    'section',
    { class: 'pad', 'data-i18n-label': 'web.pad.title' },
    h('p', { class: 'pad-hint', i18n: 'web.pad.hint' }),
    h('div', { class: 'pad-row' }, ...names.map(holdButton)),
  ),
);
