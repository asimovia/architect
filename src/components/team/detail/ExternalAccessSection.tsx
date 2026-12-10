/**
 * ExternalAccessSection — TEG-3 exposure toggle, bearer token and the
 * connection snippet (MemberDetailPanel section 4).
 *
 * The project stores only the exposure; the bearer token is minted by
 * `/team/<id>/token/rotate` and known in this tab only after that call
 * (teamStore's in-memory `tokens`, never localStorage). Going external
 * mints one. It is never rendered unless the operator reveals it — the
 * masked field and the snippet's `<token — use Copy>` placeholder exist
 * so a shared screen doesn't leak a credential that never expires.
 * Copy always puts the REAL token on the clipboard.
 *
 * Revoke and Regenerate are destructive and immediate (old token dies
 * on the spot), so both are inline two-step confirms — never the native
 * blocking `confirm()`, which freezes the WS pump along with the UI.
 */

import { Show, createEffect, createSignal } from 'solid-js';
import { daemonStore } from '~/state/daemon';
import { teamStore } from '~/state/team';
import type { ProjectFields } from '~/lib/daemon-client';
import { connectionSnippet } from '~/lib/team-snippet';
import { useClipboard } from '~/lib/use-clipboard';
import { ConfirmButtons } from '~/components/ui/ConfirmButtons';
import { t } from '~/lib/i18n';

const TOKEN_MASK = '••••••••••••••••••••••••';

