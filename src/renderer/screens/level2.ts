// S5 Level 2 "Firefly Bend" (PRD 4.1): the current runs only while the player breathes out. The river scrolls past
// Buntal (root arches, current streaks), the berembang tree comes into view near the end, and a thin route line shows
// how far there is to go. Breathing in or holding: the current stops and Buntal sways in place. When the belly is out of
// the picture, at the start or later, the round goes on with the chest wave alone and says so.
import { FireflyLevel } from '../../core/game/l2';
import { button, h, setText } from '../dom';
import type { AppContext, Screen } from './context';
import { placeFish, playShell, stageY } from './play';

const ARCH = `<svg viewBox="0 0 120 220" aria-hidden="true" focusable="false"><path d="M14 220C10 150 22 70 60 40c38 30 50 110 46 180M30 220c2-60 10-110 30-140M90 220c-2-60-10-110-30-140M60 40V0" fill="none" stroke="var(--root)" stroke-width="9" stroke-linecap="round"/><path d="M14 220C10 150 22 70 60 40c38 30 50 110 46 180" fill="none" stroke="var(--far)" stroke-width="3" stroke-linecap="round"/></svg>`;

function treeSvg(): string {
  let dots = '';
  for (let i = 0; i < 34; i++) {
    const a = (i * 2.399) % (Math.PI * 2);
    const r = 30 + ((i * 37) % 90);
    dots += `<circle class="ff ff${i % 5}" cx="${(150 + Math.cos(a) * r * 1.2).toFixed(1)}" cy="${(110 + Math.sin(a) * r * 0.55).toFixed(1)}" r="${2 + (i % 3)}"/>`;
  }
  return `<svg viewBox="0 0 300 320" aria-hidden="true" focusable="false"><path d="M140 320c4-80 2-140 6-190h10c4 50 2 110 6 190z" fill="var(--near)"/><g fill="var(--near)"><ellipse cx="150" cy="110" rx="140" ry="74"/><ellipse cx="90" cy="130" rx="70" ry="44"/><ellipse cx="215" cy="125" rx="74" ry="46"/></g><g fill="var(--firefly)">${dots}</g></svg>`;
}

