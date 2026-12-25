// Renderer entry: the header (brand, input chip, Stop, sound, language), saved settings and the screen router (S0-S7).
// Esc always backs out: on Consent it means "Not now"; once a session runs it stops it, which turns the camera off.
import { otherLang, type Lang } from '../core/i18n';
import { defaultPrefs, parsePrefs, type Prefs } from '../core/prefs';
import { config, resolveInputMode, type InputMode } from '../core/config';
import { SessionLog, tapeHeader } from '../core/session-log';
import type { TapeEvent } from '../core/tape';
import { rendererSdkDeps } from '../input/live-sdk';
import { MARK } from './art';
import { setLang, setText, translate } from './dom';
import { calibScreen } from './screens/calib';
import { level1Screen } from './screens/level1';
import { level2Screen } from './screens/level2';
import type { AppContext, Screen, ScreenId } from './screens/context';
import { readyScreen } from './screens/ready';
import { settingsScreen } from './screens/settings';
import { consentScreen, welcomeScreen } from './screens/welcome';
import { createRecDock } from './rec-dock';
import { DemoRecorder } from './recorder';
import { PlaySession } from './session';
import { Estuary } from './estuary';
import { Sound } from './sound';
import { simKeyFor, type BuntalBridge } from './source';

const params = new URLSearchParams(location.search);
// A shorter round for demos and tests (BUNTAL_ROUND_S): both levels end after this many seconds of play.
const roundS = Number(params.get('roundS'));
// Tests and demos (BUNTAL_SIM_FAULT): in sim, the fault key ends the session with this SDK error code; the value
// config sim.hide.value starts with the belly wave missing, and its keys hide or show each wave.
const simHide = params.get('simFault') === config.sim.hide.value;
const simFault = params.has('simFault') && !simHide ? Number(params.get('simFault')) : null;
if (roundS > 0) {
  config.level1.durationS = Math.min(config.level1.durationS, roundS);
  config.level2.durationS = Math.min(config.level2.durationS, roundS);
}
const bridge = (window as unknown as { buntal: BuntalBridge }).buntal;
const envMode: InputMode = bridge.web ? 'sim' : resolveInputMode(params.get('input') ?? undefined);
const app = document.getElementById('app') as HTMLElement;
const host = document.getElementById('screen') as HTMLElement;
const modeChip = document.getElementById('mode') as HTMLElement;
const stopBtn = document.getElementById('stop') as HTMLButtonElement;
const simHint = document.getElementById('sim-hint') as HTMLElement;
const worldHost = document.getElementById('world') as HTMLElement;
const world = new Estuary(worldHost, config.ui.parallax);
world.start();
const soundBtn = document.getElementById('sound') as HTMLButtonElement;
const soundCaption = document.getElementById('sound-caption') as HTMLElement;
let captionTimer = 0;
// Settings (S7) live in localStorage on this computer; a damaged entry falls back to defaults field by field.
const systemReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const prefsDefaults = (): Prefs => defaultPrefs(config, systemReduced);
let prefs: Prefs = parsePrefs(readStored(), prefsDefaults());
function readStored(): string | null {
  try {
    return localStorage.getItem(config.prefs.storageName);
  } catch {
    return null;
  }
}
function savePrefs(): void {
  try {
    localStorage.setItem(config.prefs.storageName, JSON.stringify(prefs));
  } catch {
    /* settings still apply for this run */
  }
}
// Sound captions (PRD 4.6, on by default): the latest one shows for captionMs, then the line empties.
const sound = new Sound(config.sound, (key) => {
  if (!prefs.captions) return;
  setText(soundCaption, key);
  app.dataset.lastSound = key;
  clearTimeout(captionTimer);
  captionTimer = window.setTimeout(() => {
    soundCaption.textContent = '';
    delete soundCaption.dataset.i18n;
  }, config.sound.captionMs);
});
(document.getElementById('brand-mark') as HTMLElement).innerHTML = MARK;

let lang: Lang = prefs.lang;
let mode: InputMode = envMode;
let session: PlaySession | null = null;
let current: Screen | null = null;

// Demo recorder (PRD 4.5): when switched on, each session is recorded with the REC marker and the signal dock.
const recorder = new DemoRecorder(config.recorder, bridge);
const dock = createRecDock(config, document.getElementById('rec') as HTMLElement, document.getElementById('rec-time') as HTMLElement, document.body);
async function startTake(s: PlaySession): Promise<void> {
  if (!prefs.recorder || !(await recorder.start(tapeHeader(s.mode)))) return;
  if (session !== s) return void (await endTake());
  app.dataset.rec = 'on';
  dock.show(s.controller.preview());
}
/** Ends the take, if any; returns the notice for its outcome. */
async function endTake(): Promise<{ key: string; vars?: Record<string, string> } | null> {
  dock.hide();
  delete app.dataset.rec;
  const r = await recorder.stop();
  if (!r) return null;
  if (r.ok && r.name) app.dataset.recSaved = r.name;
  return r.ok && r.name ? { key: r.full ? 'rec.savedFull' : 'rec.saved', vars: { name: r.name } } : { key: 'rec.failed' };
}

// Test hooks on #app: event counts and the end reason (read by the end-to-end tests).
const counts = { events: 0, metrics: 0 };
// The session log stays in memory until the player presses Export log (PRD 4.1 S7).
const log = new SessionLog(config.log);
function tap(e: TapeEvent): void {
  log.push(e);
  recorder.tape(e);
  counts.events++;
  if (e.k === 'metrics') counts.metrics++;
  app.dataset.events = String(counts.events);
  app.dataset.metrics = String(counts.metrics);
  if (e.k === 'end') app.dataset.ended = e.reason;
}

