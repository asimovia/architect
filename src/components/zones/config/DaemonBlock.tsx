import { createSignal } from 'solid-js';
import { daemonStore } from '~/state/daemon';
import { mcAlert, mcConfirm } from '~/lib/modal';
import { Block, KV, BtnRow, Btn } from './atoms';
import { CLUSTER_CONFIG_KEY, normalizeClusterJson, saveClusterConfig } from './cluster-config';
import CommandBlock from '~/components/CommandBlock';
import { recallDaemonHome } from '~/lib/daemon-home';

/** " (<start command>)" when we know it, else "". */
function startHint(): string {
  const h = recallDaemonHome();
  return h ? ` (${h.start})` : '';
}

export function DaemonBlock() {
  const [busy, setBusy] = createSignal<'shutdown' | null>(null);

  async function forceShutdown() {
    const ok = await mcConfirm(
      `Stop the local daemon? You will lose the WS feed until you restart it${startHint()}.`,
      { title: 'Force shutdown daemon', okLabel: 'Shutdown', danger: true },
    );
    if (!ok) return;
    const c = daemonStore.state.client;
    if (!c) return;
    setBusy('shutdown');
    try {
      const r = await c.shutdown();
      if (!r.ok && r.status !== 0) void mcAlert(`Shutdown failed: ${r.status} ${r.body.slice(0, 200)}`, { title: 'Error' });
      else void mcAlert(`Daemon stopping.${startHint() ? ` Bring it back with:\n\n  ${recallDaemonHome()?.start}` : ''}`, { title: 'Shutting down' });
    } finally { setBusy(null); }
  }

  async function toggleAutoUpdate() {
    const on = daemonStore.state.autoUpdateEnabled;
    const ok = await mcConfirm(
      `Auto-update is currently ${on ? 'ON' : 'OFF'}. Turn it ${on ? 'off' : 'on'}? This sets "daemon.auto_update" in the cluster config.`,
      { title: 'Toggle daemon.auto_update', okLabel: on ? 'Turn off' : 'Turn on' },
    );
    if (!ok) return;
    const c = daemonStore.state.client;
    const key = daemonStore.state.activeId;
    if (!c || !key) return;
    const cur = await c.projectConfigGet(CLUSTER_CONFIG_KEY);
    if (!cur.ok && cur.failure !== 'not_found') { void mcAlert(cur.error, { title: 'Error' }); return; }
    const norm = normalizeClusterJson(cur.ok ? cur.data : '{}');
    if (!norm.ok) { void mcAlert(norm.error, { title: 'Error' }); return; }
    const cfg = JSON.parse(norm.text) as Record<string, unknown>;
    const daemon = (cfg.daemon && typeof cfg.daemon === 'object' ? cfg.daemon : {}) as Record<string, unknown>;
    cfg.daemon = { ...daemon, auto_update: !on };
    const err = await saveClusterConfig(c, key, JSON.stringify(cfg));
    if (err) void mcAlert(err, { title: 'Error' });
    else void mcAlert(`Auto-update set to ${!on ? 'ON' : 'OFF'} in the cluster config.`, { title: 'Saved' });
  }

  const h = () => daemonStore.state.health;
  return (
    <Block title="Daemon" subtitle="Local meshcore process controls.">
      <KV k="version" v={h()?.version ?? '—'} />
      <KV k="implementation" v={h()?.implementation ?? '—'} />
      <KV k="auto_update" v={daemonStore.state.autoUpdateEnabled ? 'true' : 'false'} />
      <KV k="self-update" v={daemonStore.state.supportsSelfUpdate ? 'supported' : 'not supported'} />
      <BtnRow>
        <Btn onClick={() => { void toggleAutoUpdate(); }}>toggle auto_update ({daemonStore.state.autoUpdateEnabled ? 'on → off' : 'off → on'})</Btn>
        <Btn onClick={forceShutdown} disabled={busy() !== null} danger>{busy() === 'shutdown' ? '…' : 'force shutdown daemon'}</Btn>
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
              From any terminal. It keeps running after you close the terminal or VS Code.
            </p>
            <CommandBlock label="Start">{home.start}</CommandBlock>
            <CommandBlock label="Stop">{home.stop}</CommandBlock>
          </div>
        );
      })()}
    </Block>
  );
}
