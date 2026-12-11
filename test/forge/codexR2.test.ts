// Regression tests for Codex review R2 of the Forge layer (docs/reviews/CODEX_FORGE_R2.md), brief C2_FIX2.
// One describe per finding. Each test was written to fail on commit 94899f5 (the code R2 reviewed) and pass after the fix;
// docs/reviews/FORGE_FIX_LOG.md says which did what. Nothing here talks to Jira or Forge: the real Jira and storage adapters
// run against scripted modules, everything else against the in-memory fakes.

import { beforeEach, describe, expect, it, vi } from 'vitest';

const jiraScript = vi.hoisted(() => ({
  calls: [] as string[],
  handler: (_path: string, _opts?: Record<string, unknown>): { status: number; body: unknown } => ({ status: 404, body: {} }),
}));
vi.mock('@forge/api', () => {
  const route = (s: TemplateStringsArray, ...v: unknown[]) => s.reduce((a, x, i) => a + x + (i < v.length ? String(v[i]) : ''), '');
  const call = async (path: string, opts?: Record<string, unknown>) => {
    jiraScript.calls.push(path);
    const r = jiraScript.handler(path, opts);
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body, text: async () => JSON.stringify(r.body) };
  };
  return { route, default: { asApp: () => ({ requestJira: call }), asUser: () => ({ requestJira: call }) } };
});

// An in-memory Forge KVS with transactions, entity conditions and switches that make it misbehave.
const kvsSim = vi.hoisted(() => ({
  plain: new Map<string, unknown>(),
  ents: new Map<string, unknown>(),
  /** How a refused condition looks. */
  refusal: { code: 'CONDITION_FAILED', status: 400 } as { code?: string; status?: number },
  /** A stale condition is accepted (the platform ignores conditions). */
  ignoreConditions: false,
  /** On a refused transaction the plain writes still land (not atomic). */
  leakPlainOnRefusal: false,
  /** On a transaction, the entity write is silently dropped. */
  dropEntity: false,
  /** Every transaction throws this instead. */
  alwaysThrow: null as unknown,
  reset() {
    this.plain.clear();
    this.ents.clear();
    this.refusal = { code: 'CONDITION_FAILED', status: 400 };
    this.ignoreConditions = false;
    this.leakPlainOnRefusal = false;
    this.dropEntity = false;
    this.alwaysThrow = null;
  },
}));
vi.mock('@forge/kvs', () => {
  type Cond = { attr: string; kind: 'eq' | 'absent'; v?: unknown };
  class Filter {
    conds: Cond[] = [];
    and(attr: string, c: { kind: 'eq' | 'absent'; v?: unknown }) {
      this.conds.push({ attr, ...c });
      return this;
    }
  }
  const FilterConditions = { equalTo: (v: unknown) => ({ kind: 'eq' as const, v }), notExists: () => ({ kind: 'absent' as const }) };
  const holds = (rec: Record<string, unknown> | undefined, f: Filter) => f.conds.every((c) => (c.kind === 'absent' ? rec === undefined : rec !== undefined && rec[c.attr] === c.v));
  const apiError = (code: string | undefined, status: number | undefined) => Object.assign(new Error('storage error'), { code, responseDetails: { status } });
  class Tx {
    ops: Array<{ key: string; value?: unknown; entity?: { entityName: string; conditions?: Filter }; del?: boolean }> = [];
    set(key: string, value: unknown, entity?: { entityName: string; conditions?: Filter }) {
      this.ops.push({ key, value, entity });
      return this;
    }
    delete(key: string) {
      this.ops.push({ key, del: true });
      return this;
    }
    async execute() {
      if (kvsSim.alwaysThrow) throw kvsSim.alwaysThrow;
      let refused = false;
      if (!kvsSim.ignoreConditions) {
        for (const o of this.ops) {
          if (o.entity?.conditions && !holds(kvsSim.ents.get(`${o.entity.entityName}/${o.key}`) as Record<string, unknown> | undefined, o.entity.conditions)) refused = true;
        }
      }
      if (refused) {
        if (kvsSim.leakPlainOnRefusal) for (const o of this.ops) if (!o.entity && !o.del) kvsSim.plain.set(o.key, JSON.parse(JSON.stringify(o.value)));
        throw apiError(kvsSim.refusal.code, kvsSim.refusal.status);
      }
      for (const o of this.ops) {
        if (o.del) kvsSim.plain.delete(o.key);
        else if (o.entity) {
          if (!kvsSim.dropEntity) kvsSim.ents.set(`${o.entity.entityName}/${o.key}`, JSON.parse(JSON.stringify(o.value)));
        } else kvsSim.plain.set(o.key, JSON.parse(JSON.stringify(o.value)));
      }
    }
  }
  const kvs = {
    get: async (k: string) => kvsSim.plain.get(k),
    transact: () => new Tx(),
    entity: (name: string) => ({ get: async (k: string) => kvsSim.ents.get(`${name}/${k}`) }),
    batchGet: async () => ({ successfulKeys: [], failedKeys: [] }),
  };
  return { kvs, Filter, FilterConditions };
});

