import type { Approval, Binding, CloseRecord, Grant, PauseLog, Preset, Signal, State } from './types';
import { DAY_MS } from './util';
import { creditedIssues, liveGrantAt } from './cellState';
import { cellKey } from './util';

/**
 * True when the binding's current closure cycle began with a reopen that counted against the agent (the requester's, or a
 * staff reviewer's while the config says a staff reopen counts) of a close the agent made on its own authority (row 5): the
 * agent's fix failed, so a person's close in this cycle repairs it. That close is not an approval of the agent's work, whoever
 * offers it, by whatever path, and in every stage of the cycle (including after the agent resubmits). A reopen by an agent or
 * an unrelated person, a later reopen of a person-closed ticket, and a ticket never reopened are not repair cycles. The
 * config is read once, at the fold (`ReopenRecord.failure`); the panel, the resolver and the credit fold all ask this.
 */
export function isRepairCycle(b: Pick<Binding, 'reopen'> | null | undefined): boolean {
  const r = b?.reopen ?? null;
  return r !== null && r.failure && r.afterAgentClose;
}

export interface CloseFact {
  issue: string;
  closer: string | null;
  at: number;
  cycle: number;
  worker: string | null;
  deploymentId: string | null;
  ticketTypeId: string | null;
}

export interface CreditContext {
  /** Listed reviewers for the ticket type. */
  reviewers: readonly string[];
  roster: readonly string[];
  /** Grants so far (for condition 5 and the second-reviewer rule). */
  grants: readonly Grant[];
  /** Pause and Resume entries so far (a failure while Paused resets the streak). */
  pauseLog?: PauseLog;
}

export interface CreditVerdict {
  credited: boolean;
  /** 0 when credited, else the first failing condition of spec 5.4 (1 to 5). */
  failed: 0 | 1 | 2 | 3 | 4 | 5;
  reason: string;
  /** The credit counts once this time has passed with no counted reopen. */
  finalAt: number;
  /** True while `asOf` is still inside the W-day window. */
  pending: boolean;
}

/**
 * credit (spec 5.4). A ticket adds one credit to its cell only when:
 * 1. the bound worker worked it from binding to close, with no handoff or type change;
 * 2. a listed reviewer's panel Approve matches the close that followed in the same cycle;
 * 3. the reviewer is not the captured requester;
 * 4. no counted reopen or resolution change by a person within W elapsed days;
 * 5. the ticket has not already given credit in this review period.
 * Everything an agent wrote is ignored (an agent closer or reviewer never earns credit).
 */
