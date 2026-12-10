import { createSignal } from 'solid-js';
import { daemonStore } from '~/state/daemon';
import { mcAlert, mcConfirm } from '~/lib/modal';
import { Block, KV, BtnRow, Btn } from './atoms';
import { CLUSTER_CONFIG_KEY, normalizeClusterJson, saveClusterConfig } from './cluster-config';
import CommandBlock from '~/components/CommandBlock';
import { recallDaemonHome } from '~/lib/daemon-home';
import { t } from '~/lib/i18n';

/** " (<start command>)" when we know it, else "". */
function startHint(): string {
  const h = recallDaemonHome();
  return h ? ` (${h.start})` : '';
}

export function DaemonBlock() {
  const [busy, setBusy] = createSignal<'shutdown' | null>(null);

  async function forceShutdown() {
    const ok = await mcConfirm(
      t('Stop the local daemon? You will lose the WS feed until you restart it{hint}.', { hint: startHint() }),
      { title: t('Force shutdown daemon'), okLabel: t('Shutdown'), danger: true },
    );
    if (!ok) return;
    const c = daemonStore.state.client;
    if (!c) return;
    setBusy('shutdown');
    try {
      const r = await c.shutdown();
      if (!r.ok && r.status !== 0) void mcAlert(t('Shutdown failed: {status} {body}', { status: r.status, body: r.body.slice(0, 200) }), { title: t('Error') });
      else void mcAlert(t('Daemon stopping.') + (startHint() ? ' ' + t('Bring it back with:') + `\n\n  ${recallDaemonHome()?.start}` : ''), { title: t('Shutting down') });
    } finally { setBusy(null); }
  }

  async function toggleAutoUpdate() {
    const on = daemonStore.state.autoUpdateEnabled;
    const ok = await mcConfirm(
      on ? t('Auto-update is currently ON. Turn it off? This sets "daemon.auto_update" in the cluster config.') : t('Auto-update is currently OFF. Turn it on? This sets "daemon.auto_update" in the cluster config.'),
      { title: 'Toggle daemon.auto_update', okLabel: on ? t('Turn off') : t('Turn on') },
    );
    if (!ok) return;
    const c = daemonStore.state.client;
    const key = daemonStore.state.activeId;
    if (!c || !key) return;
    const cur = await c.projectConfigGet(CLUSTER_CONFIG_KEY);
    if (!cur.ok && cur.failure !== 'not_found') { void mcAlert(cur.error, { title: t('Error') }); return; }
    const norm = normalizeClusterJson(cur.ok ? cur.data : '{}');
    if (!norm.ok) { void mcAlert(norm.error, { title: t('Error') }); return; }
    const cfg = JSON.parse(norm.text) as Record<string, unknown>;
    const daemon = (cfg.daemon && typeof cfg.daemon === 'object' ? cfg.daemon : {}) as Record<string, unknown>;
    cfg.daemon = { ...daemon, auto_update: !on };
    const err = await saveClusterConfig(c, key, JSON.stringify(cfg));
    if (err) void mcAlert(err, { title: t('Error') });
    else void mcAlert(!on ? t('Auto-update set to ON in the cluster config.') : t('Auto-update set to OFF in the cluster config.'), { title: t('Saved') });
  }

  const h = () => daemonStore.state.health;
  return (
    <Block title={t('Daemon')} subtitle={t('Local meshcore process controls.')}>
      <KV k="version" v={h()?.version ?? '—'} />
      <KV k="implementation" v={h()?.implementation ?? '—'} />
      <KV k="auto_update" v={daemonStore.state.autoUpdateEnabled ? 'true' : 'false'} />
      <KV k="self-update" v={daemonStore.state.supportsSelfUpdate ? t('supported') : t('not supported')} />
      <BtnRow>
        <Btn onClick={() => { void toggleAutoUpdate(); }}>{daemonStore.state.autoUpdateEnabled ? t('toggle auto_update (on → off)') : t('toggle auto_update (off → on)')}</Btn>
        <Btn onClick={forceShutdown} disabled={busy() !== null} danger>{busy() === 'shutdown' ? '…' : t('force shutdown daemon')}</Btn>
      </BtnRow>
      {/* 2026-09-27 — the two commands the operator pastes into any terminal.
          Absolute paths, from /health.home; the daemon runs in its own
          session, so closing that terminal (or VS Code) does not stop it. */}
      {(() => {
        const home = recallDaemonHome();
        if (!home) return null;
        return (
          <div class="mt-3 space-y-2">
            <p class="text-[11.5px] text-gray-500 leading-relaxed">
              {t('From any terminal. It keeps running after you close the terminal or VS Code.')}
            </p>
            <CommandBlock label={t('Start')}>{home.start}</CommandBlock>
            <CommandBlock label={t('Stop')}>{home.stop}</CommandBlock>
          </div>
        );
      })()}
    </Block>
  );
}
