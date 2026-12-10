/**
 * CockpitOutdatedBanner — the COCKPIT's own version signal.
 *
 * Fires when `/health.json` reports a build commit other than the one
 * this bundle was built with: a new cockpit was deployed and the
 * operator's tab is stale.
 *
 * No "Later" dismiss, unlike the daemon-ahead case. When the cockpit is
 * stale, fixes the operator just asked for are not in their hands until
 * they reload — we want them to do it. Daemon-version signals do NOT
 * belong here; those own the centre of the screen (DaemonBehindPanel).
 */

import { Show } from 'solid-js';
import {
  COCKPIT_BUILD,
  COCKPIT_COMMIT,
  cockpitOutdated,
  latestCockpitBuild,
  latestCockpitCommit,
  probeCockpitHealth,
} from '~/lib/cockpit-version';
import { t } from '~/lib/i18n';

export default function CockpitOutdatedBanner() {
  // The version chips sit inside the sentence: split the translation at them.
  const [live1, live2] = t('Architect {build} is live.').split('{build}');
  const [run1, run2] = t('This tab is running {build}.').split('{build}');
  const refresh = (): void => { window.location.reload(); };
  return (
    <Show when={cockpitOutdated()}>
      <div class="border-b border-cyan-500/40 bg-cyan-500/15 text-cyan-100 text-[12px] px-4 py-2 flex items-center gap-3">
        <span class="font-mono text-cyan-300/90 flex-shrink-0">↻ {t('new cockpit')}</span>
        <span class="flex-1 min-w-0">
          {live1}<span class="font-mono text-cyan-300">{latestCockpitBuild() ?? latestCockpitCommit() ?? '?'}</span>{live2}{' '}
          {run1}<span class="font-mono text-cyan-300">{COCKPIT_BUILD || COCKPIT_COMMIT}</span>{run2}{' '}
          {t('Reload to pick it up — anything shipped since is not in this tab yet.')}
        </span>
        <button
          type="button"
          onClick={() => { void probeCockpitHealth(); }}
          class="font-mono text-[10px] uppercase tracking-wider px-2 py-1 rounded border border-cyan-500/30 hover:border-cyan-500/60 text-cyan-200/80 hover:text-cyan-100 transition-colors flex-shrink-0"
          title={t('Re-probe /health.json')}
        >
          {t('Re-check')}
        </button>
        <button
          type="button"
          onClick={refresh}
          class="font-mono text-[10px] uppercase tracking-wider px-2.5 py-1 rounded bg-cyan-500/30 hover:bg-cyan-500/50 border border-cyan-500/60 text-cyan-50 transition-colors flex-shrink-0"
        >
          {t('Reload now')}
        </button>
      </div>
    </Show>
  );
}