import { PEOPLE } from '../../src/engine';
import { forgeKv, conditionFailureCode, EMPTY_HEAD, listingDigest } from '../../src/forge/kv';
import { forgeJira, readAssignee } from '../../src/forge/jira';
import { StaleLogError, K } from '../../src/forge/store';
import { decideTransition, runValidator, resetValidatorCache } from '../../src/forge/validator';
import { handleIssueEvent } from '../../src/forge/triggers';
import { matchEntry } from '../../src/forge/changes';
import { runReconcile } from '../../src/forge/reconcile';
import { panelAction } from '../../src/forge/resolvers';
import { adminAction, adminView } from '../../src/forge/admin';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv, payload, type Env } from './helpers';

const status = (from: string, to: string, fromId = '1', toId = '2') => ({ field: 'status', from: fromId, to: toId, fromString: from, toString: to });
function ev(issueKey: string, atlassianId: string | null, items: unknown[], ts: number, changelogId = `cl-${ts}`) {
  return {
    eventType: 'avi:jira:updated:issue',
    timestamp: String(ts),
    issue: { id: '10041', key: issueKey },
    changelog: { id: changelogId, items },
    ...(atlassianId ? { atlassianId } : {}),
    selfGenerated: false,
  };
}
const ctx = (accountId?: string) => ({ accountId, accountType: 'licensed' });
const proposalEvents = () => earnedEvents().filter((e) => e.type !== 'GRANT');
const creditsFor = async (env: Env, issue: string) => (await env.store.readState(env.clock.t + 10 * 86_400_000)).state.signals.filter((s) => s.kind === 'CREDIT' && s.issue === issue).length;
const issueFacts = (key: string, over: Record<string, unknown> = {}) => ({
  id: '10041', key, projectKey: 'HELP', reporterId: PEOPLE.leo as string | null, statusName: 'Ready for review', assigneeId: KESTREL as string | null, requestTypeId: 'rt-vpn' as string | null, labels: [] as string[], ...over,
});

beforeEach(() => {
  jiraScript.calls = [];
  jiraScript.handler = () => ({ status: 404, body: {} });
  kvsSim.reset();
  resetValidatorCache();
});

