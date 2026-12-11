import type { AccountType, CloseReason, EngineEvent, RejectedItem, RosterAddEvent, Source } from './types';
import { canonical, cmp, isRecord } from './util';

const ISSUE_TYPES = new Set([
  'AGENT_ACTION',
  'READY_FOR_REVIEW',
  'APPROVE',
  'SEND_BACK',
  'CLOSE',
  'REOPEN',
  'RESOLUTION_CHANGE',
  'HANDOFF',
  'TYPE_CHANGE',
  'COMMENT',
  'FIELD_CHANGE',
  'APPROVE_WITH_CHANGES',
]);
const OTHER_TYPES = new Set([
  'ROSTER_ADD',
  'VERSION_DECLARED',
  'GRANT',
  'PAUSE',
  'RESUME',
  'RECONCILE',
]);

/** Event types that can only lower trust (or end a streak). They bump the ledger version. */
export const TRUST_AFFECTING = new Set<string>([
  'REOPEN',
  'RESOLUTION_CHANGE',
  'SEND_BACK',
  'APPROVE_WITH_CHANGES',
  'HANDOFF',
  'TYPE_CHANGE',
  'VERSION_DECLARED',
  'PAUSE',
  'RESUME',
  'GRANT',
]);

/**
 * Whether an event bumps the ledger version. Approve with changes counts only under the amended rule
 * (`sendBackResets` not false), so the original rule's grant API is exactly as it was.
 */
export function bumpsVersion(type: string, sendBackResets = true): boolean {
  if (type === 'APPROVE_WITH_CHANGES') return sendBackResets;
  return TRUST_AFFECTING.has(type);
}

/** The account that wrote the event, or null if it could not be resolved. */
export function authorOf(e: EngineEvent): string | null {
  switch (e.type) {
    case 'AGENT_ACTION':
    case 'READY_FOR_REVIEW':
      return e.actor;
    case 'APPROVE':
    case 'SEND_BACK':
      return e.reviewer;
    case 'CLOSE':
      return e.closer;
    case 'REOPEN':
    case 'RESOLUTION_CHANGE':
    case 'HANDOFF':
    case 'TYPE_CHANGE':
    case 'COMMENT':
    case 'FIELD_CHANGE':
    case 'APPROVE_WITH_CHANGES':
      return e.author;
    case 'VERSION_DECLARED':
    case 'GRANT':
    case 'PAUSE':
    case 'RESUME':
    case 'ROSTER_ADD':
      return e.by;
    case 'RECONCILE':
      return 'system';
  }
}

/**
 * Dedup key (spec 5.9): (provenance, issue, changelogId, signalType) for Jira-sourced signals.
 * Events without a changelog ID (declarations, grants, pauses) use their own stable ID.
 * Provenance (LIVE, SEED, DEMO) is part of an event's identity, so a Demo or seed twin of a
 * live event is a different event and can never displace it (spec 5.11).
 */
export function dedupKey(e: EngineEvent): string {
  const src = e.source ?? 'LIVE';
  if ('issue' in e && 'changelogId' in e) return `${src}|${e.issue}|${e.changelogId}|${e.type}`;
  return `${src}|${e.type}|${e.id}`;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}
function actor(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}
function source(v: unknown): Source {
  return v === 'SEED' || v === 'DEMO' ? v : 'LIVE';
}

