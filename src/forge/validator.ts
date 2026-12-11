// jira:workflowValidator function: spec 5.3 through the engine's closeDecision.
// Payload fields verified live (jira-workflow-validator page, read 2026-12-09): issue.id,
// issue.key, user.accountId, transition.from.id (absent on create), transition.to.id,
// context.cloudId, modifiedFields (REST v3 shape, only fields changed in this transition, needs
// read:jira-work), configuration. The return shape is { result: boolean, errorMessage?: string }.
// transition.from/to are STATUS IDs (V). The request type is NOT in the payload (V).
//
// Path: one batched storage read (gate record, binding, cached user), then at most one Jira user
// lookup for a closer that is neither on the roster nor in the cache. For an AGENT close that would
// pass, ONE more read of the ticket's current assignee and request type (F2, R2 #2): a handoff or a type
// change that its event has not yet delivered is caught here. Each fact is a value, an explicit null, or
// unreadable (missing, an error, a timeout); an unreadable fact is Hold and is never mapped to null.
// Every decision, whoever decided and whatever the outcome, is printed and stored (F8).

import { SYSTEM_ACTOR, cellKey, texts as T, type AccountLookup, type Binding, type Closer, type Decision } from '../engine';
import { decideFromGate, type GateRecord } from './gate';
import type { JiraLike } from './jira';
import { eventId, type DecisionLog, type Store } from './store';

export interface ValidatorPayload {
  issue?: { id?: string; key?: string };
  user?: { accountId?: string };
  transition?: { from?: { id?: string }; to?: { id?: string } };
  context?: { cloudId?: string };
  modifiedFields?: Record<string, unknown>;
}

export interface ValidatorResult {
  result: boolean;
  errorMessage?: string;
}

export interface ValidatorDeps {
  store: Store;
  jira: JiraLike;
  now: () => number;
}

/** What a warm function remembers about ONE installation: its roster of the last successful read (row 8 "cached roster"). */
interface TenantCache {
  roster: string[];
  names: Record<string, string>;
}
const tenantCaches = new Map<string, TenantCache>();
export function resetValidatorCache(): void {
  tenantCaches.clear();
}

export const FACTS_UNREADABLE_TEXT =
  "Needs review for now: Jira did not return this ticket's current assignee and request type, so a handoff or type change cannot be ruled out. The next check settles it.";

/** The decision line every invocation prints. It is the record when storage is down (F8): `forge logs` replays it. */
export function decisionLine(rec: DecisionLog & { readable: boolean; from?: string; to?: string; stored?: boolean }): string {
  return `[earned-autonomy] decision ${JSON.stringify(rec)}`;
}

export async function decideTransition(deps: ValidatorDeps, payload: ValidatorPayload): Promise<Decision> {
  const now = deps.now();
  const issue = payload.issue?.key ?? '';
  const accountId = payload.user?.accountId ?? null;
  const tenant = payload.context?.cloudId ?? '';

  let gate: GateRecord | null = null;
  let binding: Binding | null = null;
  let user: Awaited<ReturnType<Store['readForValidator']>>['user'] = null;
  let readable = true;
  try {
    const r = await deps.store.readForValidator(issue, accountId ?? '');
    gate = r.gate;
    binding = r.binding;
    user = r.user;
    if (gate === null) readable = false; // the record has never been written (row 8)
  } catch (err) {
    readable = false; // any failed key, or the whole read, counts as unreadable (F7)
    console.error(`[earned-autonomy] gate read failed: ${err instanceof Error ? err.message : 'unknown error'}`);
  }
  // The cached roster belongs to one installation. Without a cloud ID nothing is cached or reused.
  if (readable && gate && tenant) tenantCaches.set(tenant, { roster: [...gate.roster], names: { ...gate.agentNames } });
  const cache = tenant ? tenantCaches.get(tenant) : undefined;
  const cachedRoster = cache?.roster ?? [];
  const names = gate?.agentNames ?? cache?.names ?? {};

  const from = payload.transition?.from?.id;
  const to = payload.transition?.to?.id;
  const done = gate?.doneStatusIds ?? [];
  const doneToDone = from !== undefined && to !== undefined && done.includes(from) && done.includes(to);

  const closer: Closer = { accountId };
  if (accountId !== null && names[accountId]) closer.displayName = names[accountId];
  if (accountId !== null && user?.accountType) closer.accountType = user.accountType;
  // One Jira user lookup for a closer the cache does not know (spec 9.1). The engine decides when it is needed
  // (not for a roster ID, not for Done to Done) and treats a failed lookup as a failure, not as "not a person" (F7).
  const lookup: AccountLookup = async (id) => {
    const u = await deps.jira.getUser(id);
    if (u?.accountType) await deps.store.cacheUser(id, u.accountType, now).catch(() => undefined);
    if (u) closer.displayName = closer.displayName ?? u.displayName;
    return u?.accountType ?? undefined;
  };

  let d = await decideFromGate(
    readable ? gate : null,
    cachedRoster,
    binding,
    closer,
    { issue, ticketTypeId: binding?.ticketTypeId ?? '', doneToDone },
    now,
    lookup,
  );

  // An agent close that the table would let through gets two more checks (F2, F3): an open Hold on its cell,
  // and the ticket's current assignee and request type.
  if (d.pass && d.decisionRow === 5 && binding && gate && accountId !== null) {
    d = await agentChecks(deps, gate, binding, d, closer, payload, issue);
  }

  await record(deps, { issue, accountId, name: closer.displayName, now, d, readable, from, to });
  return d;
}

