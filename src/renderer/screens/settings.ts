// S7 Settings and data (PRD 4.1): key and camera, display and sound, play (calibrate again, play from a video file,
// demo recorder) and your data (telemetry off in code, Export log, Delete everything). Every control is a real button, switch,
// input or select, so the whole screen works from the keyboard; Esc goes back to Welcome.
import type { Prefs } from '../../core/prefs';
import { button, h, setText, switchButton, webNote } from '../dom';
import type { AppContext, Screen } from './context';

type SwitchKey = 'reducedMotion' | 'highContrast' | 'sound' | 'captions' | 'recorder';

const LOCK =
  '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><rect x="4" y="9" width="12" height="8" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7 9V6.5a3 3 0 0 1 6 0V9" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';

function row(label: HTMLElement, hint: HTMLElement | null, control: HTMLElement): HTMLElement {
  return h('div', { class: 'set-row' }, h('div', { class: 'set-text' }, label, ...(hint ? [hint] : [])), control);
}

export function settingsScreen(ctx: AppContext): Screen {
  // The browser simulation has no camera, key, file, recorder or log: those controls stay out and a note says why.
  const web = ctx.bridge.web;
  const app = (...els: HTMLElement[]): HTMLElement[] => (web ? [] : els);
  const switches = new Map<SwitchKey, HTMLButtonElement>();
  function toggle(key: SwitchKey, labelKey: string, hintKey: string): HTMLElement {
    const id = `set-${key}`;
    const sw = switchButton(id, labelKey, `${id}-hint`);
    sw.addEventListener('click', () => {
      ctx.setPrefs({ [key]: !ctx.prefs()[key] } as Partial<Prefs>);
      sync();
    });
    switches.set(key, sw);
    return h('div', { class: 'set-row switch-row' }, sw, h('p', { class: 'set-hint', id: `${id}-hint`, i18n: hintKey }));
  }

  // Key and camera
  const keyState = h('p', { class: 'set-hint', id: 'set-key-state' });
  const keyInput = h('input', { id: 'set-key-input', type: 'password', autocomplete: 'off', spellcheck: 'false', 'data-i18n-label': 'ready.keyTitle' });
  const keySave = button('set-key-save', 'settings.keySave', 'secondary');
  const keyRemove = button('set-key-remove', 'settings.keyRemove', 'quiet');
  const keyForm = h('form', { class: 'key-row' }, keyInput, keySave);
  const camera = h('select', { id: 'set-camera', 'aria-describedby': 'set-camera-hint' });

  // Play
  const recal = button('set-recalibrate', 'settings.sensitivity', 'secondary');
  const playFile = button('set-play-file', 'settings.playFile', 'secondary');
  const fileState = h('p', { class: 'set-hint', id: 'set-file-state', i18n: 'settings.playFileHint' });

  // Data
  const exportLog = button('set-export-log', 'settings.exportLog', 'secondary');
  const exportHint = h('p', { class: 'set-hint', id: 'set-export-hint' });
  const del = button('set-delete', 'settings.deleteAll', 'danger');
  const delYes = button('set-delete-yes', 'settings.deleteYes', 'danger');
  const delNo = button('set-delete-no', 'settings.deleteNo', 'quiet');
  const confirm = h('div', { class: 'confirm', id: 'set-delete-confirm', role: 'group', 'aria-labelledby': 'set-delete-q', hidden: true }, h('p', { id: 'set-delete-q', class: 'confirm-q', i18n: web ? 'web.deleteConfirm' : 'settings.deleteConfirm' }), h('div', { class: 'confirm-actions' }, delYes, delNo));
  // id 'notice': ctx.notice() (Export log) writes here while this screen is shown.
  const status = h('p', { id: 'notice', class: 'notice', role: 'status' });
  const back = button('set-back', 'settings.back', 'quiet');
  const enLang = h('button', { id: 'set-lang-en', type: 'button', class: 'seg', 'aria-pressed': 'false', lang: 'en' }, 'English');
  const msLang = h('button', { id: 'set-lang-ms', type: 'button', class: 'seg', 'aria-pressed': 'false', lang: 'ms' }, 'Bahasa Melayu');

  const el = h(
    'section',
    { class: 'screen settings', 'aria-labelledby': 'settings-title' },
    h(
      'div',
      { class: 'settings-panel' },
      h('div', { class: 'settings-head' }, h('h2', { id: 'settings-title', i18n: 'settings.title' }), back),
      h(
        'div',
        { class: 'settings-cols' },
        h(
          'div',
          { class: 'set-col' },
          h(
            'section',
            { class: 'set-group', 'aria-labelledby': 'set-g-camera' },
            h('h3', { id: 'set-g-camera', i18n: web ? 'web.groupCamera' : 'settings.groupCamera' }),
            ...(web ? [webNote(web.repoUrl)] : []),
            ...app(h('div', { class: 'set-row stack' }, h('label', { for: 'set-key-input', class: 'set-label', i18n: 'settings.apiKey' }), keyState, keyForm, keyRemove)),
            ...app(h('div', { class: 'set-row stack' }, h('label', { for: 'set-camera', class: 'set-label', i18n: 'settings.camera' }), camera, h('p', { class: 'set-hint', id: 'set-camera-hint', i18n: 'settings.cameraNote' }))),
          ),
          h(
            'section',
            { class: 'set-group', 'aria-labelledby': 'set-g-play' },
            h('h3', { id: 'set-g-play', i18n: 'settings.groupPlay' }),
            row(h('p', { class: 'set-hint', i18n: 'settings.sensitivityHint' }), null, recal),
            ...app(h('div', { class: 'set-row stack' }, fileState, playFile), toggle('recorder', 'settings.recorder', 'settings.recorderHint')),
          ),
        ),
        h(
          'div',
          { class: 'set-col' },
          h(
            'section',
            { class: 'set-group', 'aria-labelledby': 'set-g-display' },
            h('h3', { id: 'set-g-display', i18n: 'settings.groupDisplay' }),
            h('div', { class: 'set-row', role: 'group', 'aria-labelledby': 'set-lang-label' }, h('span', { id: 'set-lang-label', class: 'set-label', i18n: 'settings.language' }), h('div', { class: 'segs' }, enLang, msLang)),
            toggle('reducedMotion', 'settings.reducedMotion', 'settings.reducedMotionHint'),
            toggle('highContrast', 'settings.highContrast', 'settings.highContrastHint'),
            toggle('sound', 'settings.sound', 'settings.soundHint'),
            toggle('captions', 'settings.soundCaptions', 'settings.soundCaptionsHint'),
          ),
          h(
            'section',
            { class: 'set-group', 'aria-labelledby': 'set-g-data' },
            h('h3', { id: 'set-g-data', i18n: 'settings.groupData' }),
            ...app(h('p', { class: 'telemetry', id: 'set-telemetry' }, h('span', { class: 'telemetry-icon', html: LOCK }), h('span', { i18n: 'settings.telemetry' })), h('div', { class: 'set-row stack' }, exportHint, exportLog)),
            h('div', { class: 'set-row stack' }, h('p', { class: 'set-hint', i18n: web ? 'web.deleteHint' : 'settings.deleteHint' }), del, confirm),
          ),
        ),
      ),
      status,
    ),
  );

  function sync(): void {
    const p = ctx.prefs();
    for (const [key, sw] of switches) sw.setAttribute('aria-checked', String(p[key]));
    enLang.setAttribute('aria-pressed', String(p.lang === 'en'));
    msLang.setAttribute('aria-pressed', String(p.lang === 'ms'));
  }

  async function keyStatus(): Promise<void> {
    const src = await ctx.bridge.key.status();
    setText(keyState, `settings.key.${src}`);
    keyRemove.hidden = src !== 'stored';
  }

  async function cameras(): Promise<void> {
    const list = navigator.mediaDevices?.enumerateDevices ? await navigator.mediaDevices.enumerateDevices().catch(() => []) : [];
    const cams = list.filter((d) => d.kind === 'videoinput' && d.deviceId);
    const chosen = ctx.prefs().cameraId;
    const first = h('option', { value: '' });
    setText(first, 'settings.cameraDefault');
    const opts = cams.map((d, i) => h('option', { value: d.deviceId }, d.label || `${i + 1}`));
    camera.replaceChildren(first, ...opts);
    camera.value = cams.some((d) => d.deviceId === chosen) ? chosen : '';
  }

  function exportState(): void {
    const has = ctx.hasLog();
    exportLog.disabled = !has;
    setText(exportHint, has ? 'settings.exportHint' : 'settings.exportEmpty');
  }

  enLang.addEventListener('click', () => ctx.setPrefs({ lang: 'en' }));
  msLang.addEventListener('click', () => ctx.setPrefs({ lang: 'ms' }));
  keyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = keyInput.value.trim();
    if (!v) return;
    const ok = await ctx.bridge.key.set(v);
    keyInput.value = '';
    setText(status, ok ? 'settings.keySaved' : 'settings.keyFailed');
    await keyStatus();
  });
  keySave.type = 'submit';
  keyRemove.addEventListener('click', async () => {
    await ctx.bridge.key.clear();
    setText(status, 'settings.keyRemoved');
    await keyStatus();
    keySave.focus();
  });
  camera.addEventListener('change', () => ctx.setPrefs({ cameraId: camera.value }));
  recal.addEventListener('click', () => ctx.go('consent'));
  playFile.addEventListener('click', async () => {
    const r = await ctx.bridge.file?.choose();
    if (!r?.ok || !r.name) return;
    ctx.setMode('file');
    ctx.go('consent');
  });
  exportLog.addEventListener('click', () => void ctx.exportLog());
  del.addEventListener('click', () => {
    confirm.hidden = false;
    del.hidden = true;
    delNo.focus();
  });
  delNo.addEventListener('click', () => {
    confirm.hidden = true;
    del.hidden = false;
    del.focus();
  });
  delYes.addEventListener('click', async () => {
    await ctx.deleteEverything();
    confirm.hidden = true;
    del.hidden = false;
    sync();
    if (!web) await Promise.all([keyStatus(), cameras()]);
    setText(status, web ? 'web.deleted' : 'settings.deleted');
    del.focus();
  });
  back.addEventListener('click', () => ctx.go('welcome'));
  playFile.hidden = !ctx.bridge.file;

  return {
    id: 'settings',
    el,
    enter() {
      status.textContent = '';
      delete status.dataset.i18n;
      confirm.hidden = true;
      del.hidden = false;
      sync();
      exportState();
      // Key status and the camera list fill in when they arrive; focus goes to Back at once, so a slow camera list
      // never moves focus away from whatever the player reached in the meantime.
      if (!web) {
        void keyStatus();
        void cameras();
      }
      return back;
    },
    relabel: sync,
  };
}