export function ExternalAccessSection(props: {
  memberId: string;
  exposure: string;
  savingSection: string | null;
  onError: (msg: string) => void;
  /** Write one section; the panel owns the store call. */
  onSave: (section: string, fields: ProjectFields) => Promise<void>;
  onSavingSection: (section: string | null) => void;
}) {
  const client = () => daemonStore.state.client;
  const isExternal = (): boolean => props.exposure === 'external';
  const token = (): string | null => teamStore.state.tokens[props.memberId] ?? null;

  const [open, setOpen] = createSignal(false);
  const [revealed, setRevealed] = createSignal(false);
  const [snippetOpen, setSnippetOpen] = createSignal(false);
  const clip = useClipboard();

  // Open by default for already-external members. The member may not be
  // loaded on mount, so seed reactively rather than once.
  createEffect(() => { if (isExternal()) setOpen(true); });

  const snippet = (tok: string): string =>
    connectionSnippet({
      memberId: props.memberId,
      token: tok,
      clusterId: client()?.transport.projectId ?? daemonStore.state.activeId ?? '<cluster-id>',
      httpBase: client()?.transport.httpBase,
    });

  const copy = (what: 'token' | 'snippet', text: string): void => {
    void clip.copy(text, what).then((ok) => {
      if (!ok) props.onError(t('Copy failed — your browser blocked clipboard access.'));
    });
  };

  const goExternal = async (): Promise<void> => {
    if (isExternal()) return;
    await props.onSave('exposure', { exposure: 'external' });
    if (teamStore.get(props.memberId)?.exposure === 'external') await regenerate();
  };

  const revoke = async (): Promise<void> => {
    if (!isExternal()) return;
    setRevealed(false);
    await props.onSave('exposure', { exposure: 'internal' });
  };

  const regenerate = async (): Promise<void> => {
    const c = client();
    if (!c) {
      props.onError(t('Not connected to the daemon — reconnect (reload the page) and try again.'));
      return;
    }
    props.onSavingSection('token');
    const res = await teamStore.rotateToken(c, props.memberId);
    props.onSavingSection(null);
    if (!res.ok) props.onError(t('Token regeneration failed (HTTP {status}).', { status: res.status }));
  };

  return (
    <section class="space-y-3 pt-2 border-t border-gray-800/60">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        class="w-full flex items-center justify-between gap-2 text-left"
        aria-expanded={open()}
      >
        <h3 class="font-mono text-[10px] uppercase tracking-[0.14em] text-gray-500">
          <span class="inline-block w-3 text-gray-600" aria-hidden="true">{open() ? '▾' : '▸'}</span>
          {t('External access')}
        </h3>
        <Show when={isExternal()}>
          <span class="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-wider text-sky-200 bg-sky-500/10 border border-sky-500/30 rounded px-1.5 py-0.5">
            ↗ {t('external')}
          </span>
        </Show>
      </button>

      <Show when={open()}>
        <div class="space-y-3">
          <p class="text-[11px] text-gray-500 leading-snug">
            {t('External members can be queried by other software on this machine (another project, a bare CLI session) via a per-member token. Internal members are reachable from this cockpit only.')}
          </p>

          {/* Segmented Internal / External */}
          <div class="flex gap-1" role="group" aria-label={t('Exposure')}>
            <ConfirmButtons
              question={t('Cut off external callers?')}
              onConfirm={() => { void revoke(); }}
              trigger={(arm) => (
                <button
                  type="button"
                  onClick={() => (isExternal() ? arm() : undefined)}
                  disabled={props.savingSection === 'exposure'}
                  aria-pressed={!isExternal()}
                  class="px-2.5 py-1.5 text-[12px] font-mono border transition flex-shrink-0 disabled:opacity-50"
                  classList={{
                    'bg-emerald-500/12 border-emerald-500/60 text-white': !isExternal(),
                    'bg-[rgba(11,18,32,0.5)] border-gray-700/40 text-gray-300 hover:text-gray-100': isExternal(),
                  }}
                >{t('Internal')}</button>
              )}
            />
            <button
              type="button"
              onClick={() => { void goExternal(); }}
              disabled={props.savingSection === 'exposure'}
              aria-pressed={isExternal()}
              class="px-2.5 py-1.5 text-[12px] font-mono border transition flex-shrink-0 disabled:opacity-50"
              classList={{
                'bg-sky-500/12 border-sky-500/60 text-white': isExternal(),
                'bg-[rgba(11,18,32,0.5)] border-gray-700/40 text-gray-300 hover:text-gray-100': !isExternal(),
              }}
            >{t('External')}</button>
            <Show when={props.savingSection === 'exposure'}>
              <span class="self-center text-[11px] font-mono text-gray-500">{t('Saving…')}</span>
            </Show>
          </div>

          <Show when={isExternal()}>
            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <span class="font-mono text-[10px] uppercase tracking-wider text-gray-500">{t('Bearer token')}</span>
                <span class="text-[10px] text-gray-600">{t('Never expires — rotate or revoke below.')}</span>
              </div>
              <Show
                when={token()}
                fallback={
                  <p class="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded px-2.5 py-1.5">
                    {t('The token is only shown right after it is minted. Regenerate to get a new one (the current token stops working).')}
                  </p>
                }
              >
                <div class="flex gap-1.5 items-center">
                  <code class="flex-1 min-w-0 truncate bg-[#020617] border border-gray-700/40 rounded px-2.5 py-1.5 text-[12px] font-mono text-gray-100 select-all">
                    {revealed() ? token() : TOKEN_MASK}
                  </code>
                  <button
                    type="button"
                    onClick={() => setRevealed((v) => !v)}
                    class="flex-shrink-0 text-[11px] font-mono text-gray-400 hover:text-gray-100 border border-gray-700/50 hover:border-gray-500/60 rounded px-2 py-1.5"
                    title={revealed() ? t('Hide token') : t('Reveal token')}
                  >{revealed() ? t('Hide') : t('Reveal')}</button>
                  <button
                    type="button"
                    onClick={() => copy('token', token() ?? '')}
                    class="flex-shrink-0 text-[11px] font-mono text-emerald-300 hover:text-emerald-200 border border-emerald-500/30 hover:border-emerald-500/60 rounded px-2 py-1.5"
                    title={t('Copy token to clipboard')}
                  >{clip.isCopied('token') ? t('Copied ✓') : t('Copy')}</button>
                </div>
              </Show>
              <div class="flex gap-1.5 pt-0.5">
                <ConfirmButtons
                  question={t('The old token stops working immediately.')}
                  confirmLabel={t('Regenerate')}
                  onConfirm={() => { void regenerate(); }}
                  trigger={(arm) => (
                    <button
                      type="button"
                      onClick={arm}
                      disabled={props.savingSection === 'token'}
                      class="text-[11px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 rounded px-2.5 py-1.5 disabled:opacity-50"
                      title={t('Mint a new token — the old one stops working immediately')}
                    >{props.savingSection === 'token' ? t('Regenerating…') : t('Regenerate')}</button>
                  )}
                />
                <ConfirmButtons
                  question={t('Destroy the token and cut off external callers?')}
                  confirmLabel={t('Revoke')}
                  onConfirm={() => { void revoke(); }}
                  trigger={(arm) => (
                    <button
                      type="button"
                      onClick={arm}
                      disabled={props.savingSection === 'exposure'}
                      class="text-[11px] font-mono text-red-300 bg-red-500/10 border border-red-500/30 hover:bg-red-500/20 rounded px-2.5 py-1.5 disabled:opacity-50"
                      title={t('Make the member private and destroy its token')}
                    >{t('Revoke access')}</button>
                  )}
                />
              </div>
            </div>

            {/* Connection snippet — collapsed by default. */}
            <Show when={token()}>
              <div class="space-y-1.5">
                <div class="flex items-center justify-between">
                  <span class="font-mono text-[10px] uppercase tracking-wider text-gray-500">{t('Connection snippet')}</span>
                  <div class="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSnippetOpen((v) => !v)}
                      class="text-[11px] font-mono uppercase tracking-wider text-gray-400 hover:text-gray-100 border border-gray-700/50 hover:border-gray-500/60 rounded px-2 py-1"
                      aria-expanded={snippetOpen()}
                    >{snippetOpen() ? t('Hide') : t('Show')}</button>
                    <button
                      type="button"
                      onClick={() => copy('snippet', snippet(token() ?? ''))}
                      class="text-[11px] font-mono uppercase tracking-wider text-emerald-300 hover:text-emerald-200 border border-emerald-500/30 hover:border-emerald-500/60 rounded px-2 py-1"
                      title={t('Copy the ready-to-paste snippet (includes the real token)')}
                    >{clip.isCopied('snippet') ? t('Copied ✓') : t('Copy')}</button>
                  </div>
                </div>
                <Show when={snippetOpen()}>
                  <pre class="bg-[#020617] border border-gray-700/40 rounded px-2.5 py-2 text-[11px] font-mono leading-relaxed text-gray-200 overflow-x-auto whitespace-pre">
                    {snippet(revealed() ? (token() ?? '') : '<token — use Copy>')}
                  </pre>
                  <p class="text-[10px] text-gray-600 leading-snug">
                    {t("Hand this to the consuming project. The copied version always contains the real token; the endpoint is this machine's shared daemon (loopback only).")}
                  </p>
                </Show>
              </div>
            </Show>
          </Show>
        </div>
      </Show>
    </section>
  );
}

export default ExternalAccessSection;
