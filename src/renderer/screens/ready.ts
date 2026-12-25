// S2 Ready & framing (PRD 4.1). Live: device readiness check first (before the camera opens), API key entry when none
// is saved (a blocked check is a warning with a way on), then the camera preview with the head and waistline guide. Every mode: the two gate meters (steady picture,
// flowing belly wave), the ValidationStatus message, the waistline hint, and the live two-wave strip. When the belly stays
// out of the picture while the chest wave flows, Firefly Bend is offered on the chest wave alone.
import { GUIDE } from '../art';
import { button, h, setText, translate } from '../dom';
import { createWaveStrip, type WaveStrip } from '../wave';
import { haltCause } from '../../core/halt';
import type { SessionUpdate } from '../session';
import type { AppContext, Screen } from './context';

function meter(id: string, labelKey: string): { el: HTMLElement; bar: HTMLElement; value: HTMLElement } {
  const bar = h('span', { class: 'meter-fill' });
  const value = h('span', { class: 'meter-value' });
  const el = h(
    'div',
    { class: 'meter', id },
    h('span', { class: 'meter-label', i18n: labelKey }),
    value,
    h('span', { class: 'meter-track', role: 'presentation' }, bar),
  );
  return { el, bar, value };
}

export function readyScreen(ctx: AppContext): Screen {
  const r = ctx.cfg.ready;
  const video = h('video', { class: 'preview-video', muted: true, playsinline: true, autoplay: true });
  const noCam = h('p', { class: 'preview-empty', i18n: 'ready.noCamera' });
  const preview = h(
    'figure',
    { class: 'preview' },
    video,
    noCam,
    h('div', { class: 'preview-guide', html: GUIDE }),
    h('span', { class: 'guide-label head', i18n: 'ready.headLabel' }),
    h('span', { class: 'guide-label waist', i18n: 'ready.waistLabel' }),
  );
  const canvas = h('canvas', { class: 'wave-canvas', role: 'img', 'data-i18n-label': 'wave.label' });
  const strip = h(
    'div',
    { class: 'wave' },
    canvas,
    h('span', { class: 'wave-tag chest', i18n: 'wave.chest' }),
    h('span', { class: 'wave-tag belly', i18n: 'wave.belly' }),
  );
  const steady = meter('meter-steady', 'ready.steady');
  const flow = meter('meter-flow', 'ready.bellyWave');
  const status = h('p', { id: 'ready-status', class: 'status', role: 'status' });
  const check = h('p', { id: 'ready-check', class: 'status' });
  const keyInput = h('input', { id: 'key-input', type: 'password', autocomplete: 'off', spellcheck: 'false', 'data-i18n-label': 'ready.keyTitle' });
  const keySave = button('key-save', 'ready.keySave', 'primary');
  const keyForm = h(
    'form',
    { class: 'key-form', hidden: true },
    h('label', { for: 'key-input', i18n: 'ready.keyTitle' }),
    h('div', { class: 'key-row' }, keyInput, keySave),
    h('p', { class: 'fineprint', i18n: 'ready.keyHelp' }),
  );
  const go = button('ready-go', 'ready.continue', 'primary');
  const chestOnly = button('ready-chest-only', 'ready.playChestOnly', 'primary');
  chestOnly.hidden = true;
  const anyway = button('ready-anyway', 'ready.openAnyway', 'primary');
  anyway.hidden = true;
  const retry = button('ready-retry', 'halt.retry', 'primary');
  retry.hidden = true;
  const trySim = button('ready-try-sim', 'welcome.trySim', 'secondary');
  const el = h(
    'section',
    { class: 'screen ready', 'aria-labelledby': 'ready-title' },
    h('div', { class: 'media' }, preview, strip),
    h(
      'div',
      { class: 'copy' },
      h('h2', { id: 'ready-title', i18n: 'ready.title' }),
      h('p', { class: 'tip', i18n: 'ready.tip' }),
      check,
      keyForm,
      h('div', { class: 'meters' }, steady.el, flow.el),
      status,
      h('div', { class: 'actions' }, go, chestOnly, anyway, retry, trySim),
    ),
  );
  let wave: WaveStrip | null = null;
  let token = 0;
  let lastError: number | null = null;
  go.addEventListener('click', () => ctx.go('calib'));
  chestOnly.addEventListener('click', () => ctx.go('l2'));
  retry.addEventListener('click', () => ctx.go('ready'));
  trySim.addEventListener('click', async () => {
    await ctx.stopSession();
    ctx.setMode('sim');
    ctx.go('consent');
  });

  function show(m: ReturnType<typeof meter>, s: number, total: number): void {
    const done = Math.min(s, total);
    m.bar.style.transform = `scaleX(${done / total})`;
    m.el.classList.toggle('done', s >= total);
    setText(m.value, 'ready.seconds', { s: Math.floor(done), total });
  }

  /** One way on at a time: calibration, or Firefly Bend while the belly is out of the picture. Focus follows it, and
   * the strip then draws the chest wave alone, so the player sees the wave the offer is about. */
  function offerChestOnly(on: boolean): void {
    if (chestOnly.hidden !== on) return;
    const focused = document.activeElement === go || document.activeElement === chestOnly;
    chestOnly.hidden = !on;
    go.hidden = on;
    ctx.session()?.setChestOnly(on);
    if (on) chestOnly.focus();
    else if (focused && !go.disabled) go.focus();
  }

  /** The input ended with an error: say which one, and offer a fresh start (the camera opens only on the player's yes). */
  function failed(): void {
    const cause = haltCause(ctx.cfg, lastError);
    if (cause) setText(status, `halt.cause.${cause}`, { code: lastError ?? '' });
    else setText(status, 'source.error.live-failed');
    go.hidden = true;
    retry.hidden = false;
    trySim.hidden = ctx.mode() === 'sim';
    retry.focus();
  }

  function update(u: SessionUpdate): void {
    if (u.event.k === 'error') lastError = u.event.code;
    offerChestOnly(u.ready.chestOnlyOffer);
    wave?.push(u.frames);
    show(steady, u.ready.okS, r.validationOkSeconds);
    show(flow, u.ready.flowingS, r.lowerTraceFlowingSeconds);
    if (u.event.k === 'end') return u.event.reason === 'error' ? failed() : setText(status, 'ready.ended');
    if (u.event.k === 'error') return;
    if (u.ready.chestOnlyOffer) setText(status, 'ready.chestOnly');
    else if (u.ready.waistMissing) setText(status, 'ready.waistMissing');
    else if (u.ready.code !== null && u.ready.code !== 0) setText(status, `validation.${u.ready.code}`);
    else setText(status, u.ready.passed ? 'ready.passed' : 'ready.watching');
    if (u.ready.passed && go.disabled) {
      go.disabled = false;
      if (!go.hidden) go.focus();
    }
  }

  /** A blocked check is not the last word: it opens a camera of its own in the main process, while play uses the camera
   * the window opens. So the player may go on, and the camera stays off until they say so. */
  async function askAnyway(): Promise<void> {
    setText(status, 'ready.cameraOff');
    go.hidden = true;
    anyway.hidden = trySim.hidden = false;
    anyway.focus();
    await new Promise<void>((resolve) => {
      anyway.onclick = () => resolve();
    });
    closeAnyway();
    trySim.hidden = true;
    setText(status, 'ready.starting');
  }

  function closeAnyway(): void {
    anyway.onclick = null;
    anyway.hidden = true;
    go.hidden = false;
  }

  /** Live: key, then readiness, then camera. Returns false when the player left this screen on the way. */
  async function prepareLive(my: number): Promise<boolean> {
    if ((await ctx.bridge.key.status()) === 'none') {
      keyForm.hidden = false;
      keyInput.focus();
      await new Promise<void>((resolve) => {
        keyForm.onsubmit = async (e) => {
          e.preventDefault();
          if (keyInput.value.trim() && (await ctx.bridge.key.set(keyInput.value.trim()))) {
            keyInput.value = '';
            keyForm.hidden = true;
            resolve();
          }
        };
      });
      if (my !== token) return false;
    }
    setText(check, 'ready.checking');
    const res = await ctx.bridge.readiness();
    if (my !== token) return false;
    const warn = (r.warnVerdicts as string[]).includes(res.verdict);
    if (warn) setText(check, `ready.${res.verdict}`, { reason: res.reason });
    check.hidden = !warn;
    if (res.verdict === 'blocked') await askAnyway();
    return my === token;
  }

  return {
    id: 'ready',
    el,
    update,
    async enter() {
      const my = ++token;
      const live = ctx.mode() === 'live';
      go.disabled = true;
      offerChestOnly(false);
      closeAnyway();
      retry.hidden = true;
      lastError = null;
      trySim.hidden = true;
      keyForm.hidden = true;
      check.hidden = !live;
      video.hidden = !live;
      noCam.hidden = live;
      wave ??= createWaveStrip(canvas, ctx.cfg.ui.waveSeconds, ctx.cfg.engine.resampleHz);
      wave.clear();
      show(steady, 0, r.validationOkSeconds);
      show(flow, 0, r.lowerTraceFlowingSeconds);
      setText(status, 'ready.starting');
      translate(el, ctx.lang());
      if (live && !(await prepareLive(my))) return null;
      const err = await ctx.startSession();
      if (my !== token) return null;
      if (err) {
        if (!retry.hidden) return retry; // the error event already named the cause
        setText(status, err);
        trySim.hidden = ctx.mode() === 'sim';
        return trySim.hidden ? null : trySim;
      }
      const stream = ctx.session()?.controller.preview() ?? null;
      if (stream) {
        video.srcObject = stream;
        void video.play().catch(() => undefined);
      }
      return null;
    },
    leave() {
      token++;
      keyForm.onsubmit = anyway.onclick = null;
      video.srcObject = null;
    },
  };
}
