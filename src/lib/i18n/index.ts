// The cockpit's translation entry point. See ./core.ts for the policy.
import { LANG_COOKIE, makeT, pickLang, type Lang } from './core';

const dicts = import.meta.glob<Record<string, string>>('./es/*.json', { eager: true, import: 'default' });
const ES: Record<string, string> = Object.assign({}, ...Object.values(dicts));

export const LANG: Lang =
  typeof document === 'undefined'
    ? 'en'
    : pickLang(document.cookie, typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]);

if (typeof document !== 'undefined') document.documentElement.lang = LANG;

/** Translate an English UI string; `{x}` placeholders filled from vars. */
export const t = makeT(LANG, ES);

/** Locale for numbers and dates. */
export const LOCALE = LANG === 'es' ? 'es-ES' : 'en-US';

/** Remember the choice across meshkore.com, llm. and architect., then reload. */
export function setLang(lang: Lang): void {
  const zone = /(^|\.)meshkore\.com$/.test(location.hostname) ? ';domain=.meshkore.com' : '';
  document.cookie = `${LANG_COOKIE}=${lang};path=/;max-age=31536000;samesite=lax${zone}`;
  location.reload();
}

export type { Lang };
