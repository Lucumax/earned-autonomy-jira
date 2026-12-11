import type { Binding, EngineEvent, Signal } from './types';
import { DAY_MS, cellKey } from './util';
import { dedupKey } from './events';

export interface SignalContext {
  roster: ReadonlySet<string>;
  reviewers: Readonly<Record<string, readonly string[]>>;
  staffReopenCounts: boolean;
  lossWindowDays: number;
  /** Sequence number given to the first signal produced. */
  seq: number;
  /** True when the cell has a live grant at `at` (a failed spot check only matters then). */
  hasLiveGrant: (cellKey: string, at: number) => boolean;
  /**
   * Changelog entries (`closeEntryKey`) that contain a close. A resolution item in the same
   * entry is part of the close itself, wherever the two sort. Optional: the recorded close on
   * the binding covers entries that arrive after it.
   */
  closeEntries?: ReadonlySet<string>;
  /**
   * Amendment Wed Dec 9 2026: Send back and Approve with changes are failures (the streak of a cell
   * that is not Trusted starts again). Absent or true = on; false = the original rule.
   */
  sendBackResets?: boolean;
}

export function closeEntryKey(issue: string, changelogId: string): string {
  return `${issue}|${changelogId}`;
}

/**
 * toSignals (spec section 10): turn one change or panel action into zero or more signals,
 * using the bindings. Only people can lower trust, and only through the rules in 5.6.
 * Anything an agent wrote cannot raise trust and never produces a loss.
 *
 * A reopen or resolution change is judged against the recorded close (`binding.lastClose`:
 * worker, deployment, type and captured requester at the time of the close), not against
 * the issue's current fields, and is charged to the deployment that produced the close.
 */
export function toSignals(
  change: EngineEvent,
  bindings: Readonly<Record<string, Binding>>,
  ctx: SignalContext,
): Signal[] {
  if (!('issue' in change)) return [];
  const b = bindings[change.issue];
  if (!b) return [];
  const rec = b.lastClose ?? null;
  // The close as recorded; with no recorded close the binding itself stands in (missing data never grants).
  const target = rec ?? { worker: b.worker, deploymentId: b.deploymentId, ticketTypeId: b.ticketTypeId, requesterId: b.requesterId };
  const key = cellKey(target.worker, target.deploymentId, target.ticketTypeId);
  let seq = ctx.seq;
  const at = change.at;
  const window = ctx.lossWindowDays * DAY_MS;
  const closeAt = rec?.at ?? b.closedAt; // a binding written before the record existed still carries closedAt
  const withinWindow = closeAt === null || at - closeAt <= window;

  const voidSig = (cause: 'AGENT_REOPEN' | 'OTHER_REOPEN' | 'HANDOFF' | 'TYPE_CHANGE'): Signal => ({
    kind: 'VOID_CREDIT',
    seq: seq++,
    at,
    cellKey: key,
    issue: b.issue,
    cause,
  });
  const holdSig = (): Signal => ({ kind: 'HOLD', seq: seq++, at, cellKey: key, issue: b.issue, dedupKey: dedupKey(change) });
  const lossSig = (cause: 'REOPEN' | 'STAFF_REOPEN' | 'RESOLUTION_CHANGE' | 'SPOT_CHECK_FAILED'): Signal => ({
    kind: 'LOSS',
    seq: seq++,
    at,
    cellKey: key,
    issue: b.issue,
    cause,
  });

  const resetSig = (cause: 'SEND_BACK' | 'APPROVE_WITH_CHANGES'): Signal => ({
    kind: 'RESET',
    seq: seq++,
    at,
    cellKey: cellKey(b.worker, b.deploymentId, b.ticketTypeId),
    issue: b.issue,
    cause,
  });
  const resets = ctx.sendBackResets !== false;
  const listedPerson = (who: string | null): boolean =>
    who !== null && !ctx.roster.has(who) && (ctx.reviewers[b.ticketTypeId] ?? []).includes(who);

  switch (change.type) {
    case 'REOPEN': {
      const author = change.author;
      // An unresolved author holds the cell whatever else happened to the ticket (a handoff in the same
      // millisecond must not hide it), until reconcile reads the history.
      if (author === null) return [holdSig()];
      if (b.voided && rec === null) return [];
      if (ctx.roster.has(author)) return [voidSig(author === target.worker ? 'AGENT_REOPEN' : 'OTHER_REOPEN')];
      const isRequester = author === target.requesterId;
      const isStaff =
        !isRequester && ctx.staffReopenCounts && (ctx.reviewers[target.ticketTypeId] ?? []).includes(author);
      // Duplicates of one changelog event are folded before this point (issue, changelog ID, type).
      // One loss per close, until a new grant in the cell resets the flag: a reopen after a new
      // grant, inside the window of the close it reopens, costs that grant.
      if ((isRequester || isStaff) && !b.lossCharged && withinWindow) {
        return [lossSig(isRequester ? 'REOPEN' : 'STAFF_REOPEN')];
      }
      return [voidSig('OTHER_REOPEN')]; // logged; it still voids credit that is pending
    }
    case 'RESOLUTION_CHANGE': {
      const author = change.author;
      if (author === null) return [holdSig()];
      if (b.voided && rec === null) return [];
      if (ctx.roster.has(author)) return []; // an agent changing its own resolution is ignored
      // The resolution item of the close's own changelog entry is part of the close, not a later change.
      if (rec !== null && rec.changelogId === change.changelogId) return [];
      if (ctx.closeEntries?.has(closeEntryKey(change.issue, change.changelogId))) return [];
      if (b.lossCharged) return []; // already charged for this close and no new grant since
      return [lossSig('RESOLUTION_CHANGE')];
    }
    case 'SEND_BACK': {
      const reviewer = change.reviewer;
      if (reviewer === null) return [holdSig()];
      // The original rule ignores a voided ticket. Under the amendment a hand-off or type change must not erase the
      // agent's failure: it still counts against the cell the ticket was bound to (F1).
      if (b.voided && !resets) return [];
      if (ctx.roster.has(reviewer)) return [];
      if (!(ctx.reviewers[b.ticketTypeId] ?? []).includes(reviewer)) return [];
      if (b.spotCheck && ctx.hasLiveGrant(cellKey(b.worker, b.deploymentId, b.ticketTypeId), at)) return [lossSig('SPOT_CHECK_FAILED')];
      return resets ? [resetSig('SEND_BACK')] : [];
    }
    case 'APPROVE_WITH_CHANGES': {
      // Never credit (the fold rejects it as evidence). Under the amendment it is also a failure, like a send back.
      if (!resets) return [];
      // An unresolved author holds the cell, exactly as an unresolved Send back does (spec 5.6).
      if (change.author === null) return [holdSig()];
      if (!listedPerson(change.author)) return [];
      if (b.spotCheck && ctx.hasLiveGrant(cellKey(b.worker, b.deploymentId, b.ticketTypeId), at)) return [lossSig('SPOT_CHECK_FAILED')];
      return [resetSig('APPROVE_WITH_CHANGES')];
    }
    case 'HANDOFF': {
      if (b.voided || change.to === b.worker) return [];
      return [voidSig('HANDOFF')];
    }
    case 'TYPE_CHANGE': {
      if (b.voided || change.newTicketTypeId === b.ticketTypeId) return [];
      return [voidSig('TYPE_CHANGE')];
    }
    default:
      return [];
  }
}
