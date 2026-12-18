// Summarises one measure-net.sh run (H5 + H6) as JSON: hosts the session connected to, DNS names it asked for, and
// files it left in the fresh HOME / TMPDIR. Reads the raw strace log once, then deletes it.
import { lookup } from 'node:dns/promises';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isLoopback, parseStrace } from './lib/strace-hosts.mjs';

const { values: a } = parseArgs({
  options: { strace: { type: 'string' }, work: { type: 'string' }, started: { type: 'string' }, rc: { type: 'string' }, session: { type: 'string' } },
});
const read = (p) => (p && existsSync(p) ? readFileSync(p, 'utf8') : '');
const lines = (p) => read(p).split('\n').filter(Boolean);

const { connects, dnsNames } = parseStrace(read(a.strace));
if (a.strace) rmSync(a.strace, { force: true });

// Which DNS name each remote address belongs to (looked up again now; cloud addresses can rotate).
const owner = new Map();
for (const name of dnsNames) {
  try {
    for (const r of await lookup(name, { all: true })) owner.set(r.address, name);
  } catch {
    /* name no longer resolves: leave its addresses unnamed */
  }
}
const remote = connects.filter((c) => !isLoopback(c.addr)).map((c) => ({ ...c, name: owner.get(c.addr) ?? null }));
const local = connects.filter((c) => isLoopback(c.addr));
let session = null;
try {
  session = JSON.parse(read(a.session));
} catch {
  /* the session printed nothing (crash): leave it null */
}

console.log(JSON.stringify({
  started: a.started,
  exitCode: Number(a.rc),
  session: session && { reason: session.reason, wallSeconds: session.wallSeconds, errors: session.errorMessages?.length ?? null },
  h5: { remote, loopback: local, dnsNames },
  h6: {
    home: lines(join(a.work, 'new-home.txt')),
    tmpdir: lines(join(a.work, 'new-tmp.txt')),
    sdkPackage: lines(join(a.work, 'new-sdk.txt')),
    systemTmpSameUser: lines(join(a.work, 'new-systmp.txt')),
  },
}, null, 2));
