import { describe, expect, it } from 'vitest';
import { ValidationCode } from '@smartspectra/node-sdk';
import en from '../lang/en.json';
import ms from '../lang/ms.json';
import { placeholders } from '../src/core/i18n';

const tables = { en, ms } as Record<string, Record<string, string>>;

describe('language files', () => {
  it('have exactly the same keys in English and Malay', () => {
    expect(Object.keys(ms).sort()).toEqual(Object.keys(en).sort());
  });

  it('use the same placeholders in both languages', () => {
    for (const key of Object.keys(en)) {
      expect(placeholders((ms as Record<string, string>)[key]), key).toEqual(placeholders((en as Record<string, string>)[key]));
    }
  });

  it('have no empty strings', () => {
    for (const [name, table] of Object.entries(tables)) {
      for (const [key, value] of Object.entries(table)) expect(value.trim(), `${name}:${key}`).not.toBe('');
    }
  });

  it('give a friendly message for every SDK validation code', () => {
    const codes = Object.values(ValidationCode as Record<string, number>);
    expect(codes.length).toBeGreaterThanOrEqual(16);
    for (const code of codes) {
      for (const [name, table] of Object.entries(tables)) expect(table[`validation.${code}`], `${name}:validation.${code}`).toBeTruthy();
    }
  });

  it('keep public text free of long dashes and exclamation marks', () => {
    for (const [name, table] of Object.entries(tables)) {
      for (const [key, value] of Object.entries(table)) {
        expect(value, `${name}:${key}`).not.toMatch(/[—!]/);
      }
    }
  });
});
