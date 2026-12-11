// scheduledTrigger (interval: day, V: scheduled-trigger page) and on-demand reconcile (the admin button, and a Grant).
// Re-reads the WHOLE changelog (every page) of every agent ticket closed in the last 35 days and every ticket with a
// signal that is still provisional, unresolved or held (5.9). Each Jira history entry is written under its own ID,
// so nothing is suppressed because another signal was close in time (F5). A provisional event that the history now
// explains is replaced by the entry, one for one, in the same commit.
//
// It fails closed: a history that cannot be read in full (an HTTP error, a missing page) leaves its issue Held and
// the run does NOT write the RECONCILE event, so the 26-hour freshness rule is not refreshed by a partial read.
// Scheduled functions get no user context (V).

import { SYSTEM_ACTOR, authorOf, cellKey, reconcileTargets, unverifiedClosers, type Binding, type EngineEvent } from '../engine';
import { fromHistoryEntry, isProvisional, type NormChange } from './changes';
import { isDoneName } from './config';
import type { GateRecord, Hold } from './gate';
import { eventsFromChange, type TriggerDeps } from './triggers';
import { K, eventId } from './store';

const MATCHED_TYPES = new Set(['CLOSE', 'REOPEN', 'RESOLUTION_CHANGE', 'HANDOFF', 'TYPE_CHANGE']);
const PAIR_WINDOW_MS = 120_000;
const BATCH = 8;
/** How many tickets' histories are read at once. */
const HISTORY_PARALLEL = 6;
const DG_RETENTION_MS = 35 * 86_400_000;

export interface ReconcileResult {
  issuesChecked: number;
  appended: number;
  /** True only when every target's history was read in full. Only then is freshness refreshed. */
  complete: boolean;
  failed: string[];
}

type Matched = Extract<EngineEvent, { issue: string; changelogId: string }>;
const hasIssue = (e: EngineEvent): e is Matched => 'issue' in e && 'changelogId' in e;

