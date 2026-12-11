// trigger module on avi:jira:updated:issue and avi:jira:assigned:issue (V: events page and
// trigger page, read 2026-12-09). Events can arrive up to 3 minutes late (V) and no
// delivery guarantee is stated (V, absence), so everything here is idempotent and reconcile
// (reconcile.ts) re-reads history.
//
// What this writes: AGENT_ACTION (binding), READY_FOR_REVIEW, CLOSE (with the row the validator
// decided), REOPEN, RESOLUTION_CHANGE, HANDOFF, TYPE_CHANGE, ROSTER_ADD. The author is `atlassianId`
// or the exact Jira history entry; when neither is known it is null, which the engine holds until
// reconcile reads the history (5.6). The direction of a status move is what the item says. A close is
// recorded under the history entry's own ID (F4) with the row the VALIDATOR logged for it (F8), never a
// row recomputed afterwards. Nothing here reads a comment or a field as evidence (attack 2).

import { SYSTEM_ACTOR, cellKey, type Binding, type EngineEvent, type Source } from '../engine';
import { isDoneName, isReadyName, type StoredConfig } from './config';
import { fromHistoryEntry, matchEntry, normalizeForgeEvent, payloadChangelogId, type NormChange, type NormItem } from './changes';
import type { GateRecord, Hold } from './gate';
import type { IssueFacts, JiraLike } from './jira';
import { K, eventId, type Store } from './store';

export interface TriggerDeps {
  store: Store;
  jira: JiraLike;
  now: () => number;
}

export interface Processed {
  events: EngineEvent[];
  cfgChanged: boolean;
  note: string;
  /** Cells to hold until a complete history read settles a signal whose direction or author is not known. */
  holds: Record<string, Hold>;
}

const lower = (s: string) => s.toLowerCase();

export async function accountTypeOf(deps: TriggerDeps, accountId: string) {
  const cached = await deps.store.kv.get<{ accountType: 'atlassian' | 'customer' | 'app' }>(K.user(accountId));
  if (cached) return cached.accountType;
  try {
    const u = await deps.jira.getUser(accountId);
    if (u?.accountType) {
      await deps.store.cacheUser(accountId, u.accountType, deps.now());
      return u.accountType;
    }
  } catch {
    /* an unreadable account stays unclassified; nothing is granted on missing data */
  }
  return null;
}

function resolveTicketType(cfg: StoredConfig, requestTypeId: string | null): { id: string; isNew: boolean } {
  if (!requestTypeId) return { id: 'unknown', isNew: false };
  const mapped = Object.entries(cfg.requestTypeIds).find(([, v]) => v === requestTypeId)?.[0];
  if (mapped) return { id: mapped, isNew: false };
  if (cfg.ticketTypes.some((t) => t.id === requestTypeId)) return { id: requestTypeId, isNew: false };
  return { id: requestTypeId, isNew: true };
}

async function ensureTicketType(deps: TriggerDeps, cfg: StoredConfig, id: string): Promise<boolean> {
  if (cfg.ticketTypes.some((t) => t.id === id)) return false;
  let name = id;
  if (cfg.serviceDeskId) {
    try {
      name = (await deps.jira.listRequestTypes(cfg.serviceDeskId)).find((r) => r.id === id)?.name ?? id;
    } catch {
      /* keep the ID as the name */
    }
  }
  cfg.ticketTypes = [...cfg.ticketTypes, { id, name }];
  // A new type starts with the same listed reviewers as the first type, so people are never blocked.
  const first = cfg.ticketTypes[0];
  if (first && cfg.reviewers[first.id] && !cfg.reviewers[id]) cfg.reviewers[id] = [...(cfg.reviewers[first.id] ?? [])];
  return true;
}

