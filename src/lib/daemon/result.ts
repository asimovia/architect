/**
 * result.ts — the daemon client's return contract.
 *
 * Every JSON method returns `Result<T>` (project-store methods wrap it
 * as `ProjectResult<T>`). Neither throws for ordinary HTTP errors —
 * callers branch on `.ok`. Exceptions only escape for programmer errors (malformed URL).
 */

export type Result<T> =
  | { ok: true; data: T; status: number; daemonVersion?: string }
  | { ok: false; status: number; body: string; error?: string };

export class DaemonError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'DaemonError';
  }
}