/** `only`: read just these tickets' histories (a Grant looking again at the proposal's own tickets). It writes no RECONCILE event. */
export async function runReconcile(deps: TriggerDeps, only?: readonly string[]): Promise<ReconcileResult> {
  const now = deps.now();
  // One read of the settings and the log serves the state and the events (no second listing of the log).
  const first = await deps.store.readState(now);
  const cfg = first.cfg;
  const existing = first.events ?? (await deps.store.loadEvents());
  const holds0 = await deps.store.getHolds();
  const targets = new Set(only ?? reconcileTargets(first.state, now));
  for (const e of only ? [] : existing) {
    if (e.type === 'RECONCILE' || !hasIssue(e)) continue;
    if (authorOf(e) === null || isProvisional(e.changelogId)) targets.add(e.issue);
  }
  for (const h of only ? [] : Object.values(holds0)) targets.add(h.issue);
  // Armed path-probe tickets are visited too (R3 #6): a close the trigger never reported, or reported without an exact entry,
  // is a bypass the setup check must see, bound ticket or not.
  const probeIssues = new Set(Object.values(cfg.pathProbes).map((p) => p.issue));
  if (!only) for (const i of probeIssues) targets.add(i);

  const gate = (await deps.store.kv.get<GateRecord>(K.gate)) ?? null;
  const failed: string[] = [];
  const failedHolds: Record<string, Hold> = {};
  const settled = new Set<string>();
  const batches: Array<{ add: EngineEvent[]; drop: Set<string> }> = [];
  let checked = 0;

  // The reads that do not depend on each other are made together: every target's binding in one batch, and the histories a few at a
  // time. The same tickets are read and every result is used exactly as before; only the waiting overlaps.
  const sorted = [...targets].sort();
  const stored = sorted.length > 0 ? await deps.store.kv.batchGet<Binding>(sorted.map((i) => K.binding(i))) : new Map<string, Binding>();
  const bindingOf = (issue: string): Binding | null => stored.get(K.binding(issue)) ?? first.state.bindings[issue] ?? null;
  const needsHistory = (issue: string): boolean =>
    bindingOf(issue) !== null || probeIssues.has(issue) || existing.some((e) => hasIssue(e) && e.issue === issue && e.type === 'CLOSE' && isProvisional(e.changelogId));
  type Read = { ok: true; history: Awaited<ReturnType<typeof deps.jira.getChangelog>> } | { ok: false; err: unknown };
  const reads = new Map<string, Read>();
  const toRead = sorted.filter(needsHistory);
  for (let i = 0; i < toRead.length; i += HISTORY_PARALLEL) {
    await Promise.all(
      toRead.slice(i, i + HISTORY_PARALLEL).map(async (issue) => {
        try {
          reads.set(issue, { ok: true, history: await deps.jira.getChangelog(issue) });
        } catch (err) {
          reads.set(issue, { ok: false, err });
        }
      }),
    );
  }

  for (const issue of sorted) {
    const binding = bindingOf(issue);
    // An unbound ticket is visited only for its closes (R3 #6): an armed probe ticket, or one holding a provisional close that
    // the trigger could not match to an exact entry. Nothing else is derived from it.
    const provisionalClose = existing.some((e) => hasIssue(e) && e.issue === issue && e.type === 'CLOSE' && isProvisional(e.changelogId));
    if (!binding && !probeIssues.has(issue) && !provisionalClose) continue;
    const closesOnly = binding === null;
    let history: Awaited<ReturnType<typeof deps.jira.getChangelog>>;
    const read = reads.get(issue) as Read;
    if (read.ok) history = read.history;
    else {
      const err = read.err;
      // An unbound ticket Jira says does not exist (404) has no close to find: it is not a failed read.
      if (closesOnly && (err as { status?: unknown } | null)?.status === 404) {
        history = [];
      } else {
        // Incomplete: freshness is not refreshed, and the cell of this ticket is HELD until a read succeeds (R2 #5):
        // a failed read never leaves a cell more open than it was.
        failed.push(issue);
        if (binding) failedHolds[cellKey(binding.worker, binding.deploymentId, binding.ticketTypeId)] = { issue, at: now, reason: 'HISTORY_UNREADABLE' };
        continue;
      }
    }
    checked += 1;
    const prov = existing.filter((e): e is Matched => hasIssue(e) && e.issue === issue && isProvisional(e.changelogId) && MATCHED_TYPES.has(e.type));
    const used = new Set<string>();
    const nearest = (type: string, at: number, who: string | null): Matched | null => {
      let best: Matched | null = null;
      for (const p of prov) {
        if (used.has(p.id) || p.type !== type || Math.abs(p.at - at) > PAIR_WINDOW_MS) continue;
        const pa = authorOf(p);
        if (pa !== null && who !== null && pa !== who) continue;
        if (best === null || Math.abs(p.at - at) < Math.abs(best.at - at)) best = p;
      }
      return best;
    };
    // A provisional CLOSE (the trigger could not name the exact entry) is replaced by the entry that explains it. The row it
    // carries is only trusted when the validator logged one; a row 8 means "no decision seen": look again, the log may have caught up.
    const closeHint = (ch: NormChange) => {
      const p = nearest('CLOSE', ch.at, ch.authorId);
      if (!p || p.type !== 'CLOSE') return null;
      used.add(p.id);
      if (p.decisionRow === 8) return null;
      return { decisionRow: p.decisionRow, ...(p.reason ? { reason: p.reason } : {}) };
    };
    // The exact close is already recorded (the panel wrote it): a provisional twin of it is now redundant.
    const closeExists = (ch: NormChange) => {
      const p = nearest('CLOSE', ch.at, ch.authorId);
      if (p) used.add(p.id);
    };

    const writes: EngineEvent[] = [];
    const drop = new Set<string>();
    for (const entry of history) {
      const ch = fromHistoryEntry(entry);
      if (closesOnly && !ch.items.some((i) => i.field.toLowerCase() === 'status' && isDoneName(cfg, i.toString))) continue;
      for (const assignedEvent of closesOnly ? [false] : [false, true]) {
        const res = await eventsFromChange(deps, cfg, gate, binding, { key: issue, id: binding?.issueId ?? '' }, ch, { assignedEvent, closeHint, closeExists });
        for (const e of res.events) {
          if (closesOnly && e.type !== 'CLOSE') continue;
          if (e.type === 'AGENT_ACTION' || e.type === 'ROSTER_ADD' || e.type === 'READY_FOR_REVIEW') continue; // idempotent, not re-derived
          if (!hasIssue(e)) continue;
          if (e.type !== 'CLOSE' && MATCHED_TYPES.has(e.type)) {
            const p = nearest(e.type, e.at, authorOf(e));
            if (p) used.add(p.id);
          }
          writes.push(e);
        }
      }
    }
    for (const p of prov) if (used.has(p.id)) drop.add(p.id);
    // Close rows that came from a provisional event no longer need its bypass note.
    for (const p of prov) if (used.has(p.id)) await deps.store.kv.delete(K.bypass(issue, p.changelogId)).catch(() => undefined);
    for (let i = 0; i < writes.length; i += BATCH) {
      const part = writes.slice(i, i + BATCH);
      batches.push({ add: part, drop: new Set(i === 0 ? drop : []) });
    }
    if (writes.length === 0 && drop.size > 0) batches.push({ add: [], drop });
    settled.add(issue);
  }

  // A close that passed on a failed lookup is looked up again; an app account joins the roster at Needs review.
  const verify: EngineEvent[] = [];
  for (const id of unverifiedClosers(first.state, now)) {
    const u = await deps.jira.getUser(id).catch(() => null);
    if (u?.accountType === 'app') {
      verify.push({ id: eventId(now, 'rv'), at: now, type: 'ROSTER_ADD', accountId: id, displayName: u.displayName, version: 'undeclared', by: SYSTEM_ACTOR, discovered: { accountType: 'app' }, source: cfg.presetName === 'Demo' ? 'DEMO' : 'LIVE' });
    }
  }
  for (let i = 0; i < verify.length; i += BATCH) batches.push({ add: verify.slice(i, i + BATCH), drop: new Set() });

  const complete = failed.length === 0;
  const recon: EngineEvent = { id: eventId(now, 'rc'), at: now, type: 'RECONCILE', source: cfg.presetName === 'Demo' ? 'DEMO' : 'LIVE' };
  if (complete && !only) batches.push({ add: [recon], drop: new Set() });

  let appended = 0;
  // Clear the holds of tickets whose history was read in full, then hold the cells whose history could not be read.
  const clear = (cur: Record<string, Hold>): Record<string, Hold> => ({ ...Object.fromEntries(Object.entries(cur).filter(([, h]) => !settled.has(h.issue))), ...failedHolds });
  const holdsChange = settled.size > 0 || failed.length > 0;
  for (let i = 0; i < batches.length; i++) {
    const b = batches[i]!;
    const last = i === batches.length - 1;
    const r = await deps.store.mutate(now, 'reconcile', () => ({
      add: b.add,
      ...(b.drop.size > 0 ? { remove: (e: EngineEvent) => b.drop.has(e.id), removeLimit: BATCH } : {}),
      ...(last && holdsChange ? { holds: clear } : {}),
    }));
    appended += r.fresh.length;
  }
  if (batches.length === 0 && holdsChange) await deps.store.mutate(now, 'reconcile', () => ({ holds: clear }));
  if (!only) await deps.store.pruneDecisions(now - DG_RETENTION_MS).catch(() => undefined);
  return { issuesChecked: checked, appended, complete, failed };
}