export function level2Screen(ctx: AppContext): Screen {
  const c = ctx.cfg.level2;
  const fishX = ctx.cfg.level1.fishX;
  let level = new FireflyLevel(c, ctx.cfg.engine.resampleHz);
  const shell = playShell(ctx, 'l2', (f) => {
    const ev = level.step(f, shell.signal.blocking, shell.lost());
    if (ev.bounce) bounce();
    if (ev.done) finish();
  }, draw);
  const { el, stage, fish } = shell;
  shell.countLabel.hidden = true;
  const streaks = h('div', { class: 'streaks' }, ...Array.from({ length: 14 }, (_, i) => h('i', { class: `streak s${i % 4}` })));
  const arches = level.state.gates.map(() => h('div', { class: 'arch', html: ARCH }));
  const tree = h('div', { class: 'goal-tree', html: treeSvg() });
  const route = h('div', { class: 'route', 'aria-hidden': 'true' }, h('span', { class: 'route-fill' }), h('span', { class: 'route-fish' }));
  stage.prepend(streaks, ...arches, tree);
  shell.side.insertBefore(route, shell.side.children[1]);
  const again = button('l2-again', 'play.again', 'primary');
  const toL1 = button('l2-to-l1', 'calib.playBelly', 'secondary');
  shell.endActions.append(again, toL1);
  again.addEventListener('click', () => ctx.go('l2'));
  toL1.addEventListener('click', () => ctx.go('l1'));
  shell.pauseBtn.addEventListener('click', togglePause);
  let lastRate = 0;
  let flowShown: boolean | null = null;
  let captionUntil = 0; // a bounce or chest-only caption stays this long before the flow caption returns
  let chestOnly = false;

  function togglePause(): void {
    if (level.state.done) return;
    level.setUserPause(level.state.pause !== 'user');
  }

  function bounce(): void {
    fish.classList.remove('bounce');
    void fish.offsetWidth;
    fish.classList.add('bounce');
    shell.flash('hiccup');
    ctx.sound.cue('bounce');
    captionUntil = performance.now() + 4000;
    el.dataset.bounces = String(level.state.bounces);
    shell.say('l2.bounce', undefined, 4000);
  }

  function setChestOnly(on: boolean): void {
    chestOnly = on;
    ctx.session()?.setChestOnly(on);
    el.dataset.chestOnly = String(on);
    if (!on) return;
    const ms = ctx.cfg.ui.chestOnlyCaptionMs;
    captionUntil = performance.now() + ms;
    flowShown = null;
    shell.setPause(null, null); // the missing belly no longer holds play; let the caption through
    shell.say('l2.chestOnly', undefined, ms);
  }

  const pct = () => Math.round((level.state.distance / level.state.length) * 100);

  function draw(now: number): void {
    const s = level.state;
    shell.showPause(s.pause, s.done);
    const w = stage.clientWidth;
    const view = ctx.cfg.ui.riverViewUnits;
    const unitPx = w / view;
    placeFish(fish, stage, fishX, stageY(ctx, 0.35), 0.25 + s.current * 0.25);
    fish.classList.toggle('sway', !s.flowing);
    el.dataset.distance = s.distance.toFixed(2);
    el.dataset.flowing = String(s.flowing);
    el.style.setProperty('--current', s.current.toFixed(3));
    // River features sit at river positions; the stage shows `view` units with Buntal at fishX.
    s.gates.forEach((g, i) => {
      const x = fishX * w + (g - s.distance) * unitPx;
      arches[i].style.transform = `translateX(${x.toFixed(1)}px) translateX(-50%)`;
      arches[i].hidden = x < -200 || x > w + 200;
    });
    const tx = fishX * w + (s.length - s.distance) * unitPx;
    tree.style.transform = `translateX(${tx.toFixed(1)}px) translateX(-30%)`;
    // The estuary layers follow the river: the near roots pass at the arches' speed, the far bank barely moves.
    ctx.world.follow(s.distance * unitPx);
    ctx.sound.flow(s.pause || s.done ? 0 : s.current);
    streaks.style.setProperty('--shift', `${(-(s.distance * unitPx) % w).toFixed(1)}px`);
    route.style.setProperty('--p', (s.distance / s.length).toFixed(4));
    setText(shell.count, 'l2.progress', { p: pct() });
    if (!s.pause && !s.done && now > captionUntil && flowShown !== s.flowing) {
      flowShown = s.flowing;
      shell.say(s.flowing ? 'l2.flow' : 'l2.hold', undefined, 60_000);
    }
    if (now - lastRate > 1000) {
      shell.rate();
      lastRate = now;
    }
  }

  function finish(): void {
    const s = level.state;
    el.dataset.done = 'true';
    shell.finish({ level: 'l2', distancePct: pct(), reached: s.reached, breathsOut: s.exhales, ...(chestOnly ? { chestOnly } : {}) });
    ctx.sound.flow(0);
    ctx.sound.cue(s.reached ? 'arrive' : 'end');
    el.dataset.reached = String(s.reached);
    setText(shell.endTitle, s.reached ? 'l2.endReached' : 'l2.endShort', { p: pct() });
    setText(shell.endLine, 'l2.endBreaths', { x: s.exhales });
    toL1.hidden = !ctx.session()?.canPlayBelly || !!ctx.session()?.ready.waistMissing;
    shell.end.hidden = false;
    again.focus();
  }

  return {
    id: 'l2',
    el,
    update(u) {
      if (!chestOnly && !level.state.done && u.ready.waistMissing) setChestOnly(true);
      shell.update(u);
    },
    enter() {
      level = new FireflyLevel(c, ctx.cfg.engine.resampleHz);
      flowShown = null;
      captionUntil = 0;
      delete el.dataset.bounces;
      delete el.dataset.reached;
      shell.start();
      setChestOnly(!!ctx.session()?.ready.waistMissing);
      return shell.pauseBtn;
    },
    leave() {
      shell.stop();
    },
    key(e) {
      if (e.key.toLowerCase() === 'p' && !e.repeat) togglePause();
    },
  };
}
