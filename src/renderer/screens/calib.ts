// S3 Calibration (PRD 4.1): three chest breaths, then three belly breaths, then the honest result. Pass leads to
// Level 1 "Belly", fail to Level 2 "Firefly Bend". [Redo] is always there.
import { figure } from '../art';
import { button, h, setText } from '../dom';
import { createWaveStrip, type WaveStrip } from '../wave';
import { haltCause } from '../../core/halt';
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
  let lastError: number | null = null;
  let ended = false; // the input is gone: the second button leads back to Ready instead of a run that can't count
  let level: 'l1' | 'l2' = 'l2';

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
    ended = false;
    lastError = null;
    setText(redo, 'calib.redo');
    shown = '';
    render(s.startCalibration());
  }

  next.addEventListener('click', () => ctx.go(level));
  redo.addEventListener('click', () => {
    if (ended) return void ctx.go('ready');
    begin();
    redo.focus();
  });

  return {
    id: 'calib',
    el,
    update(u) {
      wave?.push(u.frames);
      if (u.calib) render(u.calib);
      if (u.event.k === 'error') lastError = u.event.code;
      if (u.event.k !== 'end') return;
      ended = true;
      setText(redo, 'halt.retry');
      if (el.dataset.result) return;
      const cause = u.event.reason === 'error' ? haltCause(ctx.cfg, lastError) : null;
      setText(instruction, cause ? `halt.cause.${cause}` : 'ready.ended', { code: lastError ?? '' });
      redo.focus();
    },
    enter() {
      wave ??= createWaveStrip(canvas, ctx.cfg.ui.waveSeconds, ctx.cfg.engine.resampleHz);
      begin();
      return redo;
    },
  };
}
