/**
 * TriggerNowButton — confirm-then-fire a manual cron run.
 *
 * Confirmation routes through the M6.1 modal harness (`mcConfirm`). A
 * `destructive: true` job gets the red-button variant so the operator
 * sees the danger.
 */

import { Show } from 'solid-js';
import { mcConfirm } from '~/lib/modal';
import { t } from '~/lib/i18n';

export default function TriggerNowButton(props: {
  jobId: string;
  jobName: string;
  destructive: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onTrigger: () => Promise<void>;
}) {
  const handleClick = async (e: MouseEvent) => {
    e.stopPropagation();
    if (props.disabled) return;
    const ok = await mcConfirm(
      props.destructive
        ? t('Trigger "{name}" now? This job is flagged destructive — make sure you mean it.', { name: props.jobName })
        : t('Trigger "{name}" now? Scheduled runs are unaffected.', { name: props.jobName }),
      {
        title: t('Trigger cron'),
        okLabel: t('Trigger'),
        cancelLabel: t('Cancel'),
        danger: props.destructive,
      },
    );
    if (!ok) return;
    await props.onTrigger();
  };

  return (
    <Show
      when={!props.disabled}
      fallback={
        <button
          type="button"
          disabled
          title={props.disabledReason ?? t('Disabled')}
          class="px-2 py-1 rounded-md text-[10px] font-medium bg-gray-800/40 border border-gray-800 text-gray-600 cursor-not-allowed"
        >
          {t('Trigger now')}
        </button>
      }
    >
      <button
        type="button"
        onClick={handleClick}
        class="px-2 py-1 rounded-md text-[10px] font-medium bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 transition-colors"
      >
        {t('Trigger now')}
      </button>
    </Show>
  );
}
