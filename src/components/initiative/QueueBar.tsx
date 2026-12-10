/**
 * QueueBar — the execution wall's control strip: progress, run/stop, reset.
 *
 * Run and Stop are mutually exclusive on purpose. While the architect is
 * working the bar shows a "Running…" pill plus Stop, never an enabled
 * play: the chat's STOP button and this bar read the SAME truth
 * (`isArchitectWorking()` from state/live-selectors), because they used
 * to disagree — the chat showed a run in progress while this bar still
 * offered "▶ Run queue".
 */

import { For, Show } from 'solid-js';
import type { InitiativeRow } from '~/state/project';
import { isArchitectWorking, unanchoredLiveConvs } from '~/state/live-selectors';
import { stopArchitect } from '~/lib/architect-dispatch';
import { clearQueue } from '~/lib/queue';
import { ConfirmButtons } from '~/components/ui/ConfirmButtons';
import { t } from '~/lib/i18n';

export function QueueBar(props: {
  queued: InitiativeRow[];
  progress: { done: number; total: number; pct: number };
  onRun: () => void;
}) {
  const empty = (): boolean => props.queued.length === 0;

  return (
    <div class="rt-queuebar">
      <div
        class="rt-qbar-progress"
        title={t('{done}/{total} tasks completed', { done: props.progress.done, total: props.progress.total })}
      >
        <span class="rt-qbar-fill" style={{ width: `${props.progress.pct}%` }} />
      </div>
      <span class="rt-qbar-stat">
        {t('{done}/{total} tasks · {queued} queued', { done: props.progress.done, total: props.progress.total, queued: props.queued.length })}
      </span>
      {/* LAL9 — a live conv without an anchor keeps its PREVIOUS
          initiative_id, so the red WORKING highlight may point at the
          wrong story. Warn in the bar instead of lying in silence. */}
      <Show when={unanchoredLiveConvs().length > 0}>
        <span
          class="rt-qbar-unanchored"
          title={t('The agent skipped its anchor marker this turn — the WORKING highlight may show the previous initiative, not what is actually running')}
        >
          ⚠ <For each={unanchoredLiveConvs()}>{(c) => <span>{c} </span>}</For>
          {t('no anchor — the highlight may be the previous initiative')}
        </span>
      </Show>
      <div class="ml-auto flex items-center gap-2 flex-shrink-0">
        <Show
          when={!isArchitectWorking()}
          fallback={
            <span class="rt-qbtn rt-qbtn-running" title={t('The queue is running — the Architect is working')}>
              <span class="rt-qbar-spinner" aria-hidden="true" /> {t('Running…')}
            </span>
          }
        >
          <button
            type="button"
            onClick={() => props.onRun()}
            disabled={empty()}
            class="rt-qbtn rt-qbtn-run"
            title={t('Run the queued stories, in order')}
          >
            ▶ {t('Run queue')}
          </button>
        </Show>
        <Show when={isArchitectWorking()}>
          <button
            type="button"
            onClick={() => { void stopArchitect(); }}
            class="rt-qbtn rt-qbtn-stop"
            title={t('Stop the current run')}
          >
            ⏹ {t('Stop')}
          </button>
        </Show>
        <ConfirmButtons
          question={t('Clear the queue?')}
          onConfirm={clearQueue}
          questionClass="rt-qbar-stat"
          confirmClass="rt-qbtn rt-qbtn-stop"
          cancelClass="rt-qbtn rt-qbtn-clear"
          trigger={(arm) => (
            <button
              type="button"
              onClick={arm}
              disabled={empty()}
              class="rt-qbtn rt-qbtn-clear"
              title={t("Clear the queue (asks for confirmation; doesn't affect what's already running)")}
            >
              {t('Reset')}
            </button>
          )}
        />
      </div>
    </div>
  );
}

export default QueueBar;
