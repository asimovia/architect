import { Show, createSignal } from 'solid-js';
import { daemonStore } from '~/state/daemon';
import { clusterInfo } from '~/state/project';
import { Block, KV, BtnRow, Btn } from './atoms';
import { CLUSTER_CONFIG_KEY, normalizeClusterJson, saveClusterConfig } from './cluster-config';
import { t } from '~/lib/i18n';

/** Cluster identity + an inline JSON editor for the `cluster` config. */
export function ClusterBlock() {
  const info = () => clusterInfo();
  const [draft, setDraft] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [saved, setSaved] = createSignal(false);
  // The project the draft was read from; a switch discards it.
  let draftFor: string | null = null;
  const editing = (): boolean => draft() !== null && draftFor === daemonStore.state.activeId;

  const startEdit = async (): Promise<void> => {
    const c = daemonStore.state.client;
    const key = daemonStore.state.activeId;
    if (!c || !key) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    const res = await c.projectConfigGet(CLUSTER_CONFIG_KEY);
    setBusy(false);
    if (daemonStore.state.activeId !== key) return;
    // A project without the key yet starts from what the snapshot knows.
    const text = res.ok ? res.data : res.failure === 'not_found' ? JSON.stringify(info() ?? {}, null, 1) : null;
    if (text === null) { setError(res.ok ? null : res.error); return; }
    const norm = normalizeClusterJson(text);
    draftFor = key;
    setDraft(norm.ok ? norm.text : text);
  };

  const save = async (): Promise<void> => {
    const c = daemonStore.state.client;
    const key = daemonStore.state.activeId;
    const text = draft();
    if (!c || !key || text === null || draftFor !== key) return;
    setBusy(true);
    setError(null);
    const err = await saveClusterConfig(c, key, text);
    setBusy(false);
    if (err) { setError(err); return; }
    setDraft(null);
    setSaved(true);
  };

  return (
    <Block title={t('Cluster')} subtitle={t('Stored as the project config “cluster” (JSON).')}>
      <KV k="id" v={info()?.id ?? '—'} />
      <KV k="name" v={info()?.name ?? '—'} />
      <KV k="type" v={info()?.type ?? '—'} />
      <KV k="port" v={String(daemonStore.state.health?.port ?? '—')} />
      <KV k="identity" v={daemonStore.state.health?.identity ?? '—'} />
      <Show
        when={editing()}
        fallback={
          <BtnRow>
            <Btn onClick={() => { void startEdit(); }} disabled={busy()}>{busy() ? '…' : t('edit cluster config')}</Btn>
          </BtnRow>
        }
      >
        <textarea
          value={draft() ?? ''}
          onInput={(e) => setDraft(e.currentTarget.value)}
          spellcheck={false}
          rows={14}
          class="mt-2 w-full bg-[#020617] border border-gray-700/40 rounded px-2.5 py-1.5 text-[12px] font-mono text-gray-100 focus:outline-none focus:border-emerald-500/55"
          aria-label={t('Cluster config (JSON)')}
        />
        <BtnRow>
          <Btn onClick={() => { void save(); }} disabled={busy()}>{busy() ? t('saving…') : t('save')}</Btn>
          <Btn onClick={() => { setDraft(null); setError(null); }} disabled={busy()}>{t('cancel')}</Btn>
        </BtnRow>
      </Show>
      <Show when={error()}>
        <p class="mt-2 text-[11px] text-red-300 font-mono whitespace-pre-wrap">{error()}</p>
      </Show>
      <Show when={saved() && !editing()}>
        <p class="mt-2 text-[11px] text-emerald-300">{t('Saved.')}</p>
      </Show>
    </Block>
  );
}
