// Puts a file-mode SDK tape on the clip's own clock (see pita.mjs). Pure, so tests/video-b.test.ts can check it.
/** Events whose ts falls in [fromS, toS] fire at leadMs + (ts - from); status before them, one end after.
 * A tape may report validation only when it changes (the simulator does; the SDK in file mode reports every frame), so
 * the last report before fromS still holds there and comes first. Without it Ready would never pass on such a tape. */
export function retime(events, fromS, toS, leadMs) {
  const header = events.find((e) => e.k === 'header');
  const before = events.filter((e) => e.k === 'validation' && e.ts < fromS * 1e6).sort((x, y) => x.ts - y.ts).at(-1);
  const held = before ? [{ ...before, ts: fromS * 1e6, at: leadMs }] : [];
  const timed = events
    .filter((e) => typeof e.ts === 'number' && e.ts >= fromS * 1e6 && e.ts <= toS * 1e6)
    .map((e) => ({ ...e, at: Math.round(leadMs + (e.ts - fromS * 1e6) / 1000) }))
    .sort((x, y) => x.at - y.at);
  const status = events
    .filter((e) => e.k === 'status' && e.status !== 1)
    .map((e, i) => ({ ...e, at: Math.max(0, leadMs - 300 + i * 50) }));
  const last = timed.length ? timed[timed.length - 1].at : leadMs;
  return [...(header ? [header] : []), ...status, ...held, ...timed, { k: 'end', at: last + 500, reason: 'complete' }];
}