/** Turn one normalised change into engine events. Pure apart from Jira and storage reads. */
export async function eventsFromChange(
  deps: TriggerDeps,
  cfg: StoredConfig,
  gate: GateRecord | null,
  binding: Binding | null,
  issue: { key: string; id: string },
  ch: NormChange,
  opts: {
    assignedEvent: boolean;
    closeHint?: (ch: NormChange) => { decisionRow: number; reason?: 'LOOKUP_FAILED_PASSED' } | null;
    /** Called when the exact close is already recorded, so a provisional twin can be retired. */
    closeExists?: (ch: NormChange) => void;
  },
): Promise<Processed> {
  const out: EngineEvent[] = [];
  let cfgChanged = false;
  const notes: string[] = [];
  const holds: Record<string, Hold> = {};
  const source: Source = cfg.presetName === 'Demo' ? 'DEMO' : 'LIVE';
  const rosterIds = new Set([...(gate?.roster ?? []), ...cfg.roster.map((a) => a.id)]);
  const author = ch.authorId;
  let worker = binding ? binding.worker : null;
  let bound = binding !== null;
  let facts: IssueFacts | null = null;

  const base = (tag: string) => ({ id: eventId(ch.at, tag), at: ch.at, source });
  const common = (tag: string) => ({ ...base(tag), issue: issue.key, changelogId: ch.changelogId });
  const hold = (reason: string): void => {
    if (binding) holds[cellKey(binding.worker, binding.deploymentId, binding.ticketTypeId)] = { issue: issue.key, at: ch.at, reason };
  };

  // Is the author an agent? On the roster, or an unknown app account not on the allowlist (discovered).
  let authorIsAgent = author !== null && rosterIds.has(author);
  const discover = async (): Promise<void> => {
    if (author === null || authorIsAgent || author === cfg.appAccountId || cfg.allowlist.includes(author)) return;
    if ((await accountTypeOf(deps, author)) === 'app') {
      const u = await deps.jira.getUser(author).catch(() => null);
      out.push({ ...base('ra'), type: 'ROSTER_ADD', accountId: author, displayName: u?.displayName ?? author, version: 'undeclared', by: SYSTEM_ACTOR, discovered: { accountType: 'app' } });
      rosterIds.add(author);
      authorIsAgent = true;
      cfg.names[author] = u?.displayName ?? author;
      cfgChanged = true;
    }
  };

  const bind = async (actor: string): Promise<boolean> => {
    facts = facts ?? (await deps.jira.getIssue(issue.key).catch(() => null));
    if (!facts || !facts.reporterId) {
      notes.push(`${issue.key}: could not read the requester or request type, so the ticket was not bound`);
      return false;
    }
    const t = resolveTicketType(cfg, facts.requestTypeId);
    if (t.isNew && (await ensureTicketType(deps, cfg, t.id))) cfgChanged = true;
    out.push({
      ...common('bind'),
      type: 'AGENT_ACTION',
      issueId: issue.id,
      actor,
      ticketTypeId: t.id,
      requesterId: facts.reporterId,
    });
    worker = actor;
    bound = true;
    return true;
  };

  for (const it of ch.items) {
    const field = lower(it.field);

    if (field === 'status' && !opts.assignedEvent) {
      const st = statusOf(it);
      if (!st) {
        // Two statuses with no order: which way the ticket moved is not known. Never guess from today's status (F3).
        notes.push(`${issue.key}: a status change with no direction; the cell is held until the history is read`);
        hold('DIRECTION_UNKNOWN');
        continue;
      }
      // Learn Done status IDs so the validator can recognise Done to Done (V: transition ids are status ids).
      for (const [name, id] of [[st.toName, st.toId], [st.fromName, st.fromId]] as const) {
        if (id && isDoneName(cfg, name) && !cfg.doneStatusIds.includes(id)) {
          cfg.doneStatusIds = [...cfg.doneStatusIds, id];
          cfgChanged = true;
        }
      }
      const toDone = isDoneName(cfg, st.toName);
      const fromDone = isDoneName(cfg, st.fromName);
      // Discovery runs for closes too (R2 #8): an app account that closes a ticket is found, whether or not the ticket is bound.
      await discover();

      if (toDone) {
        // Every move into Done is recorded (R2 #8), whoever made it and whether or not the ticket is bound: the decision
        // log is read for it, and a close the validator never saw is logged where it can matter. An unbound close is
        // evidence only in the engine (no binding, no cycle, no credit).
        const closeBase = { ...common('close'), type: 'CLOSE' as const, closer: author };
        if (author === null) {
          out.push({ ...closeBase, decisionRow: 8 }); // the engine holds a bound cell on a close with no author
          continue;
        }
        if (fromDone) {
          out.push({ ...closeBase, decisionRow: 1 }); // Done to Done: evidence only, it never touches the cycle (F4)
          continue;
        }
        const probed = Object.values(cfg.pathProbes).some((p) => p.issue === issue.key);
        if (!ch.canonical) {
          // No exact Jira history entry for this payload (R2 #3): no credit, and the close is queued for reconcile, which
          // reads the entry itself. The validator's decision is NOT taken here, so the entry can take it later.
          out.push({ ...closeBase, decisionRow: 8 });
          // Without the exact entry nothing can show that the validator passed this move, so on a ticket where that matters (a
          // bound ticket, an agent closer, an armed path probe) it is logged as a bypass CANDIDATE (R3 #6). Reconcile reads the
          // entry, and removes this note when the entry shows a validator decision.
          if (bound || authorIsAgent || probed) {
            await deps.store.logBypass({ issue: issue.key, closer: author, row: 8, at: ch.at, changelogId: ch.changelogId, kind: 'NO_DECISION' });
            notes.push(`${issue.key}: the exact history entry for this move into Done was not found; recorded without credit, logged as a bypass candidate, and queued for the history check`);
          } else {
            notes.push(`${issue.key}: the exact history entry for this move into Done was not found; recorded without credit and queued for the history check`);
          }
          continue;
        }
        // The canonical close is this history entry. If it is already recorded (the panel wrote it, or an earlier
        // delivery), there is nothing to add.
        if ((await deps.store.kv.get(K.event(closeBase as EngineEvent))) !== undefined) {
          opts.closeExists?.(ch);
          continue;
        }
        const hint = opts.closeHint?.(ch) ?? null;
        const taken = hint ? null : await deps.store.takeDecision(issue.key, author, ch.at, ch.changelogId).catch(() => null);
        if (hint || taken) {
          const row = hint?.decisionRow ?? taken!.row;
          const reason = hint?.reason ?? taken?.reason;
          out.push({ ...closeBase, decisionRow: row, ...(reason ? { reason } : {}) });
        } else {
          // Jira moved the ticket into Done and the validator has no decision for that move: it was not on this path
          // (or its storage was down). Probe 4 evidence. Row 8 earns no credit. It is logged as a bypass where it matters:
          // a bound ticket, an agent closer, or a path-probe ticket (an ordinary close in a project the validator was
          // never attached to would otherwise keep the setup check red for ever).
          out.push({ ...closeBase, decisionRow: 8 });
          if (bound || authorIsAgent || probed) {
            const refused = (await deps.store.decisionsFor(issue.key).catch(() => [])).some((r) => !r.value.pass && r.value.closer === author && Math.abs(r.value.at - ch.at) <= 600_000);
            await deps.store.logBypass({ issue: issue.key, closer: author, row: 8, at: ch.at, changelogId: ch.changelogId, kind: refused ? 'PAST_REFUSAL' : 'NO_DECISION' });
            notes.push(`${issue.key}: moved into Done with no validator pass on record${refused ? ' after a refusal' : ''}, logged as a bypass`);
          } else {
            notes.push(`${issue.key}: moved into Done with no validator decision on record (not a bound ticket or an agent: recorded as evidence only)`);
          }
        }
        continue;
      }

      if (fromDone && bound) {
        out.push({ ...common('reopen'), type: 'REOPEN', author });
        continue;
      }

      if (!bound && authorIsAgent && author !== null) {
        if (!(await bind(author))) continue;
      }
      if (bound && isReadyName(cfg, st.toName) && author !== null && author === worker) {
        out.push({ ...common('ready'), type: 'READY_FOR_REVIEW', actor: author });
      } else if (binding && author !== null && author === worker) {
        // Any other move by the worker (for example back to In progress) is binding activity: AGENT_ACTION is idempotent.
        out.push({ ...common('act'), type: 'AGENT_ACTION', issueId: issue.id, actor: author, ticketTypeId: binding?.ticketTypeId ?? 'unknown', requesterId: binding?.requesterId ?? 'unknown' });
      }
      continue;
    }

    if (field === 'assignee' && opts.assignedEvent) {
      const to = it.to;
      if (!bound) {
        if (to && rosterIds.has(to)) await bind(to);
      } else if (to !== worker) {
        out.push({ ...common('hand'), type: 'HANDOFF', author, to });
      }
      continue;
    }

    if (field === 'resolution' && !opts.assignedEvent && bound) {
      // The resolution set by the close itself is part of the close; the engine ignores a change in the close's own entry.
      out.push({ ...common('res'), type: 'RESOLUTION_CHANGE', author });
      continue;
    }

    if (/request.?type/.test(field) && !opts.assignedEvent && bound) {
      const byName = cfg.ticketTypes.find((t) => lower(t.name) === lower(it.toString ?? ''));
      const to = byName?.id ?? Object.entries(cfg.requestTypeIds).find(([, v]) => v === it.to)?.[0] ?? it.to ?? 'unknown';
      out.push({ ...common('type'), type: 'TYPE_CHANGE', author, newTicketTypeId: to });
    }
  }
  return { events: out, cfgChanged, note: notes.join('; '), holds };
}