export function credit(
  binding: Binding | null,
  approval: Approval | null,
  close: CloseFact,
  signals: readonly Signal[],
  preset: Preset,
  asOf: number,
  ctx: CreditContext,
): CreditVerdict {
  const finalAt = close.at + preset.wDays * DAY_MS;
  const pauses = ctx.pauseLog ?? [];
  const fail = (failed: 1 | 2 | 3 | 4 | 5, reason: string): CreditVerdict => ({
    credited: false,
    failed,
    reason,
    finalAt,
    pending: asOf < finalAt,
  });

  // Condition 1
  if (!binding) return fail(1, 'The ticket has no binding.');
  if (binding.voided) return fail(1, 'The ticket changed hands or type after binding.');
  if (
    close.worker !== binding.worker ||
    close.deploymentId !== binding.deploymentId ||
    close.ticketTypeId !== binding.ticketTypeId ||
    !ctx.roster.includes(binding.worker)
  ) {
    return fail(1, 'The close does not belong to the bound worker, deployment and type.');
  }

  // Condition 2
  if (close.closer === null) return fail(2, 'The closer is unknown.');
  if (ctx.roster.includes(close.closer)) return fail(2, 'An agent wrote this close; agents never earn credit.');
  if (!approval) return fail(2, 'No panel Approve matches this close.');
  if (ctx.roster.includes(approval.reviewer)) return fail(2, 'An agent wrote this approval.');
  if (!ctx.reviewers.includes(approval.reviewer)) return fail(2, 'The approver is not a listed reviewer.');
  if (approval.reviewer !== close.closer) return fail(2, 'The Approve was not made by the person who closed it.');
  if (approval.cycle !== close.cycle) return fail(2, 'The Approve belongs to another closure cycle.');
  // A confirmation ("Count this as an approval?") comes after the close it names by ID; any other Approve must not.
  if (approval.at > close.at && !approval.afterTheFact) return fail(2, 'The Approve came after the close.');

  // Second reviewer on a spot check: the person who granted does not also check, where another exists.
  if (binding.spotCheck) {
    const key = cellKey(binding.worker, binding.deploymentId, binding.ticketTypeId);
    // The grant as it stood when the close and the Approve were written: a grant that a loss or expiry had already
    // revoked is not live (the same fold under every rule). Either moment counts, so no moment gives more authority.
    const live =
      liveGrantAt(signals, ctx.grants, key, Math.min(asOf, close.at), pauses) ?? liveGrantAt(signals, ctx.grants, key, Math.min(asOf, approval.at), pauses);
    if (live && live.grantedBy === approval.reviewer && ctx.reviewers.some((r) => r !== approval.reviewer && r !== binding.requesterId)) {
      return fail(2, 'A spot check needs a second reviewer, not the person who granted.');
    }
  }

  // Condition 3
  if (approval.reviewer === binding.requesterId) return fail(3, 'The reviewer is the ticket requester.');

  // Condition 4: counted reopen or resolution change (or a void) inside the W-day window.
  const key = cellKey(binding.worker, binding.deploymentId, binding.ticketTypeId);
  for (const s of signals) {
    if (s.cellKey !== key || s.at <= close.at || s.at > Math.min(asOf, finalAt)) continue;
    if ((s.kind === 'LOSS' || s.kind === 'VOID_CREDIT') && s.issue === close.issue) {
      return fail(4, 'A reopen or resolution change landed inside the window.');
    }
  }

  // Condition 5
  if (creditedIssues(signals, ctx.grants, key, asOf, pauses).has(close.issue)) {
    return fail(5, 'This ticket already gave credit in this review period.');
  }

  return { credited: true, failed: 0, reason: 'Held up: approved by a person, not reopened.', finalAt, pending: asOf < finalAt };
}

/**
 * True when a listed reviewer's Send back or Approve with changes (or the failed spot check it caused) is on record
 * for the ticket. Such a ticket never earns credit through "Count this as an approval?" (amendment, R2 #2).
 */
export function carriesFailure(signals: readonly Signal[], issue: string): boolean {
  return signals.some((s) => s.issue === issue && (s.kind === 'RESET' || (s.kind === 'LOSS' && s.cause === 'SPOT_CHECK_FAILED')));
}

/**
 * The close the panel may offer "Count this as an approval?" for (spec 5.4): the latest close of
 * the ticket in its current cycle, made by `who`, a person on a verified row-3 close, not yet
 * credited, and not a close that passed on a failed lookup. A native close earns no credit by
 * itself; the one-click confirmation (an APPROVE event carrying `closeId`) creates the link.
 * `reviewers` is the listed reviewers of the ticket type, when the host has them. Returns null
 * when there is nothing to confirm; the fold re-checks every condition when the confirmation lands.
 */
export function countableClose(state: State, issue: string, who: string, reviewers?: readonly string[]): CloseRecord | null {
  const b = state.bindings[issue];
  const c = b?.lastClose ?? null;
  if (!b || !c || b.closedAt === null) return null;
  if (isRepairCycle(b)) return null;
  if (c.closer !== who || c.decisionRow !== 3 || c.reason !== undefined) return null;
  if (state.roster.some((a) => a.id === who)) return null;
  if (reviewers !== undefined && !reviewers.includes(who)) return null;
  if (state.preset.sendBackResets !== false && carriesFailure(state.signals, issue)) return null;
  if (state.signals.some((s) => s.kind === 'CREDIT' && s.issue === issue && s.cycle === c.cycle)) return null;
  return c;
}
