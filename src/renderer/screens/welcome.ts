// S0 Welcome and S1 Consent (PRD 4.1). Consent always comes before a session starts; in the camera-free modes its
// main button says the camera stays off, so the data notes are read in every mode, including the judge's simulation.
import { BUNTAL } from '../art';
import { button, h } from '../dom';
import type { AppContext, Screen } from './context';

export function welcomeScreen(ctx: AppContext): Screen {
  const start = button('start', 'welcome.start', 'primary');
  const trySim = button('try-sim', 'welcome.trySim', 'secondary');
  // Export log appears once a session ran in this app run: K2 asks the player to send it (PRD 4.1 S7).
  const exportLog = button('export-log', 'log.export', 'quiet');
  const el = h(
    'section',
    { class: 'screen welcome', 'aria-labelledby': 'title' },
    h(
      'div',
      { class: 'copy' },
      h('h1', { id: 'title', class: 'wordmark', i18n: 'app.name' }),
      h('p', { class: 'lede', i18n: 'app.tagline' }),
      h('div', { class: 'actions' }, start, trySim),
      h('p', { id: 'notice', class: 'notice', role: 'status' }),
      exportLog,
      h('p', { class: 'fineprint', i18n: 'app.disclaimer' }),
    ),
    h('div', { class: 'stage', role: 'img', 'data-i18n-label': 'art.buntal' }, h('div', { class: 'buntal-float', html: BUNTAL })),
  );
  start.addEventListener('click', () => ctx.go('consent'));
  trySim.addEventListener('click', () => {
    ctx.setMode('sim');
    ctx.go('consent');
  });
  exportLog.addEventListener('click', () => void ctx.exportLog());
  return {
    id: 'welcome',
    el,
    enter() {
      trySim.hidden = ctx.mode() === 'sim';
      exportLog.hidden = !ctx.hasLog();
      return start;
    },
  };
}

const CONSENT_POINTS = ['consent.sees', 'consent.measures', 'consent.local', 'consent.keyCheck', 'consent.telemetry', 'consent.noPulse', 'consent.nothingSaved'];

export function consentScreen(ctx: AppContext): Screen {
  const go = button('consent-go', 'consent.turnOn', 'primary');
  const notNow = button('consent-not-now', 'consent.notNow', 'secondary');
  const modeNote = h('p', { class: 'fineprint', i18n: 'consent.modeNote' });
  const el = h(
    'section',
    { class: 'screen consent', 'aria-labelledby': 'consent-title' },
    h(
      'div',
      { class: 'copy' },
      h('h2', { id: 'consent-title', i18n: 'consent.title' }),
      h('ul', { class: 'points' }, ...CONSENT_POINTS.map((k) => h('li', { i18n: k }))),
      h('p', { class: 'disclaimer', i18n: 'app.disclaimer' }),
      h('div', { class: 'actions' }, go, notNow),
      h('p', { class: 'fineprint', i18n: 'consent.stopHint' }),
      modeNote,
    ),
  );
  go.addEventListener('click', () => ctx.go('ready'));
  notNow.addEventListener('click', () => ctx.go('welcome'));
  return {
    id: 'consent',
    el,
    enter() {
      const live = ctx.mode() === 'live';
      go.dataset.i18n = live ? 'consent.turnOn' : 'consent.continue';
      modeNote.hidden = live;
      return go;
    },
  };
}
