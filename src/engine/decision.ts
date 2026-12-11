import type {
  AccountLookup,
  Binding,
  CellState,
  Closer,
  Decision,
  DecisionCode,
  DecisionFlags,
  EvidenceRow,
  Grant,
  TicketCtx,
} from './types';
import { HOUR_MS, cellKey, inScope } from './util';
import * as T from './text';

/**
 * closeDecision (spec 5.3): the release gate, rows 0 to 9 in order. Deterministic and pure.
 *
 * `cells` and `grants` come from deriveState; `binding` is the ticket's record (null when
 * the record is absent). `now` is epoch ms UTC.
 */
export function closeDecision(
  ticket: TicketCtx,
  suppliedBinding: Binding | null,
  closer: Closer,
  cells: Readonly<Record<string, CellState>>,
  grants: readonly Grant[],
  flags: DecisionFlags,
  now: number,
): Decision {
  const acct = closer.accountId;
  // A binding belongs to one ticket. Another ticket's record is no record for this one (row 4).
  const binding = suppliedBinding !== null && suppliedBinding.issue === ticket.issue ? suppliedBinding : null;
  const name = closer.displayName ?? acct ?? 'This account';
  const evidence = (decisionRow: number): EvidenceRow => ({
    issue: ticket.issue,
    worker: binding ? binding.worker : null,
    deploymentId: binding ? binding.deploymentId : null,
    ticketTypeId: binding ? binding.ticketTypeId : null,
    requesterId: binding ? binding.requesterId : null,
    cycle: binding ? binding.cycle : 0,
    closer: acct,
    decisionRow,
    at: now,
    source: 'LIVE',
  });
  const out = (
    pass: boolean,
    code: DecisionCode,
    text: string,
    decisionRow: number,
    rosterAdd?: string,
    needsLookup?: true,
    lookupFailedPassed?: true,
  ): Decision => {
    const d: Decision = { pass, code, text, decisionRow, row: evidence(decisionRow) };
    if (rosterAdd !== undefined) d.rosterAdd = rosterAdd;
    if (needsLookup) d.needsLookup = true;
    if (lookupFailedPassed && acct !== null) {
      // Logged with the reason, earns no credit, and the account is queued for verification at reconcile.
      d.row.reason = 'LOOKUP_FAILED_PASSED';
      d.verify = acct;
    }
    return d;
  };

  // A close with no known closer cannot be classified. Refuse; nothing is granted on missing data.
  if (acct === null) return out(false, 'UNKNOWN_CLOSER', T.UNKNOWN_CLOSER_TEXT, 8);

  const row8 = !flags.storageReadable || flags.recordMissing === true;
  // Row 8 (storage unreadable or the ticket's record missing) also honours the cached roster:
  // a cached agent is never let through because a lookup says it looks like a person.
  const rosterSet = new Set<string>(flags.storageReadable ? flags.roster : flags.cachedRoster);
  if (row8) for (const id of flags.cachedRoster) rosterSet.add(id);
  const onRoster = rosterSet.has(acct);
  let discoveredApp = false;

  if (!onRoster) {
    // Row 1: Done to Done (payload only, so it works even when storage is down).
    if (ticket.doneToDone) return out(true, 'DONE_TO_DONE', T.PASS_DONE_TO_DONE, 1);
    if (row8) {
      // Row 8: one user lookup. app refused; a person passes; a failed lookup is refused with the reason.
      if (closer.accountType === 'app') return out(false, 'STORAGE_UNREADABLE', T.STORAGE_APP_TEXT, 8);
      if (closer.accountType === 'atlassian' || closer.accountType === 'customer') {
        return out(true, 'PERSON', T.PASS_PERSON_STORAGE, 8);
      }
      // No type: a failed lookup is the one case that refuses a person (with the reason). A cache
      // miss that was never looked up is flagged so the caller resolves it and decides again.
      return out(false, 'STORAGE_UNREADABLE', T.STORAGE_LOOKUP_TEXT, 8, undefined, closer.lookupFailed ? undefined : true);
    }
    // Row 2: named automation accounts (the allowlist never contains roster IDs).
    if (flags.allowlist.includes(acct)) return out(true, 'AUTOMATION', T.PASS_AUTOMATION, 2);
    // Row 3: a person.
    if (closer.accountType === 'atlassian' || closer.accountType === 'customer') {
      return out(true, 'PERSON', T.PASS_PERSON, 3);
    }
    // An unknown app account is an agent: refused below and added to the roster at Needs review.
    if (closer.accountType === 'app') discoveredApp = true;
    // A cache miss that was never looked up: resolve it first (closeDecisionResolved), then decide again.
    else if (!closer.lookupFailed) return out(false, 'UNKNOWN_CLOSER', T.UNKNOWN_CLOSER_TEXT, 8, undefined, true);
    // The lookup itself failed while storage is healthy (spec 5.3 row 8, EA-03): a person is never blocked
    // for that. The close passes with a log row, earns no credit, and reconcile verifies the account; if it
    // turns out to be an app it joins the roster at Needs review and the close is flagged.
    else return out(true, 'LOOKUP_FAILED_PASSED', T.PASS_LOOKUP_FAILED, 3, undefined, undefined, true);
  } else if (row8) {
    // Row 8, closer on the (cached) roster: refused.
    return out(false, 'STORAGE_UNREADABLE', T.storageAgentText(name), 8);
  }

  // ---- rows 4 to 7 and 9: an agent. Row 0: never an exemption.
  const rosterAdd = discoveredApp ? acct : undefined;
  if (!binding || binding.worker !== acct) {
    return out(false, 'NOT_WORKER', T.notWorkerText(name), 4, rosterAdd);
  }

  const typeName = ticket.ticketTypeName;
  const refuse = (code: DecisionCode, text: string): Decision => out(false, code, text, 7);

  if (!inScope(binding.issue, { preset: flags.preset, sampleProjectKey: flags.sampleProjectKey ?? '' })) {
    return refuse('NEEDS_REVIEW', T.DEMO_SCOPE_TEXT);
  }
  if (binding.voided || ticket.ticketTypeId !== binding.ticketTypeId) {
    return refuse('NEEDS_REVIEW', T.changedHandsText(binding.issue, name));
  }
  const key = cellKey(binding.worker, binding.deploymentId, binding.ticketTypeId);
  const cell = cells[key];
  const current = flags.currentDeployments[acct];
  // The binding's deployment must be explicitly the current one. A missing entry refuses; it never passes.
  if (current === undefined) return refuse('NEEDS_REVIEW', T.notTrustedText(name, typeName));
  if (binding.toReview === 'NEW_VERSION' || current !== binding.deploymentId || cell?.superseded) {
    return refuse('NEW_VERSION', T.newVersionText(name, cell?.lastLoss?.version));
  }
  if (!cell) return refuse('NEEDS_REVIEW', T.notTrustedText(name, typeName));

  // A live grant for this deployment and type, checked against `now`, not only against the derived cell.
  const live = grants.find(
    (g) => g.cellKey === key && g.revokedAt === null && (g.expiresAt === null || now < g.expiresAt),
  );
  if (cell.status === 'NEEDS_REVIEW' || !live) {
    const r = T.cellRefusalText(cell.grant === null ? cell : { ...cell, grant: null }, name, typeName, flags.timeZone);
    return refuse(r.code as DecisionCode, r.text);
  }
  if (flags.paused || cell.status === 'PAUSED') return refuse('PAUSED', T.PAUSED_TEXT);
  if (cell.status === 'HOLD') {
    const stale = cell.reasons.some((r) => r.code === 'HOLD_STALE');
    return refuse('HOLD', stale ? T.holdStaleText(flags.preset.reconcileStaleHours ?? 0) : T.holdAuthorText());
  }
  // Row 9: reconcile older than the preset's window (Standard 26 h): Trusted cells act as Needs review.
  const hours = flags.preset.reconcileStaleHours;
  if (hours !== null && (flags.lastReconcileAt === null || now - flags.lastReconcileAt > hours * HOUR_MS)) {
    return refuse('HOLD', T.holdStaleText(hours));
  }

  // Row 6 then row 5.
  if (binding.spotCheck) return out(false, 'SPOT_CHECK', T.SPOT_CHECK_TEXT, 6);
  return out(true, 'TRUSTED_CLOSE', T.PASS_TRUSTED, 5);
}

/**
 * closeDecision with the cache miss resolved first (spec 5.3 rows 3 and 8). A closer who is
 * not on a roster and has no account type is looked up once; a roster account is never looked
 * up. A failed lookup is recorded on the closer: with healthy storage the close passes, logged
 * as `LOOKUP_FAILED_PASSED`; only a failed lookup during a storage outage refuses a person
 * (row 8, with the reason shown).
 */
export async function closeDecisionResolved(
  ticket: TicketCtx,
  binding: Binding | null,
  closer: Closer,
  cells: Readonly<Record<string, CellState>>,
  grants: readonly Grant[],
  flags: DecisionFlags,
  now: number,
  lookup: AccountLookup,
): Promise<Decision> {
  const id = closer.accountId;
  const onRoster = id !== null && (flags.roster.includes(id) || flags.cachedRoster.includes(id));
  let resolved = closer;
  if (id !== null && !onRoster && !ticket.doneToDone && closer.accountType === undefined) {
    try {
      const type = await lookup(id);
      resolved = type === undefined ? { ...closer, lookupFailed: true } : { ...closer, accountType: type };
    } catch {
      resolved = { ...closer, lookupFailed: true };
    }
  }
  return closeDecision(ticket, binding, resolved, cells, grants, flags, now);
}
