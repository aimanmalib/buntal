import { describe, expect, it } from 'vitest';
import { dnsQuestion, isLoopback, parseStrace } from '../scripts/lib/strace-hosts.mjs';

/** A DNS query packet for `name` as strace -xx prints it. */
function hexQuery(name: string): string {
  const bytes = [0x12, 0x34, 0x01, 0x00, 0, 1, 0, 0, 0, 0, 0, 0];
  for (const l of name.split('.')) bytes.push(l.length, ...[...l].map((c) => c.charCodeAt(0)));
  bytes.push(0, 0, 1, 0, 1);
  return bytes.map((b) => '\\x' + b.toString(16).padStart(2, '0')).join('');
}

describe('strace-hosts', () => {
  it('lists IPv4 and IPv6 connects once each, and ignores unix sockets', () => {
    const log = [
      '101 connect(23, {sa_family=AF_INET, sin_port=htons(443), sin_addr=inet_addr("203.0.113.7")}, 16) = -1 EINPROGRESS',
      '101 connect(24, {sa_family=AF_INET, sin_port=htons(443), sin_addr=inet_addr("203.0.113.7")}, 16) = 0',
      '102 connect(5, {sa_family=AF_INET6, sin6_port=htons(443), sin6_flowinfo=htonl(0), inet_pton(AF_INET6, "2001:db8::1", &sin6_addr), sin6_scope_id=0}, 28) = 0',
      '103 connect(3, {sa_family=AF_UNIX, sun_path="/run/x"}, 110) = 0',
      '104 connect(7, {sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("127.0.0.53")}, 16) = 0',
    ].join('\n');
    const r = parseStrace(log);
    expect(r.connects).toEqual([
      { family: 'ipv4', addr: '127.0.0.53', port: 53 },
      { family: 'ipv6', addr: '2001:db8::1', port: 443 },
      { family: 'ipv4', addr: '203.0.113.7', port: 443 },
    ]);
    expect(r.connects.filter((c: { addr: string }) => isLoopback(c.addr))).toHaveLength(1);
  });

  it('reads addresses that strace -xx printed in hex', () => {
    const hex = (a: string) => [...a].map((c) => '\\x' + c.charCodeAt(0).toString(16)).join('');
    const log = [
      `9 connect(3, {sa_family=AF_INET, sin_port=htons(53), sin_addr=inet_addr("${hex('127.0.0.53')}")}, 16) = -1 EINPROGRESS (Operation now in progress)`,
      `9 connect(4, {sa_family=AF_INET6, sin6_port=htons(443), sin6_flowinfo=htonl(0), inet_pton(AF_INET6, "${hex('2001:db8::2')}", &sin6_addr), sin6_scope_id=0}, 28) = 0`,
    ].join('\n');
    expect(parseStrace(log).connects).toEqual([
      { family: 'ipv4', addr: '127.0.0.53', port: 53 },
      { family: 'ipv6', addr: '2001:db8::2', port: 443 },
    ]);
  });

  it('reads DNS question names from sendto and sendmmsg payloads, not from responses or other bytes', () => {
    const q = hexQuery('api.example.com');
    const resp = q.replace('\\x01\\x00', '\\x81\\x80');
    const log = [
      `7 sendto(9, "${q}", 33, MSG_NOSIGNAL, NULL, 0) = 33`,
      `7 sendmmsg(9, [{msg_hdr={msg_iov=[{iov_base="${hexQuery('auth.example.org')}", iov_len=34}]}}], 1, 0) = 1`,
      `7 sendto(9, "${resp}", 33, 0, NULL, 0) = 33`,
      `7 sendto(9, "\\x17\\x03\\x03\\x00\\x20\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00\\x00", 18, 0, NULL, 0) = 18`,
    ].join('\n');
    expect(parseStrace(log).dnsNames).toEqual(['api.example.com', 'auth.example.org']);
    expect(dnsQuestion(new Uint8Array(4))).toBeNull();
  });
});
