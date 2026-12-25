// Pure planning for the variant-B film (video/b/bina.mjs), kept apart so tests/video-b.test.ts can check it.
const r2 = (x) => Math.round(x * 100) / 100;

/** A shot or a voice line may ask for something (`bila`): a mark in the take, a screen at a mark, or the H1 numbers. */
export function holds(bila, { marks, screens = {}, h1 = null }) {
  if (!bila) return true;
  if (bila.tanda && typeof marks[bila.tanda] !== 'number') return false;
  if (bila.skrin && screens[bila.skrin[0]] !== bila.skrin[1]) return false;
  if (bila.h1 && !h1) return false;
  return true;
}

/** Marks where a new screen opened but the picture changed only later: the app's drawing lagged behind its state, and
 * shots cut from these marks would show the screen before. A change that is never measured (two scenes alike) is not
 * counted; one that comes between `near` and `far` seconds late is. */
export function lateMarks(marks, screens, cuts, { near, far }) {
  const order = Object.entries(marks).sort((a, b) => a[1] - b[1]);
  return order.filter(([name, m], i) => {
    if (!i || screens[name] === screens[order[i - 1][0]]) return false;
    return !cuts.some((c) => Math.abs(c - m) <= near) && cuts.some((c) => c > m + near && c <= m + far);
  }).map(([name]) => name);
}

/** Shots from papan.json filem: film start, length (each outlasts the next crossfade), take second, clip second.
 * A shot whose `bila` does not hold is left out, and so is one marked `pilihan` that the clip is too short for.
 * @param {{ f: any, marks: Record<string, number>, screens?: Record<string, string>, h1?: any, sesi: number, leadS: number, cuts: number[], takeLen: number, klipLen: number }} a */
export function planShots({ f, marks, screens = {}, h1 = null, sesi, leadS, cuts, takeLen, klipLen }) {
  const at = ([mark, plus]) => {
    if (typeof marks[mark] !== 'number') throw new Error(`mark ${mark} missing in marks.json`);
    return marks[mark] + plus;
  };
  const moved = [];
  const dropped = [];

  // Marks sit up to 0.7 s from the picture, so a screen change just inside an edge belongs to the neighbouring screen:
  // the start goes past it, the end stops before it.
  const startEdge = (m) => {
    for (;;) {
      const c = cuts.find((x) => x > m - f.potong_jarak + 1e-9 && x < m + f.potong_dekat);
      if (c === undefined) return m;
      m = c + f.potong_jarak;
    }
  };
  const endEdge = (e) => {
    for (;;) {
      const c = cuts.find((x) => x > e - f.potong_dekat && x < e + f.potong_jarak - 1e-9);
      if (c === undefined) return e;
      e = c - f.potong_jarak;
    }
  };

  const one = (s) => {
    if (s.kad) return { id: s.id, kad: s.kad, len: s.tempoh, media: null, penuh: false, klip: null };
    let m = at(s.dari);
    let end = s.hingga ? at(s.hingga) : m + s.tempoh;
    if (s.maks && end - m > s.maks) {
      if (s.simpan === 'hujung') m = end - s.maks;
      else end = m + s.maks;
    }
    const m1 = r2(startEdge(m));
    if (Math.abs(m1 - m) > 0.005) moved.push(`${s.id} start ${r2(m)} -> ${m1}`);
    // `last` is the last second this shot is on screen: its end plus the crossfade into the next one.
    let last = Math.min(end + f.pudar, takeLen - f.potong_jarak);
    // A shot with the clip beside it stops where the clip does.
    const clipEnd = sesi + leadS + klipLen - 0.05;
    if (!s.penuh && last > clipEnd) {
      moved.push(`${s.id} end ${r2(last)} -> ${r2(clipEnd)} (clip ends)`);
      last = clipEnd;
    }
    const l1 = Math.floor(endEdge(last) * 100 + 1e-6) / 100;
    if (last - l1 > 0.011) moved.push(`${s.id} end ${r2(last)} -> ${l1}`);
    const len = r2(l1 - f.pudar - m1);
    if (len <= 1) throw new Error(`shot ${s.id} is ${len} s long`);
    const shot = { id: s.id, kad: null, len, media: m1, penuh: !!s.penuh, klip: null };
    if (!s.penuh) {
      const k = r2(m1 - sesi - leadS);
      if (k < 0 || k + len > klipLen) throw new Error(`shot ${s.id} needs clip ${k}..${r2(k + len)} s, clip has 0..${r2(klipLen)}`);
      shot.klip = k;
    }
    return shot;
  };

  const shots = [];
  let t = 0;
  for (const s of f.syot) {
    if (!holds(s.bila, { marks, screens, h1 })) {
      dropped.push(`${s.id} (${JSON.stringify(s.bila)} does not hold)`);
      continue;
    }
    let shot;
    try {
      shot = one(s);
    } catch (e) {
      if (!s.pilihan) throw e;
      dropped.push(`${s.id} (${e.message})`);
      continue;
    }
    const { len, ...rest } = shot;
    shots.push({ ...rest, start: r2(t), dur: r2(len + f.pudar) });
    t += len;
  }
  const close = r2(t);
  const tempoh = Math.ceil(close + f.tutup_s);
  if (tempoh > f.maks_s) throw new Error(`the film would be ${tempoh} s, longer than maks_s ${f.maks_s}: shorten shots in the clip file (${shots.map((s) => `${s.id} ${s.dur}`).join(', ')})`);
  return { shots, close, tempoh, moved, dropped };
}

