// S3 Calibration (PRD 4.1): three chest breaths, then three belly breaths, then the honest result. Pass leads to
// Level 1 "Belly", fail to Level 2 "Firefly Bend". [Redo] is always there. Also the placeholder level screen that
// P2c replaces with the two games.
import { figure } from '../art';
import { button, h, setText } from '../dom';
import { createWaveStrip, type WaveStrip } from '../wave';
import type { CalibProgress } from '../../core/calib-run';
import type { AppContext, Screen } from './context';

function pips(n: number): HTMLElement {
  return h('ol', { class: 'pips' }, ...Array.from({ length: n }, () => h('li', { class: 'pip' })));
}

export function calibScreen(ctx: AppContext): Screen {
  const c = ctx.cfg.calibration;
  const art = h('div', { class: 'figure-wrap' });
  const instruction = h('p', { id: 'calib-step', class: 'instruction', 'aria-live': 'polite' });
  const chestPips = pips(c.chestBreaths);
  const bellyPips = pips(c.bellyBreaths);
  const counts = h(
    'div',
    { class: 'counts' },
    h('div', { class: 'count chest' }, h('span', { class: 'count-label', i18n: 'wave.chest' }), chestPips),
    h('div', { class: 'count belly' }, h('span', { class: 'count-label', i18n: 'wave.belly' }), bellyPips),
  );
  const result = h('p', { id: 'calib-result', class: 'result', role: 'status' });
  const next = button('calib-next', 'calib.playBelly', 'primary');
  const redo = button('calib-redo', 'calib.redo', 'secondary');
  const canvas = h('canvas', { class: 'wave-canvas', role: 'img', 'data-i18n-label': 'wave.label' });
  const el = h(
    'section',
    { class: 'screen calib', 'aria-labelledby': 'calib-title' },
    h(
      'div',
      { class: 'copy' },
      h('h2', { id: 'calib-title', i18n: 'calib.title' }),
      instruction,
      counts,
      result,
      h('div', { class: 'actions' }, next, redo),
    ),
    h(
      'div',
      { class: 'media' },
      art,
      h('div', { class: 'wave' }, canvas, h('span', { class: 'wave-tag chest', i18n: 'wave.chest' }), h('span', { class: 'wave-tag belly', i18n: 'wave.belly' })),
    ),
  );
  let wave: WaveStrip | null = null;
  let shown = '';
  let level = 'l2';

  function fill(list: HTMLElement, n: number): void {
    list.querySelectorAll('.pip').forEach((p, i) => p.classList.toggle('on', i < n));
  }

  function render(p: CalibProgress): void {
    fill(chestPips, p.chest);
    fill(bellyPips, p.belly);
    const zone = p.phase === 'belly' ? 'belly' : 'chest';
    el.dataset.phase = p.phase;
    if (p.phase !== 'done' && shown !== zone) {
      shown = zone;
      art.innerHTML = figure(zone);
    }
    if (p.phase !== 'done') {
      setText(instruction, `calib.${zone}`);
      result.hidden = true;
      next.hidden = true;
      return;
    }
    const r = p.result;
    if (!r || el.dataset.result) return;
    const pass = r.pass;
    level = pass ? 'l1' : 'l2';
    el.dataset.result = pass ? 'pass' : 'fail';
    setText(instruction, 'calib.doneTitle');
    if (pass) setText(result, 'calib.pass', { d: r.difference.toFixed(2) });
    else setText(result, r.failure === 'too-few-breaths' ? 'calib.tooFew' : 'calib.fail');
    setText(next, pass ? 'calib.playBelly' : 'calib.playFirefly');
    result.hidden = false;
    next.hidden = false;
    next.focus();
  }

  function begin(): void {
    const s = ctx.session();
    if (!s) return;
    delete el.dataset.result;
    shown = '';
    render(s.startCalibration());
  }

  next.addEventListener('click', () => ctx.go('level', level));
  redo.addEventListener('click', () => {
    begin();
    redo.focus();
  });

  return {
    id: 'calib',
    el,
    update(u) {
      wave?.push(u.frames);
      if (u.calib) render(u.calib);
      if (u.event.k === 'end' && !el.dataset.result) setText(instruction, 'ready.ended');
    },
    enter() {
      wave ??= createWaveStrip(canvas, ctx.cfg.ui.waveSeconds, ctx.cfg.engine.resampleHz);
      begin();
      return redo;
    },
  };
}

/** Holds the chosen level until P2c brings the games. */
export function levelScreen(ctx: AppContext): Screen {
  const title = h('h2', { id: 'level-title' });
  const recal = button('level-recal', 'calib.again', 'secondary');
  const el = h(
    'section',
    { class: 'screen level', 'aria-labelledby': 'level-title' },
    h('div', { class: 'copy' }, title, h('p', { class: 'lede', i18n: 'play.next' }), h('div', { class: 'actions' }, recal)),
  );
  recal.addEventListener('click', () => ctx.go('calib'));
  return {
    id: 'level',
    el,
    enter(arg) {
      const lvl = arg === 'l1' ? 'l1' : 'l2';
      el.dataset.level = lvl;
      setText(title, `${lvl}.name`);
      return recal;
    },
  };
}
