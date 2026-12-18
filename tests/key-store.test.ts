import { describe, expect, it } from 'vitest';
import { createKeyStore, type SafeStorageLike } from '../src/main/key-store';

function harness(encryption = true) {
  let file: Buffer | null = null;
  const safe: SafeStorageLike = {
    isEncryptionAvailable: () => encryption,
    encryptString: (s) => Buffer.from(`enc:${Buffer.from(s).toString('base64')}`),
    decryptString: (b) => {
      const t = b.toString();
      if (!t.startsWith('enc:')) throw new Error('bad');
      return Buffer.from(t.slice(4), 'base64').toString();
    },
  };
  const io = { read: () => file, write: (d: Buffer) => void (file = d), remove: () => void (file = null) };
  return { safe, io, file: () => file };
}

describe('API key store', () => {
  it('saves only ciphertext and reads it back', () => {
    const h = harness();
    const ks = createKeyStore(h.safe, h.io, undefined);
    expect(ks.source()).toBe('none');
    ks.set('  secret-key ');
    expect(h.file()!.toString()).not.toContain('secret-key');
    expect(ks.get()).toBe('secret-key');
    expect(ks.source()).toBe('stored');
    ks.clear();
    expect(ks.get()).toBeNull();
  });

  it('refuses to save when the OS cannot encrypt, so no key is ever written in plain text', () => {
    const h = harness(false);
    const ks = createKeyStore(h.safe, h.io, undefined);
    expect(() => ks.set('secret-key')).toThrow(/secure storage unavailable/);
    expect(h.file()).toBeNull();
  });

  it('prefers the env key and never writes it', () => {
    const h = harness();
    const ks = createKeyStore(h.safe, h.io, ' env-key ');
    expect(ks.get()).toBe('env-key');
    expect(ks.source()).toBe('env');
    expect(h.file()).toBeNull();
  });

  it('treats an unreadable saved key as no key', () => {
    const h = harness();
    h.io.write(Buffer.from('garbage'));
    expect(createKeyStore(h.safe, h.io, undefined).get()).toBeNull();
  });
});
