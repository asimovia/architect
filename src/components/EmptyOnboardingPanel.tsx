/**
 * EmptyOnboardingPanel — V46 empty-state when the cluster has no
 * initiatives + no tasks (Globex-style fresh repo).
 *
 * Lead with the Coordinator CTA (→ open the chat); a re-read of the
 * project is tucked under a <details> for an operator who knows the
 * project already has a roadmap.
 */

import { createSignal } from 'solid-js';
import { daemonStore } from '~/state/daemon';
import { projectStore } from '~/state/project';
import { chatStore, ONBOARDING_CONV_ID } from '~/state/chat';
import { nav } from '~/state/nav';
import { log } from '~/lib/log';
import { t } from '~/lib/i18n';

export default function EmptyOnboardingPanel() {
  const [busy, setBusy] = createSignal(false);
  const [msg, setMsg] = createSignal<string | null>(null);

  const openCoordinatorChat = () => {
    chatStore.seedOnboardingConv();
    nav.goToConv(ONBOARDING_CONV_ID);
  };

  async function reread() {
    const client = daemonStore.state.client;
    const activeId = daemonStore.state.activeId;
    if (!client || !activeId) { setMsg(t('No daemon client')); return; }
    setBusy(true); setMsg(null);
    try {
      await projectStore.refreshNow(client, activeId);
      const s = projectStore.state;
      setMsg(s.error ? (s.fix ? `${s.error} — ${s.fix}` : s.error) : t('Re-read. Still no initiatives or tasks.'));
    } catch (e) {
      log.warn('project re-read failed', e);
      setMsg(t('Re-read failed — check the daemon.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section class="py-12 px-4 max-w-md mx-auto text-left">
      <div class="text-[17px] font-semibold text-gray-200 mb-1.5">{t('No roadmap yet.')}</div>
      <p class="text-sm text-gray-400 leading-relaxed mb-4">
        {(() => {
          const [a, b] = t('Tell your {coordinator} what this project is — it will draft the initiatives, tasks and context.').split('{coordinator}');
          return <>{a}<strong class="text-gray-200">{t('Coordinator')}</strong>{b}</>;
        })()}
      </p>
      <button
        type="button"
        onClick={openCoordinatorChat}
        class="px-3 py-1.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[12px] font-mono transition-colors"
      >
        → {t('open the chat')}
      </button>
      <details class="mt-6 text-[11px] text-gray-500">
        <summary class="cursor-pointer select-none hover:text-gray-400">{t('Already initialised?')}</summary>
        <button
          type="button"
          onClick={reread}
          disabled={busy()}
          class="mt-2 px-2.5 py-1 rounded-md bg-gray-800 hover:bg-gray-800/70 hover:border-emerald-500/30 hover:text-emerald-300 disabled:opacity-50 text-gray-300 border border-gray-700 text-[11px] font-mono transition-colors"
        >
          {busy() ? t('re-reading…') : t('re-read the project')}
        </button>
        <p class="text-[11px] text-gray-600 mt-2">
          {msg() ?? t('Reads the roadmap from the daemon again.')}
        </p>
      </details>
    </section>
  );
}
