/**
 * MemberDetailPanel — ATM6. Right-hand editor sliding over the roster.
 *
 * Per-section save: each section writes only its own fields, carrying the
 * `rev` of the member record this panel read. When the member changed in
 * the meantime the save is refused (409); the store re-reads the member
 * and the panel says so — nothing is overwritten blindly.
 *
 * AX17 split the sections out to `team/detail/`; what stays here is the
 * shell: the working copies seeded from the member, the `saveSection`
 * plumbing every section shares, and the danger zone (delete, which
 * reports any record still pointing at the member).
 */

import { Show, createEffect, createResource, createSignal, onMount } from 'solid-js';
import { daemonStore } from '~/state/daemon';
import { danglingText, memberName, teamStore } from '~/state/team';
import { clientsStore } from '~/state/clients';
import { DEFAULT_PROVIDER } from '~/lib/models';
import type { EngineChoice } from '~/components/team/ClientModelEffortPicker';
import { engineFromSaved, isEngineDirty } from '~/lib/team-engine-draft';
import { ModelSection } from '~/components/team/detail/ModelSection';
import { PromptSection } from '~/components/team/detail/PromptSection';
import { ContextSection } from '~/components/team/detail/ContextSection';
import { ExternalAccessSection } from '~/components/team/detail/ExternalAccessSection';
import { MemberAvatar } from '~/components/team/MemberAvatar';
import type { ProjectFields } from '~/lib/daemon-client';
import { ConfirmButtons } from '~/components/ui/ConfirmButtons';
import { t } from '~/lib/i18n';

