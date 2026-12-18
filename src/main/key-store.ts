// API key storage (main process). The key is kept only as Electron safeStorage ciphertext in the app data folder.
// When the OS offers no encryption, the key is refused rather than written in plain text. An env variable (development,
// CI) takes precedence and is never written to disk. Dependencies are injected so this is tested without Electron.
import type { KeySource } from '../core/ipc';

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plain: string): Buffer;
  decryptString(cipher: Buffer): string;
}
export interface KeyFileIo {
  read(): Buffer | null;
  write(data: Buffer): void;
  remove(): void;
}

export interface KeyStore {
  source(): KeySource;
  get(): string | null;
  /** Saves a key; throws when the OS cannot encrypt it. */
  set(key: string): void;
  clear(): void;
}

export function createKeyStore(safe: SafeStorageLike, io: KeyFileIo, envValue: string | undefined): KeyStore {
  const fromEnv = envValue?.trim() || null;
  const stored = (): string | null => {
    const data = io.read();
    if (!data || data.length === 0 || !safe.isEncryptionAvailable()) return null;
    try {
      return safe.decryptString(data).trim() || null;
    } catch {
      return null; // unreadable (other user, other machine): behave as if no key was saved
    }
  };
  return {
    source: () => (fromEnv ? 'env' : stored() ? 'stored' : 'none'),
    get: () => fromEnv ?? stored(),
    set(key) {
      const k = key.trim();
      if (!k) throw new Error('API key missing');
      if (!safe.isEncryptionAvailable()) throw new Error('secure storage unavailable on this computer');
      io.write(safe.encryptString(k));
    },
    clear: () => io.remove(),
  };
}