const fill = (text, h1) =>
  text.replace(/\{\{h1\.(chest|belly)\.(\d)\}\}/g, (_, kind, i) => {
    if (!h1) throw new Error('an H1 slot without H1 numbers: give the line "bila": {"h1": true}');
    return String(h1[kind][+i]);
  });

/** Narration for this film: the lines that hold, H1 numbers filled in, each at a second inside the first of its shots
 * that is in the film. `tamat` is the last second the line may start. */
export function planVoices({ f, baris, shots, close, tempoh, marks, screens, h1 }) {
  const lines = [];
  const suara = [];
  for (const v of f.suara) {
    const line = baris.find((b) => b.id === v.id);
    if (!line) throw new Error(`voice ${v.id} is not in skrip.json`);
    if (!holds(line.bila, { marks, screens, h1 })) continue;
    const s = v.syot.includes('tutup') ? { start: close, dur: tempoh - close } : v.syot.map((id) => shots.find((x) => x.id === id)).find(Boolean);
    if (!s || (v.pilihan && v.lepas > s.dur - 3)) continue;
    const lepas = Math.min(v.lepas, Math.max(0, s.dur - 3));
    const { bila, ...rest } = line;
    lines.push({ ...rest, sari: fill(line.sari, h1), ...(line.baca ? { baca: fill(line.baca, h1) } : {}) });
    suara.push({ id: v.id, mula: r2(s.start + lepas), tamat: r2(s.start + s.dur) });
  }
  return { lines, suara };
}

/** Moves a voice line later when the one before it is still talking (lengths are known only once they are spoken). */
export function placeVoices(suara, lengths, gap, tempoh) {
  let free = 0;
  return suara.map((v) => {
    const mula = r2(Math.max(v.mula, free));
    if (mula > v.tamat) throw new Error(`voice ${v.id} would start at ${mula} s, after its shot ends (${v.tamat} s): cut a line or lengthen the shot`);
    if (mula + lengths[v.id] > tempoh) throw new Error(`voice ${v.id} ends after the film`);
    free = mula + lengths[v.id] + gap;
    return { ...v, mula };
  });
}

/** Stretches of face.talking = true as [start, end] clip seconds, straight from the samples (no smoothing). A stretch
 * runs to the next sample that says no, or over `gap` seconds without any sample ends at the last yes. */
export function talkRuns(events, fromS, gap = 0.5) {
  const samples = events.filter((e) => e.k === 'metrics').flatMap((e) => e.talking ?? []).sort((x, y) => x.t - y.t);
  const runs = [];
  let open = null;
  let prev = null;
  for (const { t, d } of samples) {
    const s = t / 1e6 - fromS;
    if (open !== null && (!d || s - prev > gap)) {
      runs.push([open, s - prev > gap ? prev : s]);
      open = null;
    }
    if (d) open ??= s;
    prev = s;
  }
  if (open !== null) runs.push([open, prev]);
  return runs;
}

/** Two SVG paths (upper, lower trace) on the clip clock: x = (k - from) * px per second, each lane scaled to its 95th percentile. */
export function wavePaths(events, fromS, windowS, width, height) {
  const pps = width / windowS;
  const pts = { upper: [], lower: [] };
  for (const e of events) {
    if (e.k !== 'metrics') continue;
    for (const lane of ['upper', 'lower']) for (const s of e[lane] ?? []) pts[lane].push([s.t / 1e6 - fromS, s.v]);
  }
  const gain = {};
  for (const lane of ['upper', 'lower']) {
    const abs = pts[lane].map(([, v]) => Math.abs(v)).sort((x, y) => x - y);
    gain[lane] = abs.length ? 38 / (abs[Math.floor(abs.length * 0.95)] || 1) : 0;
  }
  const mid = { upper: height * 0.3, lower: height * 0.72 }; // both lanes stay inside the strip at the ±1.2 clamp
  return {
    forRange(k0, k1) {
      const kStart = k0 - windowS;
      const path = (lane) => {
        let d = '';
        let last = -1;
        for (const [k, v] of pts[lane]) {
          if (k < kStart || k > k1 + 0.5) continue;
          const x = Math.round((k - kStart) * pps);
          if (x === last) continue;
          last = x;
          const y = Math.round((mid[lane] - Math.max(-1.2, Math.min(1.2, v * gain[lane] / 38)) * 38) * 10) / 10;
          d += (d ? 'L' : 'M') + x + ' ' + y;
        }
        return d;
      };
      const w = Math.ceil((k1 + 0.5 - kStart) * pps);
      return { width: w, upper: path('upper'), lower: path('lower'), x0: r2(width - windowS * pps), x1: r2(width - (k1 - kStart) * pps) };
    },
  };
}
