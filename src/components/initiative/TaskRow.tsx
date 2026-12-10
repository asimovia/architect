/**
 * TaskRow — one task on the roadmap timeline (V107.43 redesign,
 * field report 2026-06-13).
 *
 * Reading left → right (people scan from the left):
 *
 *   [state]  [code]   task title …………………………………   [DES|RES]
 *
 *   - state  — an explicit glyph (the FIRST thing the eye meets):
 *                pending  → hollow square (checkbox)
 *                active   → hollow ring (ready / up next)
 *                working  → SPINNER, and the title softly blinks
 *                blocked  → "!"
 *                done     → ✓
 *   - code   — fixed-width, dimmed (the title carries the meaning).
 *   - title  — the star; blinks softly in the working hue while live.
 *
 * "working" is DERIVED LIVE from `activeTaskIds()` (a daemon-authoritative
 * set of task_ids with a streaming conv), NOT from the on-disk status.
 * Because every row checks the set independently, N tasks across N
 * modules can all show the spinner + blink simultaneously.
 */

import { Show, createSignal } from 'solid-js';
import { activeTaskIds, type TaskRow as Task } from '~/state/project';
import { displayTaskId } from '~/lib/task-id';
import { useRecord } from '~/lib/use-record';
import { extractDescription, taskResolution } from '~/lib/task-md';
import { smartTs } from '~/lib/format-time';
import { CollapsibleText } from '~/components/ui/CollapsibleText';
import { isTaskOpen, toggleTaskOpen } from '~/components/initiative/task-expand-state';
import { TaskDetail } from '~/components/initiative/TaskDetail';
import { t } from '~/lib/i18n';

type TaskVState = 'done' | 'working' | 'active' | 'blocked' | 'pending' | 'cancelled';
type SummaryView = 'des' | 'res';

function taskVState(task: Task, live: boolean): TaskVState {
  if (live) return 'working';
  switch (task.status) {
    case 'done': return 'done';
    // RSV1 — closed on purpose, never carried out. Distinct from `done`
    // (an achievement) and from `pending` (outstanding work).
    case 'cancelled': return 'cancelled';
    case 'blocked': return 'blocked';
    case 'active': return 'active';
    default: return 'pending'; // backlog, next
  }
}

/** The task's module badge — a task owns a single module (Standard §4). */
function taskModules(task: Task): string[] {
  const single = (task.module ?? '').trim();
  return single ? [single] : [];
}

const TASK_STATE_TITLE: Record<TaskVState, string> = {
  working: t('In progress — an agent is working on this task now'),
  done: t('Completed'),
  active: t('Active — ready to start'),
  blocked: t('Blocked'),
  pending: t('Pending'),
  cancelled: t('Cancelled — closed without being carried out; not counted in progress'),
};