export default function MemberDetailPanel(props: {
  memberId: string;
  onClose: () => void;
  onDeleted?: (info: string | null) => void;
  onDuplicated?: (id: string) => void;
}) {
  const client = () => daemonStore.state.client;
  const member = () => teamStore.get(props.memberId);

  // Lazy-load the member record (init-prompt body + rev). Re-reads when
  // the roster reports a newer rev.
  const [detail] = createResource(
    () => ({ id: props.memberId, rev: member()?.rev ?? 0 }),
    async ({ id }) => {
      const c = client();
      if (!c) return null;
      return teamStore.detail(c, id);
    },
  );

  // Editable working copies (seeded from the member / detail once loaded).
  const [engine, setEngine] = createSignal<EngineChoice>({
    client: 'claude-code',
    provider: DEFAULT_PROVIDER,
    model: 'sonnet',
    effort: 'default',
  });
  const [prompt, setPrompt] = createSignal<string>('');
  const [context, setContext] = createSignal<string[]>([]);
  const [promptTab, setPromptTab] = createSignal<'edit' | 'preview'>('edit');

  const [savingSection, setSavingSection] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [saved, setSaved] = createSignal<string | null>(null);
  const [duplicating, setDuplicating] = createSignal(false);
  // ATM16 — which member the engine draft was seeded from. A background
  // roster refresh must not silently discard an unsaved draft.
  const [engineSeededFor, setEngineSeededFor] = createSignal<string | null>(null);
  // ATM16 — the draft left the browser only via the section Save. While it
  // differs from the saved card, open headers (correctly) keep showing the
  // saved engine — the badge says so instead of looking like a sync bug.
  const engineDirty = (): boolean => isEngineDirty(member() ?? undefined, engine());

  // DM-CLI-13 — re-probe the client/provider catalog whenever this panel
  // opens. It is one cheap GET (the daemon probes `which` + key presence
  // fresh per request) and it is the difference between "I set the Meta key
  // in ⚙ General and the dropdown still won't offer it" and it being there.
  // The catalog is otherwise fetched once per cluster, so a key saved in
  // ANOTHER cockpit tab — or in the config screen of a tab you then left —
  // would never reach this dropdown until a reload.
  onMount(() => {
    const c = daemonStore.state.client;
    if (c) void clientsStore.hydrate(c);
  });

  // Seed working copies once the frontmatter + body are available.
  // ATM16 — the engine draft is re-seeded only into a clean draft (or for a
  // different member): a background re-hydrate while the operator is picking
  // a model must not silently eat the pick. Refs/prompt keep the old
  // always-reseed behaviour (separate sections, separate concern).
  createEffect(() => {
    const m = member();
    if (m && (engineSeededFor() !== props.memberId || !engineDirty())) {
      setEngine(engineFromSaved(m));
      setEngineSeededFor(props.memberId);
    }
  });
  createEffect(() => {
    const m = member();
    if (m) setContext(Array.isArray(m.context) ? [...m.context] : []);
    const d = detail();
    if (d) setPrompt(d.body ?? '');
  });

  const exposure = () => member()?.exposure ?? 'internal';

  const saveSection = async (section: string, fields: ProjectFields): Promise<void> => {
    const c = client();
    const rev = detail()?.rev ?? member()?.rev;
    if (!c || rev === undefined) {
      setError(t('Not connected to the daemon — reconnect (reload the page) and try again.'));
      return;
    }
    setSavingSection(section);
    setError(null);
    setSaved(null);
    const res = await teamStore.update(c, props.memberId, fields, rev);
    setSavingSection(null);
    if (!res.ok) {
      // The daemon's own reason: "model is mandatory", "changed since rev 4".
      setError(
        res.conflict
          ? t('This member was changed elsewhere since you opened it. The panel now shows the current version — re-apply your edit and save again.')
          : res.error || t('Save failed.'),
      );
      return;
    }
    setSaved(t('Saved.'));
  };

  const del = async (): Promise<void> => {
    const c = client();
    if (!c) {
      setError(t('Not connected to the daemon — reconnect (reload the page) and try again.'));
      return;
    }
    const res = await teamStore.remove(c, props.memberId);
    if (res.ok) {
      props.onDeleted?.(danglingText(res.dangling));
      props.onClose();
      return;
    }
    setError(res.conflict
      ? t('This member was changed elsewhere since you opened it. The panel now shows the current version — delete again if you still mean it.')
      : res.error || t('Delete failed.'));
  };

  /** TMR3 — the whole card under a new id, for the operator who wants a
   *  variant of a member instead of writing one from scratch. */
  const duplicate = async (): Promise<void> => {
    const c = client();
    if (!c || duplicating()) return;
    setDuplicating(true);
    setError(null);
    const res = await teamStore.duplicate(c, props.memberId);
    setDuplicating(false);
    if (!res.ok) {
      setError(res.error || t('Duplicate failed.'));
      return;
    }
    props.onDuplicated?.(res.id);
  };

  return (
    <div class="fixed inset-0 z-50 flex justify-end" onClick={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div class="absolute inset-0 bg-[rgba(10,10,11,0.6)] backdrop-blur-sm" aria-hidden="true" />
      <aside class="relative w-full max-w-xl h-full bg-[#121214] border-l border-gray-700/40 shadow-2xl flex flex-col">
        <header class="flex items-center gap-2.5 px-4 py-3 border-b border-gray-800/60">
          <MemberAvatar name={memberName(member()) || props.memberId} />
          <div class="flex-1 min-w-0">
            <h2 class="text-[15px] font-semibold text-gray-100 truncate">{memberName(member()) || props.memberId}</h2>
            <div class="flex items-center gap-1.5 mt-0.5">
              <span class="font-mono text-[9px] uppercase tracking-wider text-gray-500">
                {props.memberId}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { void duplicate(); }}
            disabled={duplicating()}
            class="text-[11px] font-mono uppercase tracking-wider text-gray-300 hover:text-emerald-200 border border-gray-700/60 hover:border-emerald-500/50 rounded px-2 py-1 disabled:opacity-50"
            title={t('Create a copy of this member — engine, context and init prompt included')}
          >{duplicating() ? '…' : t('Duplicate')}</button>
          <button type="button" onClick={props.onClose} class="text-gray-400 hover:text-gray-100 px-2 py-1" aria-label={t('Close')}>✕</button>
        </header>

        <div class="flex-1 overflow-y-auto px-4 py-4 space-y-6">
          <Show when={error()}>
            <div class="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-[12px] text-red-200">{error()}</div>
          </Show>
          <Show when={saved()}>
            <div class="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[12px] text-emerald-200">
              {saved()}
            </div>
          </Show>
          <ModelSection
            value={engine()}
            onChange={setEngine}
            saving={savingSection() === 'model'}
            dirty={engineDirty()}
            onSave={(body) => { void saveSection('model', body); }}
          />

          <PromptSection
            prompt={prompt()}
            onPrompt={setPrompt}
            tab={promptTab()}
            onTab={setPromptTab}
            saving={savingSection() === 'prompt'}
            onSave={(body) => { void saveSection('prompt', body); }}
          />

          <ContextSection
            context={context()}
            onContext={setContext}
            saving={savingSection() === 'context'}
            onSave={(body) => { void saveSection('context', body); }}
          />

          <ExternalAccessSection
            memberId={props.memberId}
            exposure={exposure()}
            savingSection={savingSection()}
            onError={setError}
            onSave={saveSection}
            onSavingSection={setSavingSection}
          />


          <section class="space-y-2 pt-2 border-t border-gray-800/60">
            <h3 class="font-mono text-[10px] uppercase tracking-[0.14em] text-red-400/80">{t('Danger zone')}</h3>
            <ConfirmButtons
              question={t('Delete "{name}"? Records that point at it are listed afterwards.', { name: memberName(member()) || props.memberId })}
              confirmLabel={t('Delete')}
              onConfirm={() => { void del(); }}
              trigger={(arm) => (
                <button
                  type="button"
                  onClick={arm}
                  class="text-[12px] font-mono text-red-300 bg-red-500/10 border border-red-500/30 hover:bg-red-500/20 rounded px-3 py-1.5"
                >{t('Delete member')}</button>
              )}
            />
          </section>
        </div>
      </aside>
    </div>
  );
}
