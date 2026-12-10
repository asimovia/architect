import { Show } from 'solid-js';
import { uiStore } from '~/state/ui';
import type { CronListResponse } from '~/lib/daemon-client';
import { t } from '~/lib/i18n';
import { rich } from '../rich';

export default function CronsHeader(props: { data: CronListResponse | null }) {
  return (
    <header class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div class="min-w-[14rem] flex-1">
        <h1 class="text-lg font-bold text-gray-100">{t('Crons')}</h1>
        <p class="text-xs text-gray-500 mt-0.5">
          {rich(t('Jobs declared in {file}. One daemon (the {owner}) actually fires them; others observe.'), {
            file: <span class="font-mono text-gray-400">cluster.yaml.crons</span>,
            owner: <span class="font-mono">crons_owner</span>,
          })}
        </p>
      </div>
      <Show when={props.data}>
        {(d) => (
          <div class="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span class="px-2 py-1 rounded-md bg-gray-900/60 border border-gray-800 text-gray-400">
              {t('tick {n}s', { n: d().tick_sec })}
            </span>
            <span class="px-2 py-1 rounded-md bg-gray-900/60 border border-gray-800 text-gray-400 truncate max-w-[200px]" title={d().identity}>
              {d().identity}
            </span>
            <button
              type="button"
              onClick={() => uiStore.setActiveZone('architect')}
              class="px-2 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 transition-colors"
            >
              ← Architect
            </button>
          </div>
        )}
      </Show>
    </header>
  );
}
