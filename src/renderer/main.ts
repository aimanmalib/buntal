// Renderer entry: the header (brand, input chip, Stop, language) and the screen router for S0 to S5.
// Esc always backs out: on Consent it means "Not now"; once a session runs it stops it, which turns the camera off.
import { isLang, otherLang, type Lang } from '../core/i18n';
import { config, resolveInputMode, type InputMode } from '../core/config';
import { SessionLog } from '../core/session-log';
import type { TapeEvent } from '../core/tape';
import { rendererSdkDeps } from '../input/live-sdk';
import { MARK } from './art';
import { setLang, setText, translate } from './dom';
import { calibScreen } from './screens/calib';
import { level1Screen } from './screens/level1';
import { level2Screen } from './screens/level2';
import type { AppContext, Screen, ScreenId } from './screens/context';
import { readyScreen } from './screens/ready';
import { consentScreen, welcomeScreen } from './screens/welcome';
import { PlaySession } from './session';
import { worldSvg } from './world';
import { simKeyFor, type BuntalBridge } from './source';

const params = new URLSearchParams(location.search);
const envMode: InputMode = resolveInputMode(params.get('input') ?? undefined);
// A shorter round for demos and tests (BUNTAL_ROUND_S): both levels end after this many seconds of play.
const roundS = Number(params.get('roundS'));
if (roundS > 0) {
  config.level1.durationS = Math.min(config.level1.durationS, roundS);
  config.level2.durationS = Math.min(config.level2.durationS, roundS);
}
const bridge = (window as unknown as { buntal: BuntalBridge }).buntal;
const app = document.getElementById('app') as HTMLElement;
const host = document.getElementById('screen') as HTMLElement;
const modeChip = document.getElementById('mode') as HTMLElement;
const stopBtn = document.getElementById('stop') as HTMLButtonElement;
const simHint = document.getElementById('sim-hint') as HTMLElement;
(document.getElementById('world') as HTMLElement).innerHTML = worldSvg();
(document.getElementById('brand-mark') as HTMLElement).innerHTML = MARK;

let lang: Lang = isLang(config.language.default) ? config.language.default : 'en';
let mode: InputMode = envMode;
let session: PlaySession | null = null;
let current: Screen | null = null;

// Test hooks on #app: event counts and the end reason (read by the end-to-end tests).
const counts = { events: 0, metrics: 0 };
// The session log stays in memory until the player presses Export log (PRD 4.1 S7).
const log = new SessionLog(config.log);
function tap(e: TapeEvent): void {
  log.push(e);
  counts.events++;
  if (e.k === 'metrics') counts.metrics++;
  app.dataset.events = String(counts.events);
  app.dataset.metrics = String(counts.metrics);
  if (e.k === 'end') app.dataset.ended = e.reason;
}

function chrome(): void {
  modeChip.hidden = mode === 'live';
  if (mode !== 'live') setText(modeChip, `mode.${mode}`);
  stopBtn.hidden = !session;
  simHint.hidden = !(session && mode === 'sim');
}

const ctx: AppContext = {
  cfg: config,
  bridge,
  lang: () => lang,
  mode: () => mode,
  setMode(m) {
    mode = m;
    chrome();
  },
  go: (id, arg) => void show(id, arg),
  session: () => session,
  async startSession() {
    await session?.stop();
    session = new PlaySession(mode, config, bridge, rendererSdkDeps, tap);
    log.begin(mode, new Date());
    session.listen((u) => {
      if (u.calib?.result) log.calibration(u.calib.result);
      current?.update?.(u);
    });
    app.dataset.source = mode;
    delete app.dataset.ended;
    chrome();
    const r = await session.start();
    if (!r.ok) {
      log.startFailed(r.reason);
      session = null;
      chrome();
      return `source.error.${r.reason}`;
    }
    return null;
  },
  async stopSession(noticeKey = 'session.stopped') {
    const s = session;
    session = null;
    s?.listen(null);
    await s?.stop();
    chrome();
    await show('welcome');
    if (noticeKey) ctx.notice(noticeKey);
  },
  hasLog: () => !log.isEmpty,
  async exportLog() {
    const r = await bridge.log?.export(log.payload());
    if (r?.ok && r.name) ctx.notice('log.saved', { name: r.name });
    else ctx.notice('log.failed');
  },
  notice(key, vars) {
    const n = document.getElementById('notice');
    if (n) setText(n, key, vars);
  },
};

const screens: Record<ScreenId, Screen> = {
  welcome: welcomeScreen(ctx),
  consent: consentScreen(ctx),
  ready: readyScreen(ctx),
  calib: calibScreen(ctx),
  l1: level1Screen(ctx),
  l2: level2Screen(ctx),
};

async function show(id: ScreenId, arg?: string): Promise<void> {
  if (current && current.id !== id) current.leave?.();
  const next = screens[id];
  if (id === 'welcome') {
    const n = document.getElementById('notice');
    if (n) n.textContent = '';
  }
  current = next;
  app.dataset.screen = id;
  host.replaceChildren(next.el);
  translate(next.el, lang);
  const focus = await next.enter(arg);
  if (current !== next) return;
  translate(next.el, lang);
  (focus ?? next.el.querySelector<HTMLElement>('button:not([hidden]):not([disabled])'))?.focus();
}

function render(): void {
  document.documentElement.lang = lang;
  setLang(lang);
  translate(document, lang);
  chrome();
}

document.getElementById('lang')?.addEventListener('click', () => {
  lang = otherLang(lang);
  render();
});
stopBtn.addEventListener('click', () => void ctx.stopSession());

function setKey(e: KeyboardEvent, down: boolean): void {
  if (!session || session.mode !== 'sim' || e.repeat) return;
  if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
  const k = simKeyFor(config, e.key);
  if (k) session.controller.keys[k] = down;
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (session) void ctx.stopSession();
    else if (current && current.id !== 'welcome') void show('welcome');
  } else {
    setKey(e, true);
    if ((e.target as HTMLElement | null)?.tagName !== 'INPUT') current?.key?.(e);
  }
});
window.addEventListener('keyup', (e) => setKey(e, false));

render();
void show('welcome');
