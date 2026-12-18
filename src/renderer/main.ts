import { isLang, otherLang, t, type Lang } from '../core/i18n';
import { config, resolveInputMode, type InputMode } from '../core/config';
import type { TapeEvent } from '../core/tape';
import { rendererSdkDeps } from '../input/live-sdk';
import { createInputController, simKeyFor, type BuntalBridge, type InputController } from './source';

const params = new URLSearchParams(location.search);
const input: InputMode = resolveInputMode(params.get('input') ?? undefined);
const bridge = (window as unknown as { buntal: BuntalBridge }).buntal;
const app = document.getElementById('app') as HTMLElement;
let lang: Lang = isLang(config.language.default) ? config.language.default : 'en';
let noticeKey = '';

// Event counters on #app: read by the end-to-end test now, replaced by the game screens in P2b/P2c.
const counts = { events: 0, metrics: 0 };
function onEvent(e: TapeEvent): void {
  counts.events++;
  if (e.k === 'metrics') counts.metrics++;
  app.dataset.events = String(counts.events);
  app.dataset.metrics = String(counts.metrics);
  if (e.k === 'end') app.dataset.ended = e.reason;
}

let active: InputController | null = null;
async function run(mode: InputMode): Promise<void> {
  await active?.stop();
  active = createInputController(mode, config, bridge, onEvent, rendererSdkDeps);
  app.dataset.source = mode;
  delete app.dataset.ended;
  const r = await active.start();
  noticeKey = r.ok ? (mode === 'sim' ? 'source.simHint' : '') : `source.error.${r.reason}`;
  render();
}

function render(): void {
  document.documentElement.lang = lang;
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = t(lang, el.dataset.i18n ?? '');
  });
  const langBtn = document.getElementById('lang');
  if (langBtn) langBtn.textContent = t(lang, 'lang.switch');
  const shown = (app.dataset.source as InputMode | undefined) ?? input;
  const mode = document.getElementById('mode');
  if (mode) {
    mode.hidden = shown === 'live';
    mode.textContent = shown === 'live' ? '' : t(lang, `mode.${shown}`);
  }
  const notice = document.getElementById('notice');
  if (notice) {
    notice.hidden = !noticeKey;
    notice.textContent = noticeKey ? t(lang, noticeKey) : '';
  }
}

document.getElementById('lang')?.addEventListener('click', () => {
  lang = otherLang(lang);
  render();
});
// Live mode starts only after the consent screen (S1, P2b); until then Start runs the non-camera inputs only.
document.getElementById('start')?.addEventListener('click', () => {
  if (input !== 'live') void run(input);
});
document.getElementById('try-sim')?.addEventListener('click', () => void run('sim'));

function setKey(e: KeyboardEvent, down: boolean): void {
  if (!active || app.dataset.source !== 'sim' || e.repeat) return;
  const k = simKeyFor(config, e.key);
  if (k) active.keys[k] = down;
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') void active?.stop();
  else setKey(e, true);
});
window.addEventListener('keyup', (e) => setKey(e, false));

render();
document.getElementById('start')?.focus();
