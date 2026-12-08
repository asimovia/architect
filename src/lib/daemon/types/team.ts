/**
 * types/team.ts — the CLI-client / LLM-provider catalogs the member
 * editor picks from, plus the live team routes that remain:
 *
 *   POST /team/draft              → LLM normaliser: free text → draft
 *   POST /team/<id>/token/rotate  → {token} — new value, old one dead
 *
 * External callers use the token against POST /team/<id>/ask +
 * GET /team/requests/<rid>; WS events team.request.created | done |
 * error { member, request_id, ts }. Member records themselves are
 * project data (`members` table).
 */

/** DM-CLI-06 (multi-cli-clients) — one entry from GET /clients. Model/
 *  effort ids are driver-owned (daemon source, see clidrivers/*.py) —
 *  the frontend never hardcodes a non-claude-code catalog. */
export interface ClientInfo {
  id: string;
  label: string;
  /** Whether the CLI binary was found on the DAEMON's machine (not this
   *  browser's) — probed fresh on every request, never cached. */
  installed: boolean;
  /** null = "can't tell" (e.g. claude-code's own login state isn't a
   *  single checkable env var) — never a false positive/negative. */
  authConfigured: boolean | null;
  models: { id: string; label: string }[];
  efforts: { id: string; label: string }[];
  /** MPV1 (multi-provider-agents) — present only on the `claude-code`
   *  entry: which LLM providers this client can run against and whether
   *  each is usable right now (key present + enabled). Absent on a daemon
   *  older than MPV1 → the member UI falls back to Anthropic-only. Carries
   *  NO key material. */
  providers?: ProviderInfo[];
  /** Follow-up (same initiative) — present only on Codex/Gemini: whether a
   *  daemon-managed API key is stored for this client (Config → General
   *  settings). Absent for claude-code (its providers carry their own). */
  keyPresent?: boolean;
}

/** MPV1 — one provider's availability for the member-editor dropdown.
 *  `available` = enabled AND (no key required OR a key is set). */
export interface ProviderInfo {
  id: string;
  label: string;
  requiresKey: boolean;
  available: boolean;
  defaultModel?: string | null;
  models?: { id: string; label: string }[];
}

/** POST /team/draft — LLM normaliser input + output. */
export interface TeamDraftBody {
  name: string;
  /** @deprecated GA-1 — the daemon derives the glyph; still accepted. */
  emoji?: string;
  raw_text: string;
}
export interface TeamDraftResponse {
  id?: string;
  name: string;
  emoji: string;
  model: string;
  effort: string;
  kind?: string;
  /** GA-4 — branches the normaliser suggests for this member. */
  context?: string[];
  /** @deprecated GA-1 — replaced by `context`. */
  refs?: string[];
  prompt: string;
}