/** Validate one raw event. Returns a clean copy, or a rejection reason. Never throws. */
function clean(raw: unknown): { ok: true; e: EngineEvent } | { ok: false; id: string; type: string; reason: string } {
  if (!isRecord(raw)) return { ok: false, id: '', type: '', reason: 'MALFORMED' };
  const id = str(raw.id);
  const type = str(raw.type);
  if (id === null || type === null) return { ok: false, id: id ?? '', type: type ?? '', reason: 'MALFORMED' };
  if (!ISSUE_TYPES.has(type) && !OTHER_TYPES.has(type)) return { ok: false, id, type, reason: 'UNKNOWN_TYPE' };
  const at = raw.at;
  if (typeof at !== 'number' || !Number.isFinite(at)) return { ok: false, id, type, reason: 'MALFORMED' };
  const base = { id, at, source: source(raw.source) };
  const bad = (reason = 'MALFORMED') => ({ ok: false as const, id, type, reason });

  if (ISSUE_TYPES.has(type)) {
    const issue = str(raw.issue);
    if (issue === null) return bad();
    const changelogId = str(raw.changelogId) ?? id;
    const common = { ...base, issue, changelogId };
    switch (type) {
      case 'AGENT_ACTION': {
        const ticketTypeId = str(raw.ticketTypeId);
        const requesterId = str(raw.requesterId);
        if (ticketTypeId === null || requesterId === null) return bad();
        return {
          ok: true,
          e: { ...common, type, issueId: str(raw.issueId) ?? '', actor: actor(raw.actor), ticketTypeId, requesterId },
        };
      }
      case 'READY_FOR_REVIEW':
        return { ok: true, e: { ...common, type, actor: actor(raw.actor) } };
      case 'APPROVE': {
        const cycle = typeof raw.cycle === 'number' && Number.isInteger(raw.cycle) ? raw.cycle : undefined;
        const e = { ...common, type, reviewer: actor(raw.reviewer) } as EngineEvent;
        if (cycle !== undefined) (e as { cycle?: number }).cycle = cycle;
        const closeId = str(raw.closeId);
        if (closeId !== null) (e as { closeId?: string }).closeId = closeId;
        return { ok: true, e };
      }
      case 'SEND_BACK':
        return { ok: true, e: { ...common, type, reviewer: actor(raw.reviewer) } };
      case 'CLOSE': {
        const row = raw.decisionRow;
        if (typeof row !== 'number' || !Number.isInteger(row) || row < 1 || row > 9) return bad();
        const e = { ...common, type, closer: actor(raw.closer), decisionRow: row } as EngineEvent;
        const approvalId = str(raw.approvalId);
        if (approvalId !== null) (e as { approvalId?: string }).approvalId = approvalId;
        if (raw.reason === 'LOOKUP_FAILED_PASSED') (e as { reason?: CloseReason }).reason = 'LOOKUP_FAILED_PASSED';
        return { ok: true, e };
      }
      case 'REOPEN':
      case 'RESOLUTION_CHANGE':
        return { ok: true, e: { ...common, type, author: actor(raw.author) } };
      case 'HANDOFF':
        return { ok: true, e: { ...common, type, author: actor(raw.author), to: actor(raw.to) } };
      case 'TYPE_CHANGE': {
        const newTicketTypeId = str(raw.newTicketTypeId);
        if (newTicketTypeId === null) return bad();
        return { ok: true, e: { ...common, type, author: actor(raw.author), newTicketTypeId } };
      }
      default:
        return { ok: true, e: { ...common, type: type as 'COMMENT' | 'FIELD_CHANGE' | 'APPROVE_WITH_CHANGES', author: actor(raw.author) } };
    }
  }

  switch (type) {
    case 'ROSTER_ADD': {
      const accountId = str(raw.accountId);
      if (accountId === null) return bad();
      const e: RosterAddEvent = {
        ...base,
        type,
        accountId,
        displayName: str(raw.displayName) ?? accountId,
        version: str(raw.version) ?? 'unknown',
        by: actor(raw.by),
      };
      const d = raw.discovered;
      if (isRecord(d) && (d.accountType === 'app' || d.accountType === 'atlassian' || d.accountType === 'customer')) {
        e.discovered = { accountType: d.accountType as AccountType };
      }
      return { ok: true, e };
    }
    case 'VERSION_DECLARED': {
      const agentId = str(raw.agentId);
      const version = str(raw.version);
      if (agentId === null || version === null) return bad();
      return { ok: true, e: { ...base, type, agentId, version, by: actor(raw.by) } };
    }
    case 'GRANT': {
      const agentId = str(raw.agentId);
      const deploymentId = str(raw.deploymentId);
      const ticketTypeId = str(raw.ticketTypeId);
      if (agentId === null || deploymentId === null || ticketTypeId === null) return bad();
      return { ok: true, e: { ...base, type, agentId, deploymentId, ticketTypeId, by: actor(raw.by) } };
    }
    case 'PAUSE':
    case 'RESUME':
      return { ok: true, e: { ...base, type, by: actor(raw.by) } };
    default:
      return { ok: true, e: { ...base, type: 'RECONCILE' } };
  }
}

