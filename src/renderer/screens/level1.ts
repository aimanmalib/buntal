// S4 Level 1 "Belly" (PRD 4.1): Buntal rises with belly-led breaths and eats the plankton clusters that drift in at
// the player's own pace. A chest-led breath gives a hiccup (wobble, small bubbles, caption) and no lift.
import { BellyLevel } from '../../core/game/l1';
import { button, h, setText } from '../dom';
import type { AppContext, Screen } from './context';
import { placeFish, playShell, stageY } from './play';

export function level1Screen(ctx: AppContext): Screen {
  const c = ctx.cfg.level1;
  let level = new BellyLevel(c, ctx.cfg.engine.resampleHz);
  const dots = new Map<number, HTMLElement>();
  const shell = playShell(ctx, 'l1', (f) => {
    const ev = level.step(f, shell.signal.blocking);
    if (ev.hiccup) hiccup();
    for (const id of ev.eaten) dots.get(id)?.classList.add('eaten');
    if (ev.eaten.length) {
      bump();
      ctx.sound.cue('eat');
    }
    if (ev.done) finish();
  }, draw);
  const { el, stage, fish } = shell;
  setText(shell.countLabel, 'play.plankton');
  const toL2 = button('l1-to-l2', 'calib.playFirefly', 'primary');
  const again = button('l1-again', 'play.again', 'secondary');
  const recal = button('l1-recal', 'play.recalibrate', 'quiet');
  shell.endActions.append(toL2, again, recal);
  toL2.addEventListener('click', () => ctx.go('l2'));
  again.addEventListener('click', () => ctx.go('l1'));
  recal.addEventListener('click', () => ctx.go('calib'));
  shell.pauseBtn.addEventListener('click', togglePause);
  let lastRate = 0;

  function togglePause(): void {
    if (level.state.done) return;
    level.setUserPause(level.state.pause !== 'user');
  }

  function hiccup(): void {
    fish.classList.remove('hiccup');
    void fish.offsetWidth; // restart the wobble
    fish.classList.add('hiccup');
    shell.flash('hiccup');
    ctx.sound.cue('hiccup');
    const bubbles = h('span', { class: 'bubbles' }, h('i'), h('i'), h('i'));
    fish.append(bubbles);
    setTimeout(() => bubbles.remove(), 1600);
    el.dataset.hiccups = String(level.state.hiccups);
    shell.say('l1.chestCaption');
  }

  function bump(): void {
    shell.count.textContent = String(level.state.eaten);
    shell.count.classList.remove('bump');
    void shell.count.offsetWidth;
    shell.count.classList.add('bump');
  }

  function draw(now: number): void {
    const s = level.state;
    const stalled = shell.stalled() && !s.done;
    shell.setPause(s.done ? null : stalled ? 'signal' : s.pause, stalled ? null : shell.signal.blocking);
    placeFish(fish, stage, c.fishX, stageY(ctx, s.y), s.puff);
    el.dataset.y = s.y.toFixed(2);
    el.dataset.eaten = String(s.eaten);
    const w = stage.clientWidth;
    const hgt = stage.clientHeight;
    const live = new Set<number>();
    for (const p of s.plankton) {
      if (p.x > 1.05) continue;
      live.add(p.id);
      let dot = dots.get(p.id);
      if (!dot) {
        dot = h('span', { class: 'plankton-dot' });
        dots.set(p.id, dot);
        stage.append(dot);
      }
      dot.style.transform = `translate(${(p.x * w).toFixed(1)}px, ${(stageY(ctx, p.y) * hgt).toFixed(1)}px)`;
    }
    // Eaten plankton keep drifting while their pop animation fades them out; they leave with the rest.
    for (const [id, dot] of dots) {
      if (live.has(id)) continue;
      dot.remove();
      dots.delete(id);
    }
    if (now - lastRate > 1000) {
      shell.rate();
      lastRate = now;
    }
  }

  function finish(): void {
    const s = level.state;
    el.dataset.done = 'true';
    shell.finish();
    ctx.sound.cue('end');
    setText(shell.endTitle, 'l1.end', { n: s.eaten });
    setText(shell.endLine, 'l1.endBreaths', { b: s.bellyBreaths, n: s.breaths });
    shell.end.hidden = false;
    toL2.focus();
  }

  return {
    id: 'l1',
    el,
    update(u) {
      shell.update(u);
      level.breaths(u.breaths, u.frames.at(-1)?.lead ?? null);
    },
    enter() {
      level = new BellyLevel(c, ctx.cfg.engine.resampleHz);
      for (const d of dots.values()) d.remove();
      dots.clear();
      shell.count.textContent = '0';
      delete el.dataset.hiccups;
      shell.start();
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
