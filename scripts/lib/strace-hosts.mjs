// H5 (PRD 3): reads an `strace -f -xx -e trace=connect,sendto,sendmmsg` log and lists where the process connected.
// Pure functions, no I/O. Only addresses, ports and DNS question names are kept; payload bytes are never returned.

// With -xx strace prints the address strings in hex too (inet_addr("\x31\x32\x37..."), so both forms are read.
const ADDR = '((?:\\\\x[0-9a-f]{2}|[0-9a-fA-F:.])+)';
const CONNECT_V4 = new RegExp(`connect\\(\\d+, \\{sa_family=AF_INET, sin_port=htons\\((\\d+)\\), sin_addr=inet_addr\\("${ADDR}"\\)`);
const CONNECT_V6 = new RegExp(`connect\\(\\d+, \\{sa_family=AF_INET6, sin6_port=htons\\((\\d+)\\),.*?inet_pton\\(AF_INET6, "${ADDR}"`);
const unhex = (s) => s.replace(/\\x([0-9a-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const HEX_STRING = /"((?:\\x[0-9a-f]{2})+)"/g;

/** Decodes the question name of a DNS query packet, or null when the bytes are not one. */
export function dnsQuestion(bytes) {
  if (bytes.length < 17) return null;
  const flags = (bytes[2] << 8) | bytes[3];
  const qd = (bytes[4] << 8) | bytes[5];
  if (flags & 0x8000 || qd !== 1) return null; // a response, or not exactly one question
  const labels = [];
  let i = 12;
  while (i < bytes.length && bytes[i] !== 0) {
    const len = bytes[i];
    if (len > 63 || i + 1 + len > bytes.length) return null;
    const label = String.fromCharCode(...bytes.slice(i + 1, i + 1 + len));
    if (!/^[A-Za-z0-9_-]+$/.test(label)) return null;
    labels.push(label.toLowerCase());
    i += 1 + len;
  }
  return labels.length && i < bytes.length ? labels.join('.') : null;
}

const hexToBytes = (s) => Uint8Array.from(s.split('\\x').filter(Boolean).map((h) => parseInt(h, 16)));

/** { connects: [{ family, addr, port }], dnsNames: [name] }, each unique and sorted. Unix sockets are ignored. */
export function parseStrace(text) {
  const connects = new Map();
  const names = new Set();
  for (const line of text.split('\n')) {
    const m4 = CONNECT_V4.exec(line);
    const m6 = m4 ? null : CONNECT_V6.exec(line);
    const m = m4 ?? m6;
    if (m) {
      const c = { family: m4 ? 'ipv4' : 'ipv6', addr: unhex(m[2]), port: Number(m[1]) };
      connects.set(`${c.family} ${c.addr} ${c.port}`, c);
      continue;
    }
    if (!/\b(sendto|sendmmsg|sendmsg)\(/.test(line)) continue;
    for (const [, hex] of line.matchAll(HEX_STRING)) {
      const name = dnsQuestion(hexToBytes(hex));
      if (name) names.add(name);
    }
  }
  const byKey = (a, b) => (a.addr === b.addr ? a.port - b.port : a.addr < b.addr ? -1 : 1);
  return { connects: [...connects.values()].sort(byKey), dnsNames: [...names].sort() };
}

const LOCAL = [/^127\./, /^0\./, /^::1$/, /^::ffff:127\./];
/** True for loopback addresses (the local DNS stub, for example). */
export const isLoopback = (addr) => LOCAL.some((r) => r.test(addr));