function betterDuplicate(a: EngineEvent, b: EngineEvent): EngineEvent {
  const ra = authorOf(a) !== null;
  const rb = authorOf(b) !== null;
  if (ra !== rb) return ra ? a : b; // a resolved author beats an unresolved one
  return cmp(canonical(a), canonical(b)) <= 0 ? a : b; // otherwise a fixed, order-free pick
}

/**
 * Where an event of this type falls among events with the same timestamp. A timestamp never
 * establishes causality, so a tie always resolves to the CONSERVATIVE outcome: whatever can only
 * lower trust or end an Approve folds before whatever could raise it.
 *
 *   - an Approve folds first, so a later write by the agent, an Approve with changes, a Send back,
 *     a handoff, a type change or a reopen in the same millisecond cancels it;
 *   - a bind folds before a rollout: work bound in the rollout's millisecond belongs to the OLD
 *     deployment (it goes to review), never to the new one;
 *   - a type change or handoff folds before the close; a reopen and a resolution change too;
 *   - a Resume folds before a Pause, so Pause wins;
 *   - a Grant folds after everything that could remove its proposal, and before the close whose
 *     credit could feed it (a close in the grant's millisecond does not count toward it).
 *
 * The rank belongs to the event type, never to the envelope ID, and credit never depends on it:
 * a close earns credit only through the explicit Approve link (spec 5.4).
 */
const TIE_RANK: Record<string, number> = {
  ROSTER_ADD: 0,
  APPROVE: 1,
  AGENT_ACTION: 2,
  READY_FOR_REVIEW: 3,
  COMMENT: 4,
  FIELD_CHANGE: 4,
  APPROVE_WITH_CHANGES: 5,
  SEND_BACK: 6,
  HANDOFF: 7,
  TYPE_CHANGE: 7,
  RESOLUTION_CHANGE: 8,
  REOPEN: 9,
  VERSION_DECLARED: 10,
  RESUME: 11,
  PAUSE: 12,
  RECONCILE: 13,
  GRANT: 14,
  CLOSE: 15,
};

/**
 * A "Count this as an approval?" confirmation (an Approve that names a close by ID) raises credit
 * after the fact, so it folds after the close it names and after a Grant in the same millisecond:
 * it can never feed that Grant's proposal.
 */
const CONFIRM_RANK = 16;
function tieRank(e: EngineEvent): number {
  if (e.type === 'APPROVE' && e.closeId !== undefined) return CONFIRM_RANK;
  return TIE_RANK[e.type] ?? 99;
}

/**
 * Validate, deduplicate and sort. Delivery order and duplicates cannot change the result:
 * the survivor of a duplicate group does not depend on arrival order, and the sort key is
 * (timestamp, conservative type rank, logical event identity). The logical identity is the dedup
 * key (provenance, issue, changelog ID, type), never the envelope ID, so a redelivered duplicate with a
 * smaller or larger envelope ID sorts exactly where the original did.
 */
export function normalizeEvents(raw: readonly unknown[]): { events: EngineEvent[]; rejected: RejectedItem[] } {
  const rejected: RejectedItem[] = [];
  const groups = new Map<string, EngineEvent>();
  for (const r of raw) {
    const c = clean(r);
    if (!c.ok) {
      rejected.push({ id: c.id, type: c.type, reason: c.reason });
      continue;
    }
    const k = dedupKey(c.e);
    const prev = groups.get(k);
    groups.set(k, prev ? betterDuplicate(prev, c.e) : c.e);
  }
  const events = [...groups.values()].sort(
    (a, b) =>
      a.at - b.at ||
      tieRank(a) - tieRank(b) ||
      cmp(dedupKey(a), dedupKey(b)) ||
      cmp(canonical(a), canonical(b)),
  );
  return { events, rejected };
}

export function uniqueSortedRejected(items: readonly RejectedItem[]): RejectedItem[] {
  const m = new Map<string, RejectedItem>();
  for (const it of items) m.set(`${it.id}|${it.type}|${it.reason}`, it);
  return [...m.values()].sort((a, b) => cmp(a.id, b.id) || cmp(a.type, b.type) || cmp(a.reason, b.reason));
}
