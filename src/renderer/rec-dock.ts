// While the demo recorder runs (PRD 4.5): a red REC marker with the take time in the header, and a dock in the
// bottom-right corner with a small camera preview and the live strip (chest on top, belly below, a head on each wave
// for the breath right now, and the stable breathing rate or a dash), so one frame shows the person, the signal
// and what it does in the game. The screens' own strips step aside while it shows (CSS, html[data-rec]).
import type { Frame } from '../core/breath';
import type { GameConfig } from '../core/config';
import { h, setText } from './dom';
import { createWaveStrip, type WaveStrip } from './wave';

export interface RecDock {
  /** Shows the marker and the dock; `camera` is the live preview stream, or null (simulation, file, tape). */
  show(camera: MediaStream | null): void;
  /** The camera stream arrives once the live session has started. */
  camera(stream: MediaStream | null): void;
  push(frames: readonly Frame[]): void;
  rate(perMin: number | null): void;
  hide(): void;
}

/** m:ss of a take, for the REC marker. */
export function takeTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function createRecDock(cfg: GameConfig, marker: HTMLElement, clock: HTMLElement, root: HTMLElement): RecDock {
  const video = h('video', { class: 'rec-video', muted: true, autoplay: true, playsinline: true, 'aria-hidden': 'true' });
  video.muted = true;
  const noCam = h('p', { class: 'rec-nocam', i18n: 'rec.noCamera' });
  const canvas = h('canvas', { class: 'wave-canvas', role: 'img', 'data-i18n-label': 'wave.label' });
  const rateValue = h('span', { class: 'rate-value', id: 'rec-rate' });
  const dock = h(
    'aside',
    { id: 'rec-dock', class: 'rec-dock', 'data-i18n-label': 'rec.dockLabel', hidden: true },
    h('div', { class: 'rec-cam' }, video, noCam),
    h(
      'div',
      { class: 'rec-signal' },
      h('div', { class: 'rec-wave' }, canvas, h('span', { class: 'wave-tag chest', i18n: 'wave.chest' }), h('span', { class: 'wave-tag belly', i18n: 'wave.belly' })),
      h('p', { class: 'rate' }, h('span', { class: 'rate-name', i18n: 'play.rate' }), rateValue),
    ),
  );
  root.append(dock);
  let wave: WaveStrip | null = null;
  let timer = 0;

  function camera(stream: MediaStream | null): void {
    if (video.srcObject === stream) return;
    video.srcObject = stream;
    video.hidden = !stream;
    noCam.hidden = !!stream;
    if (stream) void video.play().catch(() => undefined);
  }
  function rate(perMin: number | null): void {
    if (perMin === null) setText(rateValue, 'rate.none');
    else setText(rateValue, 'play.rateValue', { v: Math.round(perMin) });
  }

  return {
    show(stream) {
      const started = Date.now();
      document.documentElement.dataset.rec = 'on';
      marker.hidden = false;
      dock.hidden = false;
      video.hidden = !stream;
      noCam.hidden = !!stream;
      camera(stream);
      rate(null);
      clock.textContent = takeTime(0);
      clearInterval(timer);
      timer = window.setInterval(() => (clock.textContent = takeTime(Date.now() - started)), 1000);
      wave ??= createWaveStrip(canvas, cfg.recorder.waveSeconds, cfg.engine.resampleHz);
      wave.clear();
    },
    camera(stream) {
      if (!dock.hidden) camera(stream);
    },
    push(frames) {
      if (!dock.hidden && frames.length) wave?.push(frames);
    },
    rate(perMin) {
      if (!dock.hidden) rate(perMin);
    },
    hide() {
      clearInterval(timer);
      delete document.documentElement.dataset.rec;
      marker.hidden = true;
      dock.hidden = true;
      camera(null);
    },
  };
}
