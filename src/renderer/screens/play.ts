// The shell both levels share (PRD 4.1 S4-S5): a full-window stage over the estuary, the level name and goal, the
// count, the breathing rate (stable readings only, PRD 4.3 step 7), the live two-wave strip, a caption line for what
// just happened, Pause (button or P), and the end panel. Esc is not handled here: it stops the session everywhere.
import type { Frame } from '../../core/breath';
import { haltCause } from '../../core/halt';
import { lostWave, SignalWatch, type LostWave, type PauseReason } from '../../core/game/common';
import { TideTracker, type TideResult } from '../../core/tide';
import { BUNTAL, SIGNAL_CUT } from '../art';
import { button, h, setText } from '../dom';
import { FramePlayer } from '../frame-player';
import type { SessionUpdate } from '../session';
import { tideView } from '../tide-card';
import { createWaveStrip, type WaveStrip } from '../wave';
import type { AppContext } from './context';

export interface PlayShell {
  el: HTMLElement;
  stage: HTMLElement;
  /** Right-hand HUD column (count, rate, Pause). */
  side: HTMLElement;
  fish: HTMLElement;
  count: HTMLElement;
  countLabel: HTMLElement;
  caption: HTMLElement;
  captionWrap: HTMLElement;
  pauseBtn: HTMLButtonElement;
  end: HTMLElement;
  endTitle: HTMLElement;
  endLine: HTMLElement;
  endActions: HTMLElement;
  signal: SignalWatch;
  /** Shows a short-lived face on Buntal (hiccup); otherwise the face follows play: calm, or sleepy while paused. */
  flash(mood: 'hiccup'): void;
  /** Shows a caption for `ms` (the latest one wins); pause captions stay until play resumes. */
  say(key: string, vars?: Record<string, string | number>, ms?: number): void;
  setPause(reason: PauseReason | null, code: number | null): void;
  /** The wave this level needs and does not get (Level 1 needs the belly, both need the chest), else null. */
  lost(): LostWave | null;
  /** Shows why play waits: the level's own reason, or, when no frames arrive, the missing wave or a silent input. */
  showPause(own: PauseReason | null, done: boolean): void;
  update(u: SessionUpdate): void;
  start(): void;
  /** Round over: clears the caption for good (a language switch must not bring it back), hides Pause and shows the
   * tide card (S6) for this round in the end panel. */
  finish(result: TideResult): void;
  stop(): void;
  /** True once the input ended on its own during play and the halt panel shows (P3e). */
  halted(): boolean;
  rate(): void;
}

