// Tiny DOM helpers. Text lives in lang/*.json: elements carry data-i18n (+ data-vars as JSON) and translate() fills
// them, so a language switch re-translates the screen in place without rebuilding it.
import { t, type Lang } from '../core/i18n';

type Attrs = Record<string, string | boolean | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Array<Node | string>): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === 'i18n') el.dataset.i18n = String(v);
    else if (k === 'html') el.innerHTML = String(v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids) el.append(kid);
  return el;
}

let current: Lang = 'en';
export function setLang(lang: Lang): void {
  current = lang;
}

/** Sets the text key (and optional vars) of an element and renders it now; unchanged text is left alone so live
 * regions are not re-announced on every frame. */
export function setText(el: HTMLElement, key: string, vars?: Record<string, string | number>): void {
  el.dataset.i18n = key;
  if (vars) el.dataset.vars = JSON.stringify(vars);
  else delete el.dataset.vars;
  const text = t(current, key, vars);
  if (el.textContent !== text) el.textContent = text;
}

export function button(id: string, key: string, kind: 'primary' | 'secondary' | 'quiet' | 'danger' = 'secondary'): HTMLButtonElement {
  return h('button', { id, type: 'button', class: `btn ${kind}`, i18n: key });
}

/** The browser simulation says what it is, with a link to the desktop app's source. */
export function webNote(repoUrl: string): HTMLElement {
  return h('p', { class: 'web-note' }, h('span', { i18n: 'web.note' }), ' ', h('a', { href: repoUrl, i18n: 'web.repo' }));
}

/** An on/off switch (role="switch") with its label inside; the caller keeps aria-checked in step. */
export function switchButton(id: string, labelKey: string, hintId: string): HTMLButtonElement {
  return h(
    'button',
    { id, type: 'button', role: 'switch', class: 'switch', 'aria-checked': 'false', 'aria-describedby': hintId },
    h('span', { class: 'switch-label', i18n: labelKey }),
    h('span', { class: 'switch-track', 'aria-hidden': 'true' }, h('span', { class: 'switch-thumb' })),
  );
}

/** Translates every [data-i18n] text and [data-i18n-label] aria-label under root. */
export function translate(root: ParentNode, lang: Lang): void {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const vars = el.dataset.vars ? (JSON.parse(el.dataset.vars) as Record<string, string | number>) : undefined;
    const text = t(lang, el.dataset.i18n ?? '', vars);
    if (el.textContent !== text) el.textContent = text;
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-label]').forEach((el) => {
    el.setAttribute('aria-label', t(lang, el.dataset.i18nLabel ?? ''));
  });
}
