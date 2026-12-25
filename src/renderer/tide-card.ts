// S6 Tide card (PRD 4.1): sits in the level's end panel. Three plain lines (score, belly breaths n/N, breathing rate
// from stable readings only), the last 60 s of both waves (chest on top with a solid line, belly below with a dotted
// line, each labelled in text), and Save card, which draws the same card as a PNG and sends it with its JSON.
import { t, type Lang } from '../core/i18n';
import type { TideCard } from '../core/tide';
import { button, h, setText } from './dom';
import type { AppContext } from './screens/context';

export interface TideView {
  el: HTMLElement;
  save: HTMLButtonElement;
  done: HTMLButtonElement;
  show(card: TideCard): void;
}

/** Text lines of a card in a language: shared by the on-screen card and the saved PNG. */
export function cardLines(card: TideCard, lang: Lang): string[] {
  const lines: string[] = [];
  if (card.level === 'l1') lines.push(t(lang, 'tide.plankton', { n: card.plankton ?? 0 }));
  else lines.push(t(lang, 'tide.distance', { p: card.distancePct ?? 0 }));
  if (card.belly) lines.push(t(lang, 'tide.bellyBreaths', { n: card.belly.n, total: card.belly.total }));
  else lines.push(t(lang, card.chestOnly ? 'tide.bellyChestOnly' : 'tide.bellyUnknown'));
  lines.push(card.rate ? t(lang, 'tide.rate', { start: Math.round(card.rate.start), end: Math.round(card.rate.end) }) : t(lang, 'tide.noStableRate'));
  return lines;
}

interface WaveStyle {
  chest: string;
  belly: string;
  grid: string;
  width: number;
}

/** Draws both waves in a box: chest in the top half (solid), belly in the bottom half (dotted), each scaled to its peak. */
export function drawTideWaves(c: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, card: TideCard, s: WaveStyle): void {
  const half = box.h / 2;
  c.save();
  c.lineWidth = 1;
  c.strokeStyle = s.grid;
  c.setLineDash([]);
  c.beginPath();
  c.moveTo(box.x, box.y + half);
  c.lineTo(box.x + box.w, box.y + half);
  c.stroke();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.lineWidth = s.width;
  const lane = (xs: number[], top: number, colour: string, dash: number[]) => {
    if (xs.length < 2) return;
    const peak = xs.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const scale = peak > 0 ? (half * 0.4) / peak : 0;
    const mid = top + half / 2;
    c.strokeStyle = colour;
    c.setLineDash(dash);
    c.beginPath();
    xs.forEach((v, i) => {
      const x = box.x + (i / (xs.length - 1)) * box.w;
      const y = mid - v * scale;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    });
    c.stroke();
  };
  lane(card.chart.chest, box.y, s.chest, []);
  lane(card.chart.belly, box.y + half, s.belly, [s.width * 0.4, s.width * 2.6]);
  c.restore();
}

function tokens(): { [k: string]: string } {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  return { ink: v('--ink'), panel: v('--card-bg'), cream: v('--cream'), soft: v('--cream-soft'), sand: v('--sand'), amber: v('--amber'), line: v('--line'), chest: v('--wave-chest'), belly: v('--wave-belly'), glow: v('--sky-low') };
}

/** The saved card as a PNG data URL, drawn from the same data and tokens as the screen (light text on the dusk ink). */
export function cardPng(card: TideCard, lang: Lang, title: string, width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  if (!c) return '';
  const k = tokens();
  const pad = Math.round(width * 0.06);
  c.fillStyle = k.ink;
  c.fillRect(0, 0, width, height);
  // A low amber horizon, as in the estuary: the one bit of colour behind the text.
  const g = c.createLinearGradient(0, height * 0.55, 0, height);
  g.addColorStop(0, k.ink);
  g.addColorStop(1, k.glow);
  c.globalAlpha = 0.3;
  c.fillStyle = g;
  c.fillRect(0, height * 0.55, width, height * 0.45);
  c.globalAlpha = 1;
  const font = (weight: number, px: number) => `${weight} ${px}px Figtree, system-ui, sans-serif`;
  c.textBaseline = 'alphabetic';
  c.fillStyle = k.sand;
  c.font = font(850, 44);
  c.fillText(t(lang, 'app.name'), pad, pad + 36);
  c.fillStyle = k.soft;
  c.font = font(500, 22);
  const when = new Date(card.endedAt);
  const meta = `${t(lang, `${card.level}.name`)}, ${when.toLocaleDateString(lang === 'ms' ? 'ms-MY' : 'en-GB')}`;
  c.fillText(meta, width - pad - c.measureText(meta).width, pad + 30);
  c.fillStyle = k.cream;
  c.font = font(750, 40);
  c.fillText(title, pad, pad + 120, width - pad * 2);
  c.font = font(500, 26);
  cardLines(card, lang).forEach((line, i) => c.fillText(line, pad, pad + 180 + i * 40, width - pad * 2));
  const box = { x: pad + 90, y: pad + 320, w: width - pad * 2 - 90, h: height - pad * 2 - 340 };
  c.font = font(650, 20);
  c.fillStyle = k.chest;
  c.fillText(t(lang, 'tide.chest'), pad, box.y + box.h / 4 + 7);
  c.fillStyle = k.belly;
  c.fillText(t(lang, 'tide.belly'), pad, box.y + (box.h * 3) / 4 + 7);
  drawTideWaves(c, box, card, { chest: k.chest, belly: k.belly, grid: k.line, width: 3.5 });
  c.fillStyle = k.soft;
  c.font = font(500, 18);
  c.fillText(t(lang, 'tide.ago', { s: card.chart.seconds }), box.x, box.y + box.h + 28);
  const now = t(lang, 'tide.now');
  c.fillText(now, box.x + box.w - c.measureText(now).width, box.y + box.h + 28);
  return canvas.toDataURL('image/png');
}