export function TaskRow(props: { task: Task; archived?: boolean }) {
  const live = (): boolean => activeTaskIds().has(props.task.id);
  const vstate = (): TaskVState => taskVState(props.task, live());
  const mods = (): string[] => taskModules(props.task);
  const stateTitle = (): string => TASK_STATE_TITLE[vstate()];

  // The record read lives at row level (RTR2) so both the always-visible
  // summary line and the deep-expanded TaskDetail share one read.
  const file = useRecord(() => ({ id: props.task.id, rev: props.task.rev }));
  const description = (): string => extractDescription(file.body());
  const resolution = (): string => taskResolution(file.record());
  const hasRes = (): boolean => resolution().length > 0;
  const hasDes = (): boolean => description().length > 0;
  // Who closed it and when — `extra` fields, shown without expanding.
  const completedAt = (): string => smartTs(String(props.task.extra?.completed_at ?? '') || null);
  const resolvedBy = (): string => String(props.task.extra?.resolved_by ?? '');

  // Default view: tasks WITH a resolution show RES; everything else DES.
  // The operator can flip it manually per task.
  const [viewOverride, setViewOverride] = createSignal<SummaryView | null>(null);
  const view = (): SummaryView => viewOverride() ?? (hasRes() ? 'res' : 'des');
  const summaryText = (): string => (view() === 'res' ? resolution() : description());

  // Colour the RES (result) line by OUTCOME so the operator scanning a running
  // queue tells success from failure at a glance:
  //   done → ok (blue)   blocked → err (red)
  // DES (the brief) stays neutral. Empty for non-res views.
  const resOutcomeClass = (): string => {
    if (view() !== 'res') return '';
    if (vstate() === 'done') return ' rt-task-summary-ok';
    if (vstate() === 'blocked') return ' rt-task-summary-err';
    return '';
  };

  // Toggle the deep inline detail from the TITLE only (operator 2026-06-19) —
  // open state is module-level so it survives every snapshot refresh.
  const open = (): boolean => isTaskOpen(props.task.id);
  const toggle = (e: MouseEvent): void => {
    e.stopPropagation();
    toggleTaskOpen(props.task.id);
  };

  const modsLabel = (): string => {
    const m = mods();
    const title = props.task.title ?? props.task.id;
    if (m.length === 0) return title;
    return `${title} · ${m.length === 1 ? t('module') : t('modules')}: ${m.join(', ')}`;
  };

  const onPickView = (v: SummaryView, e: MouseEvent): void => {
    e.stopPropagation();
    if (v === 'res' && !hasRes()) return;
    setViewOverride(v);
  };

  return (
    <li
      class={`rt-task is-${vstate()}${props.archived ? ' rt-task-archived' : ''}${open() ? ' rt-task-open' : ''}`}
    >
      {/* Timeline thread marker — neutral, lights up only where work is
       *  live so the eye lands on the exact point of the roadmap that is
       *  active right now. */}
      <span class="rt-task-node" aria-hidden="true" />

      <div class="rt-task-main">
        <div class="rt-task-line">
          <span class="rt-task-state" title={stateTitle()} aria-label={stateTitle()}>
            <Show when={vstate() === 'working'}>
              <span class="rt-task-spinner" aria-hidden="true" />
            </Show>
            <Show when={vstate() === 'done'}>
              <svg
                class="rt-task-check"
                viewBox="0 0 24 24"
                width="12"
                height="12"
                fill="none"
                stroke="currentColor"
                stroke-width="3"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12.5l4.5 4.5L19 7" />
              </svg>
            </Show>
            <Show when={vstate() === 'blocked'}>
              <span class="rt-task-bang" aria-hidden="true">!</span>
            </Show>
            <Show when={vstate() === 'active'}>
              <span class="rt-task-ring" aria-hidden="true" />
            </Show>
            <Show when={vstate() === 'pending'}>
              <span class="rt-task-box" aria-hidden="true" />
            </Show>
            <Show when={vstate() === 'cancelled'}>
              <span class="rt-task-cross" aria-hidden="true">×</span>
            </Show>
          </span>

          <span class="rt-task-code" title={props.task.id}>
            {displayTaskId(props.task.id)}
          </span>
          <span
            class="rt-task-text rt-task-toggle"
            title={modsLabel()}
            role="button"
            tabIndex={0}
            onClick={toggle}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(e as unknown as MouseEvent); } }}
          >
            {props.task.title}
          </span>
          <Show when={completedAt() || resolvedBy()}>
            <span class="rt-arch-stamp" title={[resolvedBy() && t('resolved by {who}', { who: resolvedBy() }), completedAt() && t('completed {when}', { when: completedAt() })].filter(Boolean).join(' · ')}>
              {[resolvedBy(), completedAt()].filter(Boolean).join(' · ')}
            </span>
          </Show>

          {/* RTR2 — DES/RES selector took the modules slot. Modules moved
           *  into the title's tooltip (zero pixel cost). RES is disabled
           *  until the task has a `## Resolution` body. */}
          <span class="rt-task-views" role="group" aria-label={t('Summary view')}>
            <button
              type="button"
              class={`rt-task-view-btn${view() === 'des' ? ' is-active' : ''}`}
              onClick={(e) => onPickView('des', e)}
              disabled={!hasDes()}
              title={t('Description')}
              aria-pressed={view() === 'des'}
            >
              DES
            </button>
            <button
              type="button"
              class={`rt-task-view-btn${view() === 'res' ? ' is-active' : ''}`}
              onClick={(e) => onPickView('res', e)}
              disabled={!hasRes()}
              title={hasRes() ? t('Execution result') : t('No result yet')}
              aria-pressed={view() === 'res'}
            >
              RES
            </button>
          </span>
        </div>

        {/* RTR2 — summary line under the title. Always visible when there's
         *  something to show; ~2 lines of the 11px summary, then "show
         *  more" — a teaser per row, not the full summary inline. */}
        <Show when={summaryText().length > 0}>
          <div
            class={`rt-task-summary rt-task-summary-${view()}${resOutcomeClass()}`}
            onClick={(e) => e.stopPropagation()}
          >
            <CollapsibleText text={summaryText()} markdown collapsedMaxPx={40} />
          </div>
        </Show>
      </div>

      <Show when={open()}>
        <TaskDetail task={props.task} archived={props.archived} record={file.record()} />
      </Show>
    </li>
  );
}

export default TaskRow;
