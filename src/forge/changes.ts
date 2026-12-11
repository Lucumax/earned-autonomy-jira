// Normalising Jira change data. Two inputs give the same NormChange: a Forge event payload
// (avi:jira:updated:issue, avi:jira:assigned:issue) and a REST changelog entry (reconcile).
//
// What the live docs state (read 2026-12-09, events-reference/jira): the updated-issue payload has
// `changelog` (each changed field has raw from/to and, for some fields, fromString/toString),
// `associatedStatuses` (only when the status changed; the order of the two is NOT stated),
// `associatedUsers`, optional `atlassianId`, `selfGenerated`, and `timestamp` (epoch ms). The docs
// do NOT define a changelog ID or an items array (I).
//
// Rules this file keeps (F3):
//  - The author is `atlassianId` and nothing else. A sole associated user may be an assignee, so it is
//    never taken as the author. No author means null, which the engine holds until reconcile reads it.
//  - The direction of a status move is what the item says (from and to). Two statuses with no order
//    (associatedStatuses alone) have NO direction here, and today's status is never used to orient them.
//  - A change is canonical only when its payload changelog ID is the ID of a Jira history entry (R2 #3: exact or nothing).
//    Until then its ID is provisional (`pv:` prefix) and reconcile replaces it with the entry.

import { keyHash } from './kv';

export const PROVISIONAL_PREFIX = 'pv:';
export const isProvisional = (changelogId: string): boolean => changelogId.startsWith(PROVISIONAL_PREFIX);

export interface NormItem {
  field: string;
  from: string | null;
  to: string | null;
  fromString: string | null;
  toString: string | null;
  /** Set when the item was built from associatedStatuses: the two statuses, with NO order. */
  statusCandidates?: Array<{ id: string | null; name: string | null }>;
}

export interface NormChange {
  changelogId: string;
  at: number;
  /** The account that made the change, or null if it is not known. */
  authorId: string | null;
  items: NormItem[];
  /** True when this change is a Jira history entry (its ID and author are exact). */
  canonical: boolean;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const s = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : typeof v === 'number' ? String(v) : null);

/** `atlassianId` when present, else null (Hold). Never inferred from associatedUsers (F3). */
export function authorFromEvent(raw: Record<string, unknown>): string | null {
  return s(raw.atlassianId);
}

function itemsOf(changelog: unknown): { id: string | null; items: NormItem[] } {
  let id: string | null = null;
  let arr: unknown[] = [];
  if (Array.isArray(changelog)) arr = changelog;
  else if (isRec(changelog)) {
    id = s(changelog.id);
    if (Array.isArray(changelog.items)) arr = changelog.items;
    else if (Array.isArray(changelog.changes)) arr = changelog.changes;
  }
  const items: NormItem[] = [];
  for (const x of arr) {
    if (!isRec(x)) continue;
    const field = s(x.field) ?? s(x.fieldId);
    if (!field) continue;
    items.push({ field, from: s(x.from), to: s(x.to), fromString: s(x.fromString), toString: s(x.toString) });
  }
  return { id, items };
}

export interface NormEvent {
  eventType: string;
  issueKey: string;
  issueId: string;
  selfGenerated: boolean;
  change: NormChange;
}

/** Returns null for a payload that carries no issue key. */
export function normalizeForgeEvent(raw: unknown, now: number): NormEvent | null {
  if (!isRec(raw) || !isRec(raw.issue)) return null;
  const issueKey = s(raw.issue.key);
  if (!issueKey) return null;
  const issueId = s(raw.issue.id) ?? issueKey;
  const at = Number(raw.timestamp);
  const ts = Number.isFinite(at) && at > 0 ? at : now;
  const { id, items } = itemsOf(raw.changelog);
  // associatedStatuses is only present when the status changed (V). If the changelog has no status item but
  // this does, keep the two statuses as candidates. They have no stated order (I): the direction stays unknown.
  if (!items.some((i) => i.field.toLowerCase() === 'status') && Array.isArray(raw.associatedStatuses)) {
    const st = raw.associatedStatuses.filter(isRec);
    if (st.length === 2) {
      items.push({
        field: 'status',
        from: null,
        to: null,
        fromString: null,
        toString: null,
        statusCandidates: st.map((x) => ({ id: s(x.id), name: s(x.name) })),
      });
    }
  }
  // The payload's own ID is not trusted to be the REST history ID (I). It is kept inside a provisional ID.
  const sig = keyHash(JSON.stringify(items.map((i) => [i.field, i.from, i.to, i.statusCandidates?.map((c) => c.id).sort()]))).slice(0, 12);
  const changelogId = `${PROVISIONAL_PREFIX}${issueId}:${sig}:${id ?? ts}`;
  return {
    eventType: s(raw.eventType) ?? '',
    issueKey,
    issueId,
    selfGenerated: raw.selfGenerated === true,
    change: { changelogId, at: ts, authorId: authorFromEvent(raw), items, canonical: false },
  };
}

/** The payload's own changelog ID, if it has one: tried first against the history entries. */
export function payloadChangelogId(raw: unknown): string | null {
  return isRec(raw) && isRec(raw.changelog) ? s(raw.changelog.id) : null;
}

export interface HistoryEntryLike {
  id: string;
  created: number;
  authorId: string | null;
  items: Array<{ field: string; fromString: string | null; toString: string | null; from: string | null; to: string | null }>;
}

/**
 * The exact history entry for a payload change: the entry whose ID is the payload's own changelog ID. Nothing else
 * qualifies (R2 #3): no nearest entry, no matching by fields and time, because the nearest entry can be the opposite move.
 * With no payload ID, or an ID the history does not have, the answer is null: the change stays provisional, earns no
 * credit, and reconcile settles it from the history entry itself.
 */
export function matchEntry(_ch: NormChange, history: readonly HistoryEntryLike[], payloadId: string | null): HistoryEntryLike | null {
  if (!payloadId) return null;
  return history.find((e) => e.id === payloadId) ?? null;
}

/** A history entry as a canonical change. */
export function fromHistoryEntry(e: HistoryEntryLike): NormChange {
  return {
    changelogId: e.id,
    at: e.created,
    authorId: e.authorId,
    items: e.items.map((i) => ({ field: i.field, from: i.from, to: i.to, fromString: i.fromString, toString: i.toString })),
    canonical: true,
  };
}
