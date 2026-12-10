import { LANG, setLang } from '~/lib/i18n';

/** English ⇄ Español switch: sets the shared mk_lang cookie and reloads. */
export default function LangToggle() {
  const other = LANG === 'es' ? 'en' : 'es';
  return (
    <button
      type="button"
      class="text-xs text-gray-400 hover:text-gray-100 px-2 py-1 rounded"
      lang={other}
      title={other === 'es' ? 'Ver en español' : 'View in English'}
      onClick={() => setLang(other)}
    >
      {other === 'es' ? 'Español' : 'English'}
    </button>
  );
}
