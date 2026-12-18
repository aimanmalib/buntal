import { describe, expect, it } from 'vitest';
import { format, isLang, otherLang, placeholders, t } from '../src/core/i18n';

describe('i18n', () => {
  it('fills placeholders and leaves unknown ones visible', () => {
    expect(format('{n} of {total}', { n: 2, total: 6 })).toBe('2 of 6');
    expect(format('{n} of {total}', { n: 2 })).toBe('2 of {total}');
    expect(placeholders('{total} {n}')).toEqual(['n', 'total']);
  });

  it('falls back to the key when a string is missing', () => {
    expect(t('ms', 'no.such.key')).toBe('no.such.key');
  });

  it('switches between the two languages', () => {
    expect(otherLang('en')).toBe('ms');
    expect(otherLang('ms')).toBe('en');
    expect(isLang('ms')).toBe(true);
    expect(isLang('fr')).toBe(false);
    expect(t('en', 'tide.bellyBreaths', { n: 4, total: 6 })).toContain('4');
  });
});