/** The direction of a status move, only as the item states it. null when it states none. */
function statusOf(it: NormItem): { fromName: string | null; toName: string | null; fromId: string | null; toId: string | null } | null {
  if (it.statusCandidates) return null;
  if (!it.toString && !it.to) return null;
  return { fromName: it.fromString, toName: it.toString, fromId: it.from, toId: it.to };
}

const RELEVANT = /^(status|assignee|resolution|.*request.?type.*)$/i;

/** The exact history entry for a payload change, when the history can be read and has one (F3, F4). */
export async function canonicalize(
  deps: TriggerDeps,
  issueKey: string,
  ch: NormChange,
  payloadId: string | null,
): Promise<{ ch: NormChange; readOk: boolean }> {
  let history;
  try {
    history = await deps.jira.getChangelog(issueKey);
  } catch {
    return { ch, readOk: false };
  }
  const m = matchEntry(ch, history, payloadId);
  if (!m) return { ch, readOk: true };
  const exact = fromHistoryEntry(m);
  return { ch: { ...exact, authorId: exact.authorId ?? ch.authorId }, readOk: true };
}

/** The trigger handler: one Forge event in, events appended, gate and bindings rebuilt, in one commit. */
export async function handleIssueEvent(deps: TriggerDeps, raw: unknown): Promise<{ appended: number; note: string }> {
  const now = deps.now();
  const ev = normalizeForgeEvent(raw, now);
  if (!ev) return { appended: 0, note: 'no issue key' };
  // Probe 3 aid: the docs do not define the changelog or issue types (I), so log the SHAPE (field names only, never values).
  console.log(`[earned-autonomy] event shape: ${shapeOf(raw)}`);
  const cfg = await deps.store.getConfig();
  // Our own seeding acts as the app account; those transitions are already in the seed events.
  if (ev.selfGenerated && cfg.appAccountId !== null && ev.change.authorId === cfg.appAccountId) {
    return { appended: 0, note: 'own app action, skipped' };
  }
  const gate = (await deps.store.kv.get<GateRecord>(K.gate)) ?? null;
  const binding = (await deps.store.kv.get<Binding>(K.binding(ev.issueKey))) ?? null;
  let ch = ev.change;
  // Read the history when it can matter: a bound ticket, an agent, or an author Jira did not name.
  const rosterIds = new Set([...(gate?.roster ?? []), ...cfg.roster.map((a) => a.id)]);
  const touches = ch.items.some((i) => RELEVANT.test(i.field));
  const intoDone = ch.items.some((i) => i.field.toLowerCase() === 'status' && isDoneName(cfg, i.toString));
  if (touches && (binding !== null || intoDone || ch.authorId === null || rosterIds.has(ch.authorId))) {
    ch = (await canonicalize(deps, ev.issueKey, ch, payloadChangelogId(raw))).ch;
  }
  const seen = { names: new Set(Object.keys(cfg.names)), done: new Set(cfg.doneStatusIds), types: new Set(cfg.ticketTypes.map((t) => t.id)), reviewers: new Set(Object.keys(cfg.reviewers)) };
  const res = await eventsFromChange(deps, cfg, gate, binding, { key: ev.issueKey, id: ev.issueId }, ch, { assignedEvent: /assigned/.test(ev.eventType) });
  if (res.cfgChanged) {
    // The Jira calls above can take seconds. Add only what this event LEARNED (names, Done status IDs, a new ticket type and its
    // reviewers) to the settings as stored now, never the whole old copy: an allowlist or reviewer an admin removed meanwhile stays removed.
    await deps.store.updateConfig((live) => {
      for (const [id, name] of Object.entries(cfg.names)) if (!seen.names.has(id)) live.names[id] = name;
      live.doneStatusIds = [...live.doneStatusIds, ...cfg.doneStatusIds.filter((id) => !seen.done.has(id) && !live.doneStatusIds.includes(id))];
      for (const t of cfg.ticketTypes) if (!seen.types.has(t.id) && !live.ticketTypes.some((x) => x.id === t.id)) live.ticketTypes = [...live.ticketTypes, t];
      for (const [id, list] of Object.entries(cfg.reviewers)) if (!seen.reviewers.has(id) && live.reviewers[id] === undefined) live.reviewers[id] = [...list];
    }, now);
  }
  const newHolds = res.holds;
  if (res.events.length === 0 && Object.keys(newHolds).length === 0) return { appended: 0, note: res.note };
  const m = await deps.store.mutate(now, stepName(res.events), () => ({
    add: res.events,
    ...(Object.keys(newHolds).length > 0 ? { holds: (cur: Record<string, Hold>) => ({ ...cur, ...newHolds }) } : {}),
  }));
  return { appended: m.fresh.length, note: res.note };
}

/** A short label for the roster chart's x axis, from the kinds of event written. */
export function stepName(events: readonly EngineEvent[]): string {
  const t = new Set(events.map((e) => e.type));
  if (t.has('REOPEN')) return 'reopen';
  if (t.has('VERSION_DECLARED')) return 'declare';
  if (t.has('GRANT')) return 'grant';
  if (t.has('CLOSE')) return 'close';
  if (t.has('APPROVE')) return 'approve';
  if (t.has('AGENT_ACTION')) return 'bind';
  return 'event';
}

/** Field names of a payload, two levels deep. No values, so nothing personal reaches a log. */
export function shapeOf(raw: unknown, depth = 0): string {
  if (Array.isArray(raw)) return raw.length > 0 ? `[${shapeOf(raw[0], depth + 1)}]` : '[]';
  if (raw && typeof raw === 'object') {
    if (depth >= 3) return '{...}';
    return `{${Object.keys(raw as Record<string, unknown>).sort().map((k) => `${k}:${shapeOf((raw as Record<string, unknown>)[k], depth + 1)}`).join(',')}}`;
  }
  return typeof raw;
}