export function tideView(ctx: AppContext, id: 'l1' | 'l2', title: () => string): TideView {
  const list = h('ul', { class: 'tide-lines', id: `${id}-tide-lines` });
  const canvas = h('canvas', { class: 'tide-canvas', id: `${id}-tide-chart`, role: 'img', 'data-i18n-label': 'tide.chartLabel' });
  const ago = h('span', { class: 'tide-ago' });
  const save = button(`${id}-save`, 'tide.save', 'secondary');
  const done = button(`${id}-done`, 'tide.done', 'quiet');
  const status = h('p', { class: 'notice tide-status', role: 'status', id: `${id}-save-status` });
  const el = h(
    'div',
    { class: 'tide', 'aria-labelledby': `${id}-tide-title` },
    h('h3', { id: `${id}-tide-title`, i18n: 'tide.title' }),
    list,
    h(
      'figure',
      { class: 'tide-chart' },
      h('span', { class: 'wave-tag chest', i18n: 'wave.chest' }),
      h('span', { class: 'wave-tag belly', i18n: 'wave.belly' }),
      canvas,
      h('figcaption', { class: 'tide-axis' }, ago, h('span', { i18n: 'tide.now' })),
    ),
    status,
  );
  let card: TideCard | null = null;

  function renderLines(): void {
    if (!card) return;
    const lang = ctx.lang();
    const lines = cardLines(card, lang);
    list.replaceChildren(...lines.map((line) => h('li', {}, line)));
  }

  function draw(): void {
    if (!card) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.round(canvas.clientWidth * dpr);
    const hh = Math.round(canvas.clientHeight * dpr);
    if (!w || !hh) return;
    canvas.width = w;
    canvas.height = hh;
    const c = canvas.getContext('2d');
    if (!c) return;
    const k = tokens();
    drawTideWaves(c, { x: 0, y: 0, w, h: hh }, card, { chest: k.chest, belly: k.belly, grid: k.line, width: 2.5 * dpr });
  }

  // The lines are data, not data-i18n text: a language switch or a contrast change redraws them.
  const relabel = new MutationObserver(() => {
    renderLines();
    draw();
  });
  relabel.observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'data-contrast'] });

  save.addEventListener('click', async () => {
    if (!card || !ctx.bridge.card) return;
    const png = cardPng(card, ctx.lang(), title(), ctx.cfg.card.pngWidth, ctx.cfg.card.pngHeight);
    const r = await ctx.bridge.card.save({ png, card });
    if (r.ok && r.name) setText(status, 'tide.saved', { name: r.name });
    else if (r.canceled) setText(status, 'tide.notSaved');
    else setText(status, 'tide.saveFailed');
  });

  return {
    el,
    save,
    done,
    show(next) {
      card = next;
      // Save and Done join the panel after the screen was translated: give them their text now.
      setText(save, 'tide.save');
      setText(done, 'tide.done');
      el.dataset.card = JSON.stringify({ belly: next.belly, chestOnly: next.chestOnly, rate: next.rate, points: next.chart.chest.length });
      setText(ago, 'tide.ago', { s: next.chart.seconds });
      setText(status, ctx.bridge.card ? 'tide.discard' : 'web.notKept');
      save.hidden = !ctx.bridge.card;
      renderLines();
      requestAnimationFrame(draw);
    },
  };
}
