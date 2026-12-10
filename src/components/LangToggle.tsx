import { LANG, setLang } from '~/lib/i18n';

const LANGS = [
  { code: 'en', label: 'EN', title: 'View in English' },
  { code: 'es', label: 'ES', title: 'Ver en español' },
] as const;

/** "EN | ES": the current language marked, the other sets the shared mk_lang cookie and reloads. */
export default function LangToggle() {
  return (
    <span class="inline-flex items-center gap-1.5 text-xs font-medium px-2" role="group" aria-label={LANG === 'es' ? 'Idioma' : 'Language'}>
      {LANGS.map((l, i) => (
        <>
          {i > 0 && <span class="text-gray-600" aria-hidden="true">|</span>}
          {l.code === LANG ? (
            <span class="text-gray-100 font-semibold" aria-current="true" lang={l.code}>{l.label}</span>
          ) : (
            <button type="button" class="text-gray-500 hover:text-gray-100" lang={l.code} title={l.title} onClick={() => setLang(l.code)}>
              {l.label}
            </button>
          )}
        </>
      ))}
    </span>
  );
}
