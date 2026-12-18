import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const made: string[] = [];
process.on('exit', () => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});

/** A fresh app profile folder (settings and saved key), removed when the test process exits. */
export function profileDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'buntal-profile-'));
  made.push(d);
  return d;
}

/** Every launch gets a fresh profile, so one test's settings never leak into another. */
export function withProfile(env: Record<string, string>, dir = profileDir()): Record<string, string> {
  return { ...env, BUNTAL_PROFILE_DIR: dir };
}
