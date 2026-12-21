// Puts a file-mode SDK tape on the clip's own clock (see pita.mjs). Pure, so tests/video-b.test.ts can check it.
/** Events whose ts falls in [fromS, toS] fire at leadMs + (ts - from); status before them, one end after. */
export function retime(events, fromS, toS, leadMs) {
  const header = events.find((e) => e.k === 'header');
  const timed = events
    .filter((e) => typeof e.ts === 'number' && e.ts >= fromS * 1e6 && e.ts <= toS * 1e6)
    .map((e) => ({ ...e, at: Math.round(leadMs + (e.ts - fromS * 1e6) / 1000) }))
    .sort((x, y) => x.at - y.at);
  const status = events
    .filter((e) => e.k === 'status' && e.status !== 1)
    .map((e, i) => ({ ...e, at: Math.max(0, leadMs - 300 + i * 50) }));
  const last = timed.length ? timed[timed.length - 1].at : leadMs;
  return [...(header ? [header] : []), ...status, ...timed, { k: 'end', at: last + 500, reason: 'complete' }];
}
