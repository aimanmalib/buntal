// Tiny i18n: flat key -> string tables from lang/*.json, `{name}` placeholders, English fallback.
import en from '../../lang/en.json';
import ms from '../../lang/ms.json';

export type Lang = 'en' | 'ms';
export type Table = Record<string, string>;

export const tables: Record<Lang, Table> = { en, ms };

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(tables, value);
}

/** Placeholder names used in a template, sorted, e.g. "{n} of {total}" -> ["n", "total"]. */
export function placeholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

export function format(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
  );
}

/** Translate `key` in `lang`; falls back to English, then to the key itself so a gap is visible, not blank. */
export function t(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  const template = tables[lang][key] ?? tables.en[key] ?? key;
  return format(template, vars);
}

export function otherLang(lang: Lang): Lang {
  return lang === 'en' ? 'ms' : 'en';
}