/** Row 5 only: the agent is the bound worker with a live grant. Anything that cannot be confirmed refuses. */
async function agentChecks(
  deps: ValidatorDeps,
  gate: GateRecord,
  binding: Binding,
  d: Decision,
  closer: Closer,
  payload: ValidatorPayload,
  issue: string,
): Promise<Decision> {
  const name = closer.displayName ?? closer.accountId ?? 'This agent';
  const refuse = (code: 'HOLD' | 'NEEDS_REVIEW', text: string): Decision => ({ pass: false, code, text, decisionRow: 7, row: { ...d.row, decisionRow: 7 } });
  if (gate.holds[cellKey(binding.worker, binding.deploymentId, binding.ticketTypeId)]) return refuse('HOLD', T.holdAuthorText());

  let facts: Awaited<ReturnType<JiraLike['getCurrentFacts']>>;
  try {
    facts = await deps.jira.getCurrentFacts(issue, { requestTypeFieldId: gate.requestTypeFieldId ?? null });
  } catch {
    return refuse('HOLD', FACTS_UNREADABLE_TEXT);
  }
  // The request type as of now, mapped onto our ticket types. A type we cannot map is a different type.
  const currentType = facts.requestTypeId === null ? 'unknown' : (gate.requestTypeIds[facts.requestTypeId] ?? facts.requestTypeId);
  if (currentType !== binding.ticketTypeId) return refuse('NEEDS_REVIEW', T.changedHandsText(issue, name));
  // The assignee has three states (R2 #2). The adapter already threw for an unreadable one (Hold above), so here it is
  // either a user or an explicit "nobody". A change made by this very transition arrives in modifiedFields (REST v3
  // shape): an object with an accountId, or an explicit null (an unassignment: a handoff, the close does not pass on the
  // agent's grant). A modifiedFields assignee of any other shape cannot be read: Hold, never "no assignee".
  // A grant applies only while the assignee, as it will be once this transition lands, IS the agent (R3 #2): nobody never passes.
  let assignee: string | null = facts.assignee.kind === 'user' ? facts.assignee.accountId : null;
  const mf = payload.modifiedFields;
  if (mf && 'assignee' in mf) {
    const a = mf.assignee;
    if (a === null) return refuse('NEEDS_REVIEW', T.changedHandsText(issue, name));
    const id = a && typeof a === 'object' ? (a as { accountId?: unknown }).accountId : undefined;
    if (typeof id !== 'string' || id.length === 0) return refuse('HOLD', FACTS_UNREADABLE_TEXT);
    assignee = id;
  }
  if (assignee === null || assignee !== binding.worker) return refuse('NEEDS_REVIEW', T.changedHandsText(issue, name));
  return d;
}

async function record(
  deps: ValidatorDeps,
  a: { issue: string; accountId: string | null; name: string | undefined; now: number; d: Decision; readable: boolean; from: string | undefined; to: string | undefined },
): Promise<void> {
  const { d, issue, accountId, now } = a;
  const log: DecisionLog = { issue, closer: accountId, pass: d.pass, code: d.code, row: d.decisionRow, text: d.text, at: now };
  if (d.row.reason) log.reason = d.row.reason;
  let stored = false;
  if (issue) {
    for (let i = 0; i < 2 && !stored; i++) {
      try {
        await deps.store.logDecision(log);
        stored = true;
      } catch {
        /* storage is down: the console line below is the record, and the history read recreates the close row */
      }
    }
  }
  const extra: { readable: boolean; from?: string; to?: string; stored: boolean } = { readable: a.readable, stored };
  if (a.from !== undefined) extra.from = a.from;
  if (a.to !== undefined) extra.to = a.to;
  console.log(decisionLine({ ...log, ...extra }));

  // The panel repeats refusals of agent closes (5.3). Best effort.
  const agentRow = d.decisionRow >= 4 && d.decisionRow <= 9;
  if (agentRow && issue && accountId) {
    await deps.store.putDecision({ issue, closer: accountId, pass: d.pass, code: d.code, text: d.text, decisionRow: d.decisionRow, at: now }).catch(() => undefined);
  }
  if (d.rosterAdd && issue && accountId) {
    await deps.store
      .appendEvents(
        [
          {
            id: eventId(now, 'ra'),
            at: now,
            type: 'ROSTER_ADD',
            accountId: d.rosterAdd,
            displayName: a.name ?? d.rosterAdd,
            version: 'undeclared',
            by: SYSTEM_ACTOR,
            discovered: { accountType: 'app' },
            source: 'LIVE',
          },
        ],
        now,
        'event',
      )
      .catch(() => undefined);
  }
}

export async function runValidator(deps: ValidatorDeps, payload: ValidatorPayload): Promise<ValidatorResult> {
  const d = await decideTransition(deps, payload);
  return d.pass ? { result: true } : { result: false, errorMessage: d.text };
}
