import { mcAlert } from '~/lib/modal';
import { Block, BtnRow, Btn } from './atoms';
import { ARCHITECT_TOKEN } from './cluster-config';
import { t } from '~/lib/i18n';

export function TokenBlock() {
  function clearLocal() {
    try { localStorage.removeItem('mc-daemon-token'); } catch { /* quota */ }
    void mcAlert(
      `${t('Removed the token from this browser. Reload to paste a fresh one.')}\n\n${t('To rotate the daemon token itself, delete {path} (the daemon regenerates it on next start) then paste the new value here.', { path: ARCHITECT_TOKEN })}`,
      { title: t('Token cleared') },
    );
  }
  return (
    <Block title={t('Token rotation')} subtitle={t('Bearer token lives in {path}.', { path: ARCHITECT_TOKEN })}>
      <p class="text-[12px] text-gray-500 leading-relaxed mb-3">
        {t('Rotating is two-step: delete the file on disk (the daemon regenerates it on next start), then paste the new value into the connection gate. The button below only clears the value the browser has cached.')}
      </p>
      <BtnRow><Btn onClick={clearLocal}>{t('clear stored token')}</Btn></BtnRow>
    </Block>
  );
}