export function playShell(
  ctx: AppContext,
  id: 'l1' | 'l2',
  onFrame: (f: Frame) => void,
  onTick: (nowMs: number) => void,
): PlayShell {
  const ui = ctx.cfg.ui;
  const stage = h('div', { class: 'stage-play', 'aria-hidden': 'true' });
  const fish = h('div', { class: 'fish', html: BUNTAL });
  stage.append(fish);
  const count = h('span', { class: 'count-value', id: `${id}-count` }, '0');
  const countLabel = h('span', { class: 'count-name' });
  const rateValue = h('span', { class: 'rate-value', id: `${id}-rate` });
  const caption = h('p', { class: 'caption', id: `${id}-caption`, 'aria-live': 'polite' });
  const pauseBtn = button(`${id}-pause`, 'play.pause', 'quiet');
  const pauseHint = h('p', { class: 'pause-hint', i18n: ctx.bridge.web ? 'web.pauseHint' : 'play.pauseHint' });
  const canvas = h('canvas', { class: 'wave-canvas', role: 'img', 'data-i18n-label': 'wave.label' });
  const side = h(
    'div',
    { class: 'hud-side' },
    h('p', { class: 'tally' }, count, countLabel),
    h('p', { class: 'rate' }, h('span', { class: 'rate-name', i18n: 'play.rate' }), rateValue),
    pauseBtn,
  );
  const endTitle = h('h2', { id: `${id}-end-title` });
  const endLine = h('p', { class: 'end-line' });
  const endActions = h('div', { class: 'actions' });
  const tracker = new TideTracker(ctx.cfg);
  const tide = tideView(ctx, id, () => endTitle.textContent ?? '');
  // Done ends the session (camera off) and goes back to Welcome; without Save card the round is gone.
  tide.done.addEventListener('click', () => void ctx.stopSession());
  const end = h(
    'div',
    { class: 'end-panel', id: `${id}-end`, role: 'dialog', 'aria-labelledby': `${id}-end-title`, hidden: true },
    h('div', { class: 'end-head' }, endTitle, endLine),
    tide.el,
    endActions,
  );
  // The input ended on its own mid-round (SDK error, or a recording ran out): play stops and says why (P3e).
  const haltTitle = h('h2', { id: `${id}-halt-title`, i18n: 'halt.title' });
  const haltLine = h('p', { class: 'end-line', id: `${id}-halt-line` });
  const haltRetry = button(`${id}-halt-retry`, 'halt.retry', 'primary');
  const haltBack = button(`${id}-halt-back`, 'halt.back', 'secondary');
  haltRetry.addEventListener('click', () => ctx.go('ready'));
  haltBack.addEventListener('click', () => void ctx.stopSession(''));
  const halt = h(
    'div',
    { class: 'end-panel halt-panel', id: `${id}-halt`, role: 'alertdialog', 'aria-labelledby': `${id}-halt-title`, 'aria-describedby': `${id}-halt-line`, hidden: true },
    h('div', { class: 'halt-head', html: SIGNAL_CUT }, haltTitle),
    haltLine,
    h('div', { class: 'actions' }, haltRetry, haltBack),
  );
  const captionWrap = h('div', { class: 'caption-wrap' }, caption, pauseHint);
  const el = h(
    'section',
    { class: `screen play ${id}`, 'aria-labelledby': `${id}-title`, 'data-level': id },
    stage,
    h(
      'div',
      { class: 'hud' },
      h('div', { class: 'hud-title' }, h('h2', { id: `${id}-title`, i18n: `${id}.name` }), h('p', { class: 'goal', i18n: `${id}.goal` })),
      side,
    ),
    h(
      'div',
      { class: 'hud-low' },
      h('div', { class: 'wave' }, canvas, h('span', { class: 'wave-tag chest', i18n: 'wave.chest' }), h('span', { class: 'wave-tag belly', i18n: 'wave.belly' })),
      captionWrap,
    ),
    end,
    halt,
  );
  let wave: WaveStrip | null = null;
  let captionUntil = 0;
  let pausedKey = '';
  let over = false;
  let flashUntil = 0;
  let halted = false;
  let lastError: number | null = null;
  let lost: LostWave | null = null;
  const setMood = (now: number): void => {
    const mood = now < flashUntil ? 'hiccup' : el.dataset.pause ? 'sleepy' : 'calm';
    if (fish.dataset.mood !== mood) fish.dataset.mood = mood;
  };
  const clearCaption = (): void => {
    caption.textContent = '';
    delete caption.dataset.i18n;
    delete caption.dataset.vars;
    captionUntil = 0;
  };
  const signal = new SignalWatch(ctx.cfg.level1.pauseInvalidS);
  const player = new FramePlayer(
    { hz: ctx.cfg.engine.resampleHz, lagFrames: ui.playbackLagFrames, maxLagFrames: ui.maxLagFrames, stalledS: ui.stalledInputS },
    onFrame,
    (now) => {
      if (!pausedKey && captionUntil && now > captionUntil) clearCaption();
      onTick(now);
      setMood(now);
    },
  );

  const shell: PlayShell = {
    el, stage, side, fish, count, countLabel, caption, captionWrap, pauseBtn, end, endTitle, endLine, endActions, signal,
    flash() {
      flashUntil = performance.now() + ui.moodHiccupMs;
      fish.dataset.mood = 'hiccup';
    },
    say(key, vars, ms = 3500) {
      if (pausedKey || over) return;
      setText(caption, key, vars);
      captionUntil = performance.now() + ms;
    },
    setPause(reason, code) {
      el.dataset.pause = reason ?? '';
      const key = reason === 'signal' && code === null ? 'play.paused.stalled' : reason ? `play.paused.${reason}` : '';
      const vars = reason === 'signal' && code !== null ? { reason: validationText(code) } : undefined;
      const sig = reason ? key + JSON.stringify(vars ?? '') : '';
      if (sig === pausedKey) return;
      pausedKey = sig;
      if (reason) setText(caption, key, vars);
      else clearCaption();
      setText(pauseBtn, reason === 'user' ? 'play.resume' : 'play.pause');
    },
    lost: () => lost,
    showPause(own, done) {
      if (done) shell.setPause(null, null);
      else if (player.stalled) shell.setPause(lost ?? 'signal', null);
      else shell.setPause(own, signal.blocking);
    },
    update(u) {
      lost = lostWave(u.ready, id === 'l1');
      if (u.event.k === 'error') lastError = u.event.code;
      if (u.event.k === 'end' && u.event.reason !== 'stopped' && !over && !halted) return haltPlay(u.event.reason);
      if (u.event.k === 'validation') signal.validation(u.event.code, u.event.at);
      else signal.tick(u.event.at);
      if (!over) {
        tracker.frames(u.frames);
        if (u.event.k === 'metrics') tracker.rate(u.event.rate);
        tracker.breaths(u.breaths, u.frames.at(-1)?.lead ?? null);
      }
      wave?.push(u.frames);
      player.push(u.frames);
    },
    start() {
      wave ??= createWaveStrip(canvas, ui.waveSeconds, ctx.cfg.engine.resampleHz);
      end.hidden = true;
      halt.hidden = true;
      halted = false;
      lost = null;
      lastError = null;
      delete el.dataset.halt;
      el.dataset.done = '';
      pausedKey = '';
      over = false;
      clearCaption();
      pauseBtn.hidden = false;
      pauseHint.hidden = false;
      flashUntil = 0;
      fish.dataset.mood = 'calm';
      tracker.reset();
      player.start();
      ctx.sound.pad(true);
      shell.rate();
    },
    finish(result) {
      over = true;
      clearCaption();
      pauseBtn.hidden = true;
      pauseHint.hidden = true;
      if (!endActions.contains(tide.save)) endActions.append(tide.save, tide.done);
      tide.show(tracker.card(result, new Date()));
    },
    stop() {
      player.stop();
      ctx.sound.quiet();
    },
    halted: () => halted,
    rate() {
      const r = ctx.session()?.rate ?? null;
      if (r === null) setText(rateValue, 'play.rateNone');
      else setText(rateValue, 'play.rateValue', { v: Math.round(r) });
    },
  };

  function haltPlay(reason: 'complete' | 'error'): void {
    const cause = reason === 'complete' ? 'recording' : (haltCause(ctx.cfg, lastError) ?? 'other');
    halted = true;
    player.stop();
    ctx.sound.quiet();
    pausedKey = '';
    clearCaption();
    pauseBtn.hidden = true;
    pauseHint.hidden = true;
    el.dataset.halt = cause;
    setText(rateValue, 'halt.rate'); // no input, no rate: the last reading must not stay up as if live
    fish.dataset.mood = 'sleepy';
    setText(haltLine, `halt.cause.${cause}`, { code: lastError ?? '' });
    halt.hidden = false;
    ctx.interrupted(id, cause);
    haltRetry.focus();
  }

  function validationText(code: number): string {
    // The friendly ValidationStatus line in the current language (lang/*.json, PRD 4.2).
    const probe = h('span');
    setText(probe, `validation.${code}`);
    return probe.textContent ?? '';
  }

  return shell;
}

/** Vertical position of Buntal on the stage for a height 0..1, as a fraction of the stage height from the top. */
export function stageY(ctx: AppContext, y: number): number {
  const { stageRestY, stageTopY } = ctx.cfg.ui;
  return stageRestY + (stageTopY - stageRestY) * y;
}

/** Applies height and puff to the Buntal element with transforms only (no layout, no filters). */
export function placeFish(fish: HTMLElement, stage: HTMLElement, xFrac: number, yFrac: number, puff: number): void {
  const w = stage.clientWidth;
  const hgt = stage.clientHeight;
  fish.style.transform = `translate(${(xFrac * w).toFixed(1)}px, ${(yFrac * hgt).toFixed(1)}px) translate(-50%, -50%)`;
  fish.style.setProperty('--puff', puff.toFixed(3));
  fish.classList.toggle('spiky', puff > 0.7);
}
