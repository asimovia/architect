// i18n core (SEO80 · W15): the cockpit speaks English or Spanish.
//
// Dependency-free leaf so node's test runner can load it. The language is
// decided once at boot, the same policy as meshkore.com and llm.meshkore.com:
// the `mk_lang` cookie (scoped to .meshkore.com, so one choice holds across
// the zone) wins; otherwise the browser's first language. A switch sets the
// cookie and reloads, so no component has to react to a language change.
//
// Strings are keyed by their English text: `t('Add a project')`. Spanish
// lives in src/lib/i18n/es/<area>.json (one file per area of the UI); an
// English string with no entry falls back to English and the i18n test
// fails, so a new string cannot ship untranslated.

export type Lang = 'en' | 'es';
export const LANG_COOKIE = 'mk_lang';

export function pickLang(cookie: string, languages: readonly string[]): Lang {
  const m = /(?:^|;\s*)mk_lang=(en|es)\b/.exec(cookie);
  if (m) return m[1] as Lang;
  const first = (languages[0] ?? '').toLowerCase();
  return first === 'es' || first.startsWith('es-') ? 'es' : 'en';
}

/** `{name}` placeholders, filled from `vars`. */
export function fill(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));
}

export function makeT(lang: Lang, es: Record<string, string>) {
  return (en: string, vars?: Record<string, string | number>): string =>
    fill(lang === 'es' ? (es[en] ?? en) : en, vars);
}
