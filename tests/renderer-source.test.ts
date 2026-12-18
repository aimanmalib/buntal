import { describe, expect, it } from 'vitest';
import { config } from '../src/core/config';
import { simKeyFor } from '../src/renderer/source';

describe('sim keys', () => {
  it('maps the configured keys, case-insensitive', () => {
    expect(simKeyFor(config, 'B')).toBe('belly');
    expect(simKeyFor(config, 'c')).toBe('chest');
    expect(simKeyFor(config, 't')).toBe('talk');
    expect(simKeyFor(config, 'x')).toBeNull();
  });
});
