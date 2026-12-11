import type { State, TicketView } from './types';
import { DAY_MS } from './util';

/** Reconcile re-reads agent tickets closed in the last 35 days (spec 5.9). */
export const RECONCILE_LOOKBACK_DAYS = 35;

/**
 * The issue keys the reconcile job must re-read: agent tickets with a close recorded in the
 * lookback window. The targets come from close evidence, not from each ticket's current state,
 * so a ticket that is open again now (its close cleared by a later reopen) is still re-read:
 * the requester's own reopen may be the one that was never delivered.
 */
export function reconcileTargets(state: State, now: number): string[] {
  const since = now - RECONCILE_LOOKBACK_DAYS * DAY_MS;
  const keys = new Set<string>();
  for (const r of state.evidence) {
    if (r.worker !== null && r.at >= since && r.at <= now) keys.add(r.issue);
  }
  for (const b of Object.values(state.bindings)) {
    const c = b.lastClose;
    if (c && c.at >= since && c.at <= now) keys.add(b.issue);
    else if (b.closedAt !== null && b.closedAt >= since && b.closedAt <= now) keys.add(b.issue);
  }
  return [...keys].sort();
}

/**
 * Accounts that closed a ticket on a failed user lookup (`LOOKUP_FAILED_PASSED`) in the lookback
 * window and are not on the roster: reconcile looks each one up again. A person ages out of the
 * window; an `app` is delivered as a verified ROSTER_ADD (by the system, `discovered.accountType`
 * app), which puts it on the roster at Needs review and flags the close (`CLOSER_IS_AGENT`).
 */
export function unverifiedClosers(state: State, now: number): string[] {
  const since = now - RECONCILE_LOOKBACK_DAYS * DAY_MS;
  const onRoster = new Set(state.roster.map((a) => a.id));
  const ids = new Set<string>();
  for (const r of state.evidence) {
    if (r.reason === 'LOOKUP_FAILED_PASSED' && r.closer !== null && !onRoster.has(r.closer) && r.at >= since && r.at <= now) ids.add(r.closer);
  }
  return [...ids].sort();
}

export interface QueueRow {
  issue: string;
  ticketTypeId: string;
  worker: string;
  label: TicketView['label'];
  spotCheck: boolean;
  spotCheckLabel: string | null;
  waitingSince: number;
  waitMs: number;
}

/** The "Needs you" queue, oldest first, with wait times (journey J3). Ties are ordered by issue key. */
export function needsYouQueue(state: State, now: number): QueueRow[] {
  const rows: QueueRow[] = [];
  for (const t of Object.values(state.tickets)) {
    if ((t.stage !== 'READY_FOR_REVIEW' && t.stage !== 'REOPENED') || t.waitingSince === null) continue;
    rows.push({
      issue: t.issue,
      ticketTypeId: t.ticketTypeId,
      worker: t.worker,
      label: t.label,
      spotCheck: t.spotCheck,
      spotCheckLabel: t.spotCheckLabel,
      waitingSince: t.waitingSince,
      waitMs: Math.max(0, now - t.waitingSince),
    });
  }
  return rows.sort((a, b) => a.waitingSince - b.waitingSince || (a.issue < b.issue ? -1 : a.issue > b.issue ? 1 : 0));
}