function chrome(): void {
  modeChip.hidden = mode === 'live';
  if (mode !== 'live') setText(modeChip, bridge.web ? 'web.mode' : `mode.${mode}`);
  stopBtn.hidden = !session;
  app.dataset.running = String(!!session);
  simHint.hidden = !(session && mode === 'sim') || !!bridge.web; // the page has hold buttons instead
}

const ctx: AppContext = {
  cfg: config,
  world,
  sound,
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
    session = new PlaySession(mode, config, bridge, rendererSdkDeps, tap, () => prefs.cameraId);
    log.begin(mode, new Date());
    const s = session;
    s.controller.hidden.belly = simHide;
    s.listen((u) => {
      if (u.calib?.result) log.calibration(u.calib.result);
      dock.push(u.frames);
      if (u.event.k === 'metrics') {
        dock.rate(s.rate);
        dock.camera(s.controller.preview());
      }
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
    void startTake(s);
    return null;
  },
  async stopSession(noticeKey = bridge.web ? 'web.stopped' : 'session.stopped') {
    const s = session;
    session = null;
    s?.listen(null);
    await s?.stop();
    const take = await endTake();
    chrome();
    await show('welcome');
    // Only on Welcome: if the player already moved on (Settings), the notice must not land on that screen.
    if (current?.id !== 'welcome') return;
    if (take) ctx.notice(take.key, take.vars);
    else if (noticeKey) ctx.notice(noticeKey);
  },
  hasLog: () => !log.isEmpty,
  async exportLog() {
    const r = await bridge.log?.export(log.payload());
    if (r?.ok && r.name) ctx.notice('log.saved', { name: r.name });
    else ctx.notice('log.failed');
  },
  interrupted(screen, cause) {
    log.interrupted(screen, cause);
  },
  notice(key, vars) {
    const n = document.getElementById('notice');
    if (n) setText(n, key, vars);
  },
  prefs: () => prefs,
  setPrefs(patch) {
    prefs = { ...prefs, ...patch };
    savePrefs();
    applyPrefs();
  },
  async deleteEverything() {
    try {
      localStorage.removeItem(config.prefs.storageName);
    } catch {
      /* nothing saved */
    }
    await bridge.key.clear();
    prefs = prefsDefaults();
    applyPrefs();
  },
};

const screens: Record<ScreenId, Screen> = {
  welcome: welcomeScreen(ctx),
  consent: consentScreen(ctx),
  ready: readyScreen(ctx),
  calib: calibScreen(ctx),
  l1: level1Screen(ctx),
  l2: level2Screen(ctx),
  settings: settingsScreen(ctx),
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
  // Level 2 ties the world to the river itself; everywhere else it drifts (faster in Level 1, where the water flows).
  if (id !== 'l2') world.drift(id === 'l1' ? config.ui.parallax.level1PxPerS : config.ui.parallax.ambientPxPerS);
  host.replaceChildren(next.el);
  translate(next.el, lang);
  const focus = await next.enter(arg);
  if (current !== next) return;
  translate(next.el, lang);
  // On a phone the button may be below the fold: start each screen at its top instead of at the button.
  if (bridge.web) app.scrollTop = 0;
  (focus ?? next.el.querySelector<HTMLElement>('button:not([hidden]):not([disabled])'))?.focus({ preventScroll: !!bridge.web });
}

function render(): void {
  document.documentElement.lang = lang;
  setLang(lang);
  translate(document, lang);
  current?.relabel?.();
  chrome();
}

/** Applies saved settings: language, reduced motion (world still, no CSS motion), high contrast (tokens swap and the
 * canvas layers are drawn again from them), sound and its captions. */
function applyPrefs(): void {
  const root = document.documentElement;
  root.dataset.motion = prefs.reducedMotion ? 'reduced' : '';
  const contrast = prefs.highContrast ? 'high' : '';
  const contrastChanged = (root.dataset.contrast ?? '') !== contrast;
  root.dataset.contrast = contrast;
  world.setReducedMotion(prefs.reducedMotion);
  if (contrastChanged) world.refresh();
  if (sound.enabled !== prefs.sound) {
    sound.setEnabled(prefs.sound);
    if (prefs.sound && (current?.id === 'l1' || current?.id === 'l2')) sound.pad(true);
  }
  if (!prefs.captions) {
    soundCaption.textContent = '';
    delete soundCaption.dataset.i18n;
  }
  soundLabel();
  lang = prefs.lang;
  render();
}

document.getElementById('lang')?.addEventListener('click', () => ctx.setPrefs({ lang: otherLang(lang) }));
stopBtn.addEventListener('click', () => void ctx.stopSession());
function soundLabel(): void {
  soundBtn.setAttribute('aria-pressed', String(sound.enabled));
  setText(soundBtn, sound.enabled ? 'sound.toggleOn' : 'sound.toggleOff');
}
// Turning sound back on in a level brings its pad back (applyPrefs).
soundBtn.addEventListener('click', () => ctx.setPrefs({ sound: !sound.enabled }));

function setKey(e: KeyboardEvent, down: boolean): void {
  if (!session || session.mode !== 'sim' || e.repeat) return;
  if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
  if (down && simFault !== null && e.key.toLowerCase() === config.sim.fault.key) return session.controller.fault(simFault);
  if (down && simHide) {
    const { hidden } = session.controller;
    for (const w of ['belly', 'chest'] as const) if (e.key.toLowerCase() === config.sim.hide.keys[w]) hidden[w] = !hidden[w];
  }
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
// Phone browsers keep sound off until it starts inside a tap.
if (bridge.web) window.addEventListener('pointerup', () => sound.unlock());

applyPrefs();
void show('welcome');
