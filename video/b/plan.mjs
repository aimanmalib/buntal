// Pure planning for the variant-B film (video/b/bina.mjs), kept apart so tests/video-b.test.ts can check it.
const r2 = (x) => Math.round(x * 100) / 100;

/** Shots from papan.json filem: film start, length (each outlasts the next crossfade), take second, clip second. */
export function planShots({ f, marks, sesi, leadS, cuts, takeLen, klipLen }) {
  const at = ([mark, plus]) => {
    if (typeof marks[mark] !== 'number') throw new Error(`mark ${mark} missing in marks.json`);
    return marks[mark] + plus;
  };
  const near = (x) => cuts.find((c) => Math.abs(c - x) < f.potong_jarak - 1e-9);
  const moved = [];
  let t = 0;
  const shots = f.syot.map((s) => {
    let m = at(s.dari);
    let end = s.hingga ? at(s.hingga) : m + s.tempoh;
    const c0 = near(m);
    if (c0 !== undefined) { moved.push(`${s.id} start ${r2(m)} -> ${r2(c0 + f.potong_jarak)}`); m = c0 + f.potong_jarak; }
    end = Math.min(end, takeLen - f.potong_jarak - f.pudar);
    // A shot with the clip beside it stops where the clip does (its last crossfade included).
    if (!s.penuh && end > sesi + leadS + klipLen - f.pudar - 0.05) {
      moved.push(`${s.id} end ${r2(end)} -> ${r2(sesi + leadS + klipLen - f.pudar - 0.05)} (clip ends)`);
      end = sesi + leadS + klipLen - f.pudar - 0.05;
    }
    const len = r2(end - m);
    if (len <= 1) throw new Error(`shot ${s.id} is ${len} s long`);
    const shot = { id: s.id, start: r2(t), len, media: r2(m), penuh: !!s.penuh, klip: null };
    if (!s.penuh) {
      const k = r2(m - sesi - leadS);
      if (k < 0 || k + len > klipLen) throw new Error(`shot ${s.id} needs clip ${k}..${r2(k + len)} s, clip has 0..${r2(klipLen)}`);
      shot.klip = k;
    }
    t += len;
    return shot;
  });
  // Every shot runs one crossfade past its end, so it is still playing under the next one; the end edge keeps clear too.
  for (const s of shots) {
    s.dur = r2(s.len + f.pudar);
    const c1 = near(s.media + s.dur);
    if (c1 !== undefined) { moved.push(`${s.id} end ${r2(s.media + s.dur)} -> ${r2(c1 + f.potong_jarak)}`); s.dur = r2(c1 + f.potong_jarak - s.media); }
    delete s.len;
  }
  const close = r2(t);
  return { shots, close, tempoh: Math.ceil(close + f.tutup_s), moved };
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
