import type { Agent } from './types';

/** The roster always wins: a roster ID is never honoured on the automation allowlist (A12b). */
export function effectiveAllowlist(allowlist: readonly string[], roster: readonly Agent[]): string[] {
  const ids = new Set(roster.map((a) => a.id));
  return allowlist.filter((id) => !ids.has(id));
}

export type AllowlistResult =
  | { ok: true; allowlist: string[] }
  | { ok: false; allowlist: string[]; message: string };

/** The admin page refuses to add a roster ID to the automation allowlist. */
export function addToAllowlist(
  allowlist: readonly string[],
  roster: readonly Agent[],
  accountId: string,
): AllowlistResult {
  if (roster.some((a) => a.id === accountId)) {
    return {
      ok: false,
      allowlist: [...allowlist],
      message: 'This account is on the agent roster. Agents are never exempt, so it cannot go on the automation allowlist.',
    };
  }
  if (allowlist.includes(accountId)) return { ok: true, allowlist: [...allowlist] };
  return { ok: true, allowlist: [...allowlist, accountId] };
}

/** Adding an agent to the roster removes it from the allowlist. */
export function addToRoster(
  roster: readonly Agent[],
  allowlist: readonly string[],
  agent: Agent,
): { roster: Agent[]; allowlist: string[] } {
  const nextRoster = roster.some((a) => a.id === agent.id) ? [...roster] : [...roster, agent];
  return { roster: nextRoster, allowlist: allowlist.filter((id) => id !== agent.id) };
}