// ------------------------------------------------------------------------------------------------
describe('R1#1: the head is a revision; a listing is judged against it; the self-test reads both records', () => {
  it('R2-1a: a stale listing with the SAME event count (one deleted, one added) is detected and fails closed', async () => {
    const env = await makeEnv();
    env.store.listLagMs = 0;
    await loadEvents(env, earnedEvents());
    const victim = (await env.store.loadEvents()).find((e) => e.type === 'GRANT');
    expect(victim).toBeTruthy();
    env.kv.listSnapshot = env.kv.snapshot(); // a listing that has not caught up: taken before the next commit
    // One commit that deletes an event and adds another: the count is unchanged.
    await env.store.mutate(env.clock.t, 'test', () => ({
      remove: (e) => e.id === victim!.id,
      add: [{ id: 'x-1', at: env.clock.t, type: 'PAUSE', by: MAYA, source: 'DEMO' } as never],
    }));
    const count = (await env.kv.getHead())!.count;
    expect(env.kv.keys('ev#').length).toBe(count);
    const r = await env.store.readLog(1);
    expect(r.records.length).toBe(count); // the old listing is as long as the head says...
    expect(r.stale).toBe(true); // ...and is still recognised as the wrong one
    await expect(env.store.mutate(env.clock.t, 'test', () => ({ add: [] }))).rejects.toBeInstanceOf(StaleLogError);
  });

  it('R2-1b: the revision goes up by one on every commit, including one that only deletes, and the digest follows the key set', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const h0 = (await env.kv.getHead())!;
    expect(h0.digest).toBe(listingDigest(env.kv.keys('ev#')));
    const victim = (await env.store.loadEvents()).find((e) => e.type === 'GRANT')!;
    await env.store.mutate(env.clock.t, 'test', () => ({ remove: (e) => e.id === victim.id }));
    const h1 = (await env.kv.getHead())!;
    expect(h1.seq).toBe(h0.seq + 1);
    expect(h1.count).toBe(h0.count - 1);
    expect(h1.digest).toBe(listingDigest(env.kv.keys('ev#')));
    expect(h1.digest).not.toBe(h0.digest);
  });

  it('R2-1c: the self-test reads back BOTH records after a success and after a refusal; since R3 a code no page names is AMBER, not green', async () => {
    const r = await forgeKv().selfTest();
    // R3 #1 (docs/briefs/C2_FIX3.md): no Forge page names a failed-condition code, so the result is AMBER until an admin confirms the code.
    expect(r).toMatchObject({ ok: false, status: 'AMBER', mixedTransaction: true, conflictCode: 'CONDITION_FAILED' });
    // Both records hold the last good write (the refused stale write changed neither).
    expect((kvsSim.plain.get('st#selftest') as { seq: number }).seq).toBe((kvsSim.ents.get('ledger-head/selftest') as { seq: number }).seq);
    expect((kvsSim.plain.get('st#selftest') as { seq: number }).seq).not.toBe(-1);
  });

  it('R2-1d: the self-test FAILS when the stale write is accepted', async () => {
    kvsSim.ignoreConditions = true;
    const r = await forgeKv().selfTest();
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/stale condition was accepted/);
  });

  it('R2-1e: the self-test FAILS when the stale write is refused for any reason other than a failed condition (a quota, an invalid key)', async () => {
    for (const refusal of [{ code: 'RATE_LIMIT_EXCEEDED', status: 429 }, { code: 'INVALID_KEY', status: 400 }, { code: undefined, status: undefined }]) {
      kvsSim.reset();
      kvsSim.refusal = refusal;
      const r = await forgeKv().selfTest();
      expect(r.ok, JSON.stringify(refusal)).toBe(false);
      expect(r.conditionBlocksStaleWrite).toBe(false);
    }
  });

  it('R2-1f: the self-test FAILS when a refused write still changed the plain key (not atomic)', async () => {
    kvsSim.leakPlainOnRefusal = true;
    const r = await forgeKv().selfTest();
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/one of the two records changed/);
  });

  it('R2-1g: the self-test FAILS when the entity record does not read back after a successful mixed transaction', async () => {
    kvsSim.dropEntity = true;
    const r = await forgeKv().selfTest();
    expect(r.ok).toBe(false);
    expect(r.mixedTransaction).toBe(false);
  });

  it('R2-1h: commit treats only a condition-failure error as a lost race; any other error is thrown, never taken for a lost race', async () => {
    const kv = forgeKv();
    const next = { seq: 1, version: 0, count: 0 };
    // First commit lands; a second with the same expectation (the head moved) is refused as a failed condition.
    expect(await kv.commit([{ op: 'set', key: 'gate', value: { a: 1 } }], null, next)).toBe(true);
    expect(await kv.commit([{ op: 'set', key: 'gate', value: { a: 2 } }], null, { ...next, seq: 1 })).toBe(false);
    expect(kvsSim.plain.get('gate')).toEqual({ a: 1 });
    // A quota error and an unrecognised error are not a lost race, even though the head did not move.
    kvsSim.alwaysThrow = Object.assign(new Error('slow down'), { code: 'RATE_LIMIT_EXCEEDED', responseDetails: { status: 429 } });
    await expect(kv.commit([], EMPTY_HEAD, { seq: 2, version: 0, count: 0 })).rejects.toThrow('slow down');
    kvsSim.alwaysThrow = new Error('network down');
    await expect(kv.commit([], EMPTY_HEAD, { seq: 2, version: 0, count: 0 })).rejects.toThrow('network down');
  });

  it('R2-1i: a failed condition is recognised by exclusion from the documented codes, and only for a 4xx that is not a quota', () => {
    const e = (code: string | undefined, status: number | undefined) => ({ code, responseDetails: { status } });
    expect(conditionFailureCode(e('SOMETHING_NEW', 400))).toBe('SOMETHING_NEW');
    expect(conditionFailureCode(e('SOMETHING_NEW', 409))).toBe('SOMETHING_NEW');
    expect(conditionFailureCode(e('SOMETHING_NEW', 500))).toBeNull();
    expect(conditionFailureCode(e('SOMETHING_NEW', 429))).toBeNull();
    expect(conditionFailureCode(e('INVALID_KEY', 400))).toBeNull();
    expect(conditionFailureCode(e(undefined, 400))).toBeNull();
    expect(conditionFailureCode(new Error('x'))).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------
describe('R1#2: validator facts have three states and one Jira read', () => {
  const issueBody = (over: { assignee?: unknown; omitAssignee?: boolean; requestType?: unknown; omitRequestType?: boolean; names?: Record<string, string> } = {}) => {
    const fields: Record<string, unknown> = { summary: 's' };
    if (!over.omitAssignee) fields.assignee = 'assignee' in over ? over.assignee : null;
    if (!over.omitRequestType) fields.customfield_10010 = 'requestType' in over ? over.requestType : { requestType: { id: 'rt-vpn', name: 'VPN' } };
    return { fields, names: over.names ?? { customfield_10010: 'Request Type', assignee: 'Assignee' } };
  };

  it('R2-2a: the adapter keeps value, explicit null and unreadable apart', async () => {
    const jira = forgeJira();
    // R3 #7: the request type now comes from the Service Management request API (or a configured field), never from a guess among fields.
    const serve = (issue: unknown, request: { status: number; body: unknown } = { status: 200, body: { requestTypeId: 'rt-vpn' } }, issueStatus = 200) =>
      (jiraScript.handler = (path) => (path.includes('/servicedeskapi/request/') ? request : { status: issueStatus, body: issue }));
    serve(issueBody({ assignee: { accountId: 'acct-a' } }));
    expect(await jira.getCurrentFacts('HELP-1')).toEqual({ requestTypeId: 'rt-vpn', assignee: { kind: 'user', accountId: 'acct-a' } });
    serve(issueBody({ assignee: null }));
    expect((await jira.getCurrentFacts('HELP-1')).assignee).toEqual({ kind: 'none' }); // explicit null: Jira said nobody
    serve(issueBody({ omitAssignee: true })); // missing: unreadable, never null
    await expect(jira.getCurrentFacts('HELP-1')).rejects.toBeTruthy();
    serve(issueBody({ assignee: {} })); // an assignee object with no account ID: unreadable
    await expect(jira.getCurrentFacts('HELP-1')).rejects.toBeTruthy();
    serve(issueBody({ assignee: null }), { status: 404, body: {} }); // no readable request type: unreadable
    await expect(jira.getCurrentFacts('HELP-1')).rejects.toBeTruthy();
    serve(issueBody({ assignee: null }), { status: 200, body: {} });
    await expect(jira.getCurrentFacts('HELP-1')).rejects.toBeTruthy();
    serve({}, undefined, 500);
    await expect(jira.getCurrentFacts('HELP-1')).rejects.toBeTruthy();
    expect(() => readAssignee({})).toThrow();
  });

  it('R2-2b: one agent close reads the issue once and the service request once (R3 #7: two documented reads, no field guessing)', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    jiraScript.handler = (path) => (path.includes('/servicedeskapi/request/') ? { status: 200, body: { requestTypeId: 'rt-vpn' } } : { status: 200, body: issueBody({ assignee: { accountId: KESTREL } }) });
    const deps = { ...env.deps, jira: forgeJira() };
    // forgeJira's other methods are not reached by a Trusted close of a roster agent.
    const d = await decideTransition(deps, payload('HELP-41', KESTREL));
    expect(d.pass).toBe(true);
    expect(jiraScript.calls.filter((c) => c.includes('/rest/api/3/issue/'))).toHaveLength(1);
    expect(jiraScript.calls.filter((c) => c.includes('/servicedeskapi/request/'))).toHaveLength(1);
  });

  async function trusted() {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.jira.issues.set('HELP-41', issueFacts('HELP-41'));
    return env;
  }
  it('R2-2c: an unassignment in this very transition (explicit null) is a handoff: the close is refused, not passed', async () => {
    const env = await trusted();
    const p = { ...payload('HELP-41', KESTREL), modifiedFields: { assignee: null } };
    const d = await decideTransition(env.deps, p);
    expect(d.pass).toBe(false);
    expect(d.code).toBe('NEEDS_REVIEW');
  });
  it('R2-2d: an assignee in modifiedFields that cannot be read is Hold, never "nobody"', async () => {
    const env = await trusted();
    for (const bad of [{}, { accountId: '' }, 'x', 7]) {
      const d = await decideTransition(env.deps, { ...payload('HELP-41', KESTREL), modifiedFields: { assignee: bad } });
      expect(d.pass, JSON.stringify(bad)).toBe(false);
      expect(d.code).toBe('HOLD');
    }
  });
  it('R2-2e: through the real adapter, a response that lacks the assignee is Hold (it used to become null and pass)', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    jiraScript.handler = () => ({ status: 200, body: issueBody({ omitAssignee: true }) });
    const d = await decideTransition({ ...env.deps, jira: forgeJira() }, payload('HELP-41', KESTREL));
    expect(d.pass).toBe(false);
    expect(d.code).toBe('HOLD');
    // A person is never refused for a facts read.
    expect((await runValidator({ ...env.deps, jira: forgeJira() }, payload('HELP-41', MAYA))).result).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R1#3: a change is matched to its history entry by exact ID or not at all', () => {
  const entry = (id: string, created: number, from: string, to: string, fromId: string, toId: string, author: string) => ({ id, created, authorId: author, authorType: 'customer' as const, items: [{ field: 'status', from: fromId, to: toId, fromString: from, toString: to }] });

  it('R2-3a: matchEntry returns nothing when the payload ID is not in the history, even with an entry for the opposite move one second away', () => {
    const history = [entry('701', T0 + 1000, 'Done', 'In progress', '10', '3', PEOPLE.lin)];
    const ch = { changelogId: 'pv:x', at: T0, authorId: MAYA, items: [{ field: 'status', from: '3', to: '10', fromString: 'In progress', toString: 'Done' }], canonical: false };
    expect(matchEntry(ch, history, 'cl-unknown')).toBeNull();
    expect(matchEntry(ch, history, null)).toBeNull();
    expect(matchEntry(ch, history, '701')?.id).toBe('701');
  });

  it('R2-3b: a close whose entry is missing earns no credit and is queued; reconcile then writes the exact entry with the validator\'s row', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    env.clock.t = T0 + 500_000;
    expect((await runValidator(env.deps, payload('HELP-41', MAYA, '3', '10'))).result).toBe(true); // row 3 logged
    // Jira's history has the real entry under its own ID, and an opposite move nearby; the payload's ID matches neither.
    env.jira.changelogs.set('HELP-41', [
      entry('9001', T0 + 500_000, 'Ready for review', 'Done', '3', '10', MAYA),
      entry('9002', T0 + 501_000, 'Done', 'In progress', '10', '3', PEOPLE.leo),
    ]);
    await handleIssueEvent(env.deps, ev('HELP-41', MAYA, [status('Ready for review', 'Done', '3', '10')], T0 + 500_000, 'payload-id-not-in-history'));
    const closes = (await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41');
    expect(closes).toHaveLength(1);
    expect(closes[0]).toMatchObject({ decisionRow: 8 });
    expect((closes[0] as { changelogId: string }).changelogId.startsWith('pv:')).toBe(true);
    expect(await creditsFor(env, 'HELP-41')).toBe(0);
    expect((await env.store.decisionsFor('HELP-41'))[0]!.value.consumedBy).toBeUndefined(); // the decision was kept for the entry
    // Queued for reconcile: it settles the close from the entry.
    await runReconcile(env.deps);
    const after = (await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41');
    expect(after.some((e) => e.type === 'CLOSE' && e.changelogId === '9001' && e.decisionRow === 3)).toBe(true);
    expect(after.some((e) => e.type === 'CLOSE' && e.changelogId.startsWith('pv:'))).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R1#4: the panel binds the close it issued by identity, in either order with Jira\'s own event', () => {
  async function setup() {
    const env = await makeEnv();
    env.jira.actor = MAYA;
    env.jira.clock = () => env.clock.t;
    await loadEvents(env, proposalEvents());
    env.clock.t = T0 + 600_000;
    await env.store.logDecision({ issue: 'HELP-41', closer: MAYA, pass: true, code: 'PERSON', row: 3, text: '', at: env.clock.t });
    return env;
  }
  const doneEntry = (id: string, created: number, author: string) => ({ id, created, authorId: author, authorType: 'atlassian' as const, items: [status('Ready for review', 'Done', '3', '10')] });

  it('R2-4a: another close by the same reviewer inside the time window is not mistaken for the panel\'s close', async () => {
    const env = await setup();
    // An earlier, unrelated Done entry by the same reviewer with a later timestamp (clock skew, or a second tab).
    env.jira.changelogs.set('HELP-41', [doneEntry('old-1', env.clock.t + 30_000, MAYA)]);
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' });
    expect(r.ok).toBe(true);
    const mine = env.jira.changelogs.get('HELP-41')!.find((h) => h.id !== 'old-1')!;
    const closes = (await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41');
    expect(closes).toHaveLength(1);
    expect((closes[0] as { changelogId: string }).changelogId).toBe(mine.id);
    expect(await creditsFor(env, 'HELP-41')).toBe(1);
  });

  it('R2-4b: if the history shows two new closes by the reviewer, nothing is bound by guess (pending, no credit)', async () => {
    const env = await setup();
    const real = env.jira.transition.bind(env.jira);
    env.jira.transition = async (key, id, as) => {
      const out = await real(key, id, as);
      env.jira.changelogs.get(key)!.push(doneEntry('also-new', env.clock.t + 1000, MAYA)); // a second move appears in the same instant
      return out;
    };
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' });
    expect(r.ok).toBe(true);
    expect((await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41')).toHaveLength(0);
    expect(await creditsFor(env, 'HELP-41')).toBe(0);
  });

  it('R2-4c: panel first, then Jira\'s event: exactly one credit', async () => {
    const env = await setup();
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' });
    expect(r.ok).toBe(true);
    const entry = env.jira.changelogs.get('HELP-41')!.at(-1)!;
    await handleIssueEvent(env.deps, ev('HELP-41', MAYA, [status('Ready for review', 'Done', '3', '10')], env.clock.t, entry.id));
    expect(await creditsFor(env, 'HELP-41')).toBe(1);
    expect((await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41')).toHaveLength(1);
  });

  it('R2-4d: trigger first, then the panel: the confirmation is stamped when it is written (after the close), and earns exactly one credit', async () => {
    const env = await setup();
    const startedAt = env.clock.t;
    // Jira delivers its event for the close the instant the move lands, before the panel has read the history back.
    const real = env.jira.transition.bind(env.jira);
    env.jira.transition = async (key, id, as) => {
      const out = await real(key, id, as);
      const entry = env.jira.changelogs.get(key)!.at(-1)!;
      await handleIssueEvent(env.deps, ev(key, MAYA, [status('Ready for review', 'Done', '3', '10')], env.clock.t, entry.id));
      env.clock.t += 5000; // time passes before the panel's own write
      return out;
    };
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' });
    expect(r.ok).toBe(true);
    const events = await env.store.loadEvents();
    expect(events.filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41')).toHaveLength(1);
    const close = events.find((e) => e.type === 'CLOSE' && e.issue === 'HELP-41')!;
    const confirm = events.find((e) => e.type === 'APPROVE' && e.issue === 'HELP-41' && 'closeId' in e && e.closeId)!;
    expect(confirm).toBeTruthy();
    expect(confirm.at).toBeGreaterThan(startedAt); // not the time the panel action began
    expect(confirm.at).toBeGreaterThanOrEqual(close.at); // never before the close it confirms
    expect(await creditsFor(env, 'HELP-41')).toBe(1);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R1#5: reconcile treats an empty non-final page as an error and never leaves a cell more open', () => {
  it('R2-5a: an empty page that is not marked last is an error; an empty last page is a complete empty history', async () => {
    const jira = forgeJira();
    jiraScript.handler = () => ({ status: 200, body: { values: [], isLast: false } });
    await expect(jira.getChangelog('HELP-1')).rejects.toBeTruthy();
    jiraScript.handler = () => ({ status: 200, body: { values: [] } }); // no isLast, no total
    await expect(jira.getChangelog('HELP-1')).rejects.toBeTruthy();
    jiraScript.handler = () => ({ status: 200, body: { values: [], isLast: true } });
    expect(await jira.getChangelog('HELP-1')).toEqual([]);
    jiraScript.handler = (path) => {
      const startAt = Number(new URLSearchParams(path.split('?')[1] ?? '').get('startAt') ?? 0);
      return startAt === 0 ? { status: 200, body: { values: [{ id: '1', created: new Date(T0).toISOString(), items: [] }], isLast: false } } : { status: 200, body: { values: [], isLast: false } };
    };
    await expect(jira.getChangelog('HELP-1')).rejects.toBeTruthy(); // the second page is empty and not final: the first page is not trusted alone
  });

  it('R2-5b: a failed history read holds the cell it concerns (it was not held before) until a read succeeds', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const cell = `${KESTREL}|${KESTREL}@d1|vpn`;
    const before = (await env.kv.get<{ cells: Record<string, { status: string }> }>(K.gate))!;
    expect(before.cells[cell]?.status).toBe('TRUSTED');
    env.jira.failChangelog = true;
    const r = await runReconcile(env.deps);
    expect(r.complete).toBe(false);
    const held = (await env.kv.get<{ holds: Record<string, { issue: string; reason: string }> }>(K.gate))!;
    expect(held.holds[cell]?.reason).toBe('HISTORY_UNREADABLE');
    expect((await decideTransition(env.deps, payload('HELP-41', KESTREL))).code).toBe('HOLD');
    // A later read that succeeds in full clears it.
    env.jira.failChangelog = false;
    const ok = await runReconcile(env.deps);
    expect(ok.complete).toBe(true);
    const after = (await env.kv.get<{ cells: Record<string, { status: string }>; holds: Record<string, unknown> }>(K.gate))!;
    expect(after.holds[cell]).toBeUndefined();
    expect(after.cells[cell]?.status).toBe('TRUSTED');
    env.jira.issues.set('HELP-41', issueFacts('HELP-41'));
    expect((await decideTransition(env.deps, payload('HELP-41', KESTREL))).pass).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R1#8: ordinary closes are recorded, not skipped', () => {
  const histEntry = (id: string, at: number, who: string, type: 'atlassian' | 'app' = 'atlassian') => ({ id, created: at, authorId: who, authorType: type, items: [status('In progress', 'Done', '3', '10')] });

  it('R2-6a: a person closing an unbound ticket is recorded with the validator\'s row and consumes the decision', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.clock.t = T0 + 700_000;
    expect((await runValidator(env.deps, payload('HELP-77', MAYA, '3', '10'))).result).toBe(true);
    env.jira.changelogs.set('HELP-77', [histEntry('5001', T0 + 700_000, MAYA)]);
    const out = await handleIssueEvent(env.deps, ev('HELP-77', MAYA, [status('In progress', 'Done', '3', '10')], T0 + 700_000, '5001'));
    expect(out.appended).toBe(1);
    const c = (await env.store.loadEvents()).find((e) => e.type === 'CLOSE' && e.issue === 'HELP-77');
    expect(c).toMatchObject({ closer: MAYA, decisionRow: 3, changelogId: '5001' });
    expect((await env.store.decisionsFor('HELP-77'))[0]!.value.consumedBy).toBe('5001');
    expect(await env.store.listBypass()).toHaveLength(0); // an ordinary ticket in a project the validator may not cover is not a bypass
  });

  it('R2-6b: an automation close is recorded with row 2', async () => {
    const env = await makeEnv(demoStoredConfig({ allowlist: ['acct-bot'] }));
    await loadEvents(env, earnedEvents());
    env.clock.t = T0 + 700_000;
    env.jira.users.set('acct-bot', { accountType: 'app', displayName: 'Rule' });
    await runValidator(env.deps, payload('HELP-78', 'acct-bot', '3', '10'));
    env.jira.changelogs.set('HELP-78', [histEntry('5002', T0 + 700_000, 'acct-bot', 'app')]);
    await handleIssueEvent(env.deps, ev('HELP-78', 'acct-bot', [status('In progress', 'Done', '3', '10')], T0 + 700_000, '5002'));
    expect((await env.store.loadEvents()).find((e) => e.type === 'CLOSE' && e.issue === 'HELP-78')).toMatchObject({ closer: 'acct-bot', decisionRow: 2 });
  });

  it('R2-6c: an unknown app account closing an unbound ticket is discovered', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.jira.users.set('acct-newbot', { accountType: 'app', displayName: 'New bot' });
    env.jira.changelogs.set('HELP-79', [histEntry('5003', T0 + 800_000, 'acct-newbot', 'app')]);
    await handleIssueEvent(env.deps, ev('HELP-79', 'acct-newbot', [status('In progress', 'Done', '3', '10')], T0 + 800_000, '5003'));
    expect((await env.store.readState(env.clock.t)).state.roster.map((a) => a.id)).toContain('acct-newbot');
  });

  it('R2-6d: a move into Done with no decision is a bypass on a path-probe ticket, and only there among unbound tickets', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    expect((await adminAction(env.deps, { accountId: PEOPLE.nora }, { op: 'armPathProbe', path: 'Native Jira transition', issue: 'HELP-90' })).ok).toBe(true);
    env.jira.changelogs.set('HELP-90', [histEntry('5004', env.clock.t + 10, PEOPLE.nora)]);
    env.jira.changelogs.set('HELP-91', [histEntry('5005', env.clock.t + 10, PEOPLE.nora)]);
    await handleIssueEvent(env.deps, ev('HELP-91', PEOPLE.nora, [status('In progress', 'Done', '3', '10')], env.clock.t + 10, '5005'));
    expect(await env.store.listBypass()).toHaveLength(0);
    await handleIssueEvent(env.deps, ev('HELP-90', PEOPLE.nora, [status('In progress', 'Done', '3', '10')], env.clock.t + 10, '5004'));
    expect((await env.store.listBypass()).map((b) => b.issue)).toEqual(['HELP-90']);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R1#10: every admin write needs ADMINISTER from Jira, as this user, on this call', () => {
  it('R2-7a: an account on the app\'s admin list without ADMINISTER cannot write (and is shown as not an admin)', async () => {
    const env = await makeEnv(); // Nora is on the admin list
    env.jira.admins.delete(PEOPLE.nora); // Jira no longer says she holds ADMINISTER
    const nora = { accountId: PEOPLE.nora };
    for (const req of [
      { op: 'addGranter', accountId: 'acct-x1' },
      { op: 'addAllowlist', accountId: 'acct-bot' },
      { op: 'setStatusNames', ready: 'Ready for review', done: 'Done' },
      { op: 'storageSelfTest' },
      { op: 'reconcileNow' },
      { op: 'resetDemo' },
    ] as const) {
      const r = await adminAction(env.deps, nora, req as never);
      expect(r.ok, req.op).toBe(false);
    }
    expect((await env.store.getConfig()).granters).not.toContain('acct-x1');
    expect((await adminView(env.deps, nora)).isAdmin).toBe(false);
  });

  it('R2-7b: ADMINISTER alone does not make someone an app admin once the list exists', async () => {
    const env = await makeEnv();
    env.jira.admins.add('acct-other-jira-admin');
    const r = await adminAction(env.deps, { accountId: 'acct-other-jira-admin', extension: { type: 'jira:adminPage' } }, { op: 'addGranter', accountId: 'acct-x1' });
    expect(r.ok).toBe(false);
  });

  it('R2-7c: both together work', async () => {
    const env = await makeEnv();
    expect((await adminAction(env.deps, { accountId: PEOPLE.nora }, { op: 'addGranter', accountId: 'acct-x1' })).ok).toBe(true);
    expect((await adminView(env.deps, { accountId: PEOPLE.nora })).isAdmin).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R1#11: a path counts only for a decision on its own ticket with the outcome its probe expects', () => {
  const NATIVE = 'Native Jira transition';
  const REST = 'REST transition as the actor';
  const nora = { accountId: PEOPLE.nora };
  const resultOf = async (env: Env, path: string) => (await adminView(env.deps, nora)).setup.paths.find((p) => p.path === path)?.result;

  it('R2-8a: a refusal on the armed ticket from someone else verifies nothing', async () => {
    const env = await makeEnv();
    await adminAction(env.deps, nora, { op: 'armPathProbe', path: NATIVE, issue: 'HELP-90' });
    await env.store.logDecision({ issue: 'HELP-90', closer: KESTREL, pass: false, code: 'NOT_WORKER', row: 4, text: 'x', at: env.clock.t + 10 });
    expect(await resultOf(env, NATIVE)).toBe('unexpected decision');
    // A person's PASS from the expected closer does verify it.
    await env.store.logDecision({ issue: 'HELP-90', closer: PEOPLE.nora, pass: true, code: 'PERSON', row: 3, text: 'x', at: env.clock.t + 20 });
    expect(await resultOf(env, NATIVE)).toBe('validator ran');
  });

  it('R2-8b: a decision on another path\'s ticket verifies nothing for this path', async () => {
    const env = await makeEnv();
    await adminAction(env.deps, nora, { op: 'armPathProbe', path: NATIVE, issue: 'HELP-90' });
    await adminAction(env.deps, nora, { op: 'armPathProbe', path: REST, issue: 'HELP-91' });
    await env.store.logDecision({ issue: 'HELP-91', closer: KESTREL, pass: false, code: 'NOT_WORKER', row: 4, text: 'x', at: env.clock.t + 10 });
    expect(await resultOf(env, REST)).toBe('validator ran');
    expect(await resultOf(env, NATIVE)).toBe('waiting for the move');
  });

  it('R2-8c: a decision from before the probe was armed verifies nothing', async () => {
    const env = await makeEnv();
    await env.store.logDecision({ issue: 'HELP-90', closer: PEOPLE.nora, pass: true, code: 'PERSON', row: 3, text: 'x', at: env.clock.t - 5000 });
    await adminAction(env.deps, nora, { op: 'armPathProbe', path: NATIVE, issue: 'HELP-90' });
    expect(await resultOf(env, NATIVE)).toBe('waiting for the move');
  });

  it('R2-8d: the REST path expects the scripted agent to be refused on a ticket it never worked; a person\'s pass there is not that result', async () => {
    const env = await makeEnv();
    await adminAction(env.deps, nora, { op: 'armPathProbe', path: REST, issue: 'HELP-92' });
    expect((await env.store.getConfig()).pathProbes[REST]!.expect).toEqual({ closer: KESTREL, pass: false, row: 4 });
    await env.store.logDecision({ issue: 'HELP-92', closer: PEOPLE.nora, pass: true, code: 'PERSON', row: 3, text: 'x', at: env.clock.t + 10 });
    expect(await resultOf(env, REST)).toBe('unexpected decision');
    await env.store.logDecision({ issue: 'HELP-92', closer: KESTREL, pass: false, code: 'NOT_WORKER', row: 4, text: 'x', at: env.clock.t + 20 });
    expect(await resultOf(env, REST)).toBe('validator ran');
  });
});

// ------------------------------------------------------------------------------------------------
describe('R1#13: release wipes the account; the setup check lists rule actors that are not allowlisted', () => {
  async function partnerActs() {
    const env = await makeEnv();
    env.jira.users.set('acct-partner', { accountType: 'app', displayName: 'Partner agent' });
    env.jira.issues.set('HELP-50', issueFacts('HELP-50', { reporterId: PEOPLE.lin, requestTypeId: 'rt-sw', statusName: 'In progress' }));
    await handleIssueEvent(env.deps, ev('HELP-50', 'acct-partner', [status('Waiting for support', 'In progress')], T0 + 1000));
    await handleIssueEvent(env.deps, ev('HELP-50', 'acct-partner', [status('In progress', 'Ready for review', '2', '3')], T0 + 2000));
    // The partner also has a close, a version declaration and a grant on record.
    await loadEvents(env, [
      { id: `${String(T0 + 3000).padStart(14, '0')}-t-1`, at: T0 + 3000, type: 'VERSION_DECLARED', agentId: 'acct-partner', version: 'v9', by: PEOPLE.nora, source: 'LIVE' },
      { id: `${String(T0 + 4000).padStart(14, '0')}-t-2`, at: T0 + 4000, type: 'GRANT', by: MAYA, agentId: 'acct-partner', deploymentId: 'acct-partner@d1', ticketTypeId: 'software', source: 'LIVE' },
    ] as never);
    return env;
  }

  it('R2-9a: releasing a discovered account removes every event that names it or its tickets, so registering it again starts from zero', async () => {
    const env = await partnerActs();
    expect((await env.store.loadEvents()).some((e) => JSON.stringify(e).includes('acct-partner'))).toBe(true);
    const nora = { accountId: PEOPLE.nora };
    expect((await adminAction(env.deps, nora, { op: 'releaseDiscoveredApp', accountId: 'acct-partner' })).ok).toBe(true);
    const left = (await env.store.loadEvents()).filter((e) => JSON.stringify(e).includes('acct-partner') || ('issue' in e && e.issue === 'HELP-50'));
    expect(left).toEqual([]);
    expect(await env.kv.get(K.binding('HELP-50'))).toBeUndefined();
    // Register it again (after taking it off the allowlist): it starts with no history, no binding, no credit and no grant.
    await adminAction(env.deps, nora, { op: 'removeAllowlist', accountId: 'acct-partner' });
    expect((await adminAction(env.deps, nora, { op: 'addAgent', accountId: 'acct-partner', displayName: 'Partner agent', version: 'undeclared' })).ok).toBe(true);
    const st = (await env.store.readState(env.clock.t)).state;
    expect(st.grants.filter((g) => g.agentId === 'acct-partner')).toHaveLength(0);
    expect(st.bindings['HELP-50']).toBeUndefined();
    expect(Object.values(st.cells).filter((c) => c.agentId === 'acct-partner').every((c) => c.status === 'NEEDS_REVIEW' && c.streak === 0)).toBe(true);
  });

  it('R2-9b: rule actors must be listed, and each must be on the allowlist before its rule runs', async () => {
    const env = await makeEnv();
    const nora = { accountId: PEOPLE.nora };
    const item = async () => (await adminView(env.deps, nora)).setup.items.find((i) => /rule actor/i.test(i.text))!;
    expect((await item()).ok).toBe(false); // not listed yet
    expect((await adminAction(env.deps, nora, { op: 'declareRuleActors', accountIds: ['acct-rule'] })).ok).toBe(true);
    const named = await item();
    expect(named.ok).toBe(false);
    expect(named.text).toContain('acct-rule');
    expect((await adminAction(env.deps, nora, { op: 'addAllowlist', accountId: 'acct-rule' })).ok).toBe(true);
    expect((await item()).ok).toBe(true);
  });
});

void vi;
