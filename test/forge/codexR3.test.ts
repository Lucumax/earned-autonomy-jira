// Regression tests for Codex review R3 of the Forge layer (docs/reviews/CODEX_FORGE_R3.md), brief C2_FIX3.
// Each test was written to fail on commit 54f8e7f (the code R3 reviewed plus the brief) and pass after the fix;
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

const kvsSim = vi.hoisted(() => ({
  plain: new Map<string, unknown>(),
  ents: new Map<string, unknown>(),
  refusal: { code: 'CONDITION_FAILED', status: 400 } as { code?: string; status?: number },
  /** Every transaction attempted: its operations and whether it was refused. */
  attempts: [] as Array<{ refused: boolean; ops: Array<{ key: string; value?: unknown; entity: boolean }> }>,
  reset() {
    this.plain.clear();
    this.ents.clear();
    this.refusal = { code: 'CONDITION_FAILED', status: 400 };
    this.attempts = [];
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
      let refused = false;
      for (const o of this.ops) {
        if (o.entity?.conditions && !holds(kvsSim.ents.get(`${o.entity.entityName}/${o.key}`) as Record<string, unknown> | undefined, o.entity.conditions)) refused = true;
      }
      kvsSim.attempts.push({ refused, ops: this.ops.map((o) => ({ key: o.key, value: o.value, entity: Boolean(o.entity) })) });
      if (refused) throw Object.assign(new Error('storage error'), { code: kvsSim.refusal.code, responseDetails: { status: kvsSim.refusal.status } });
      for (const o of this.ops) {
        if (o.del) kvsSim.plain.delete(o.key);
        else if (o.entity) kvsSim.ents.set(`${o.entity.entityName}/${o.key}`, JSON.parse(JSON.stringify(o.value)));
        else kvsSim.plain.set(o.key, JSON.parse(JSON.stringify(o.value)));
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
import { forgeKv } from '../../src/forge/kv';
import { forgeJira } from '../../src/forge/jira';
import { K } from '../../src/forge/store';
import { decideTransition, resetValidatorCache } from '../../src/forge/validator';
import { handleIssueEvent } from '../../src/forge/triggers';
import { runReconcile } from '../../src/forge/reconcile';
import { panelAction } from '../../src/forge/resolvers';
import { adminAction, adminView } from '../../src/forge/admin';
import { KESTREL, MAYA, T0, earnedEvents, loadEvents, makeEnv, payload, type Env } from './helpers';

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
const nora = { accountId: PEOPLE.nora };

beforeEach(() => {
  jiraScript.calls = [];
  jiraScript.handler = () => ({ status: 404, body: {} });
  kvsSim.reset();
  resetValidatorCache();
});

// ------------------------------------------------------------------------------------------------
describe('R3-1: the storage self-test names what it saw, and only a documented condition code is green', () => {
  it('R3-1a: the stale attempt writes a distinct sentinel and leaves both records exactly as they were', async () => {
    await forgeKv().selfTest();
    const stale = kvsSim.attempts.filter((a) => a.refused).at(-1)!;
    expect(stale).toBeTruthy();
    const plain = stale.ops.find((o) => !o.entity)!.value as { seq: number };
    const ent = stale.ops.find((o) => o.entity)!.value as { seq: number };
    const earlier = kvsSim.attempts.filter((a) => a !== stale).flatMap((a) => a.ops.map((o) => (o.value as { seq: number }).seq));
    expect(plain.seq).toBe(ent.seq);
    expect(earlier).not.toContain(plain.seq); // not a value any earlier write used
    expect(plain.seq).toBeGreaterThanOrEqual(1_000_000_000); // far outside the counter the test steps through
    expect(kvsSim.plain.get('st#selftest')).not.toEqual(stale.ops.find((o) => !o.entity)!.value);
    expect(kvsSim.ents.get('ledger-head/selftest')).not.toEqual(stale.ops.find((o) => o.entity)!.value);
  });

  it('R3-1b: a refusal whose code no Forge page names is AMBER (not green), with the observed code and status recorded', async () => {
    const r = await forgeKv().selfTest();
    expect(r.ok).toBe(false);
    expect(r.status).toBe('AMBER');
    expect(r.conflictCode).toBe('CONDITION_FAILED');
    expect(r.observedStatus).toBe(400);
    expect(r.detail).toContain('CONDITION_FAILED');
    expect(r.detail).toMatch(/no Forge page names/i);
  });

  it('R3-1c: any documented non-condition code, or a non-4xx status, is FAIL and is recorded verbatim', async () => {
    for (const refusal of [
      { code: 'RATE_LIMIT_EXCEEDED', status: 429 },
      { code: 'INVALID_KEY', status: 400 },
      { code: 'KEY_TOO_LONG', status: 400 },
      { code: 'MAX_SIZE', status: 400 },
      { code: 'QUERY_WHERE_INVALID', status: 400 },
      { code: 'TOO_MANY_REQUESTS', status: 400 },
      { code: 'WHATEVER', status: 500 },
      { code: undefined, status: undefined },
    ]) {
      kvsSim.reset();
      kvsSim.refusal = refusal;
      const r = await forgeKv().selfTest();
      expect(r.status, JSON.stringify(refusal)).toBe('FAIL');
      expect(r.ok).toBe(false);
      if (refusal.code) expect(r.detail).toContain(refusal.code);
    }
  });

  const amberKv = (env: Env, code = 'CONDITION_FAILED') => {
    env.kv.selfTest = async () => ({ ok: false, status: 'AMBER' as const, mixedTransaction: true, conditionBlocksStaleWrite: false, conflictCode: code, observedStatus: 400, detail: `The stale write was refused with code ${code} (HTTP 400); no Forge page names a failed-condition code.` });
  };
  const storageItem = async (env: Env) => (await adminView(env.deps, nora)).setup.items.find((i) => /storage self-test/i.test(i.text))!;

  it('R3-1d: AMBER keeps the setup check red until an admin confirms that exact code; the confirmation records who and when', async () => {
    const env = await makeEnv();
    amberKv(env);
    expect((await adminAction(env.deps, nora, { op: 'storageSelfTest' })).ok).toBe(false);
    expect((await storageItem(env)).ok).toBe(false);
    expect((await storageItem(env)).text).toContain('CONDITION_FAILED');
    // A different code, an outsider and a missing code confirm nothing.
    expect((await adminAction(env.deps, nora, { op: 'confirmConditionCode', code: 'OTHER' })).ok).toBe(false);
    expect((await adminAction(env.deps, { accountId: 'acct-outsider' }, { op: 'confirmConditionCode', code: 'CONDITION_FAILED' })).ok).toBe(false);
    expect((await storageItem(env)).ok).toBe(false);
    env.clock.t += 5000;
    expect((await adminAction(env.deps, nora, { op: 'confirmConditionCode', code: 'CONDITION_FAILED' })).ok).toBe(true);
    expect((await storageItem(env)).ok).toBe(true);
    const cfg = await env.store.getConfig();
    expect(cfg.storageConfirm).toMatchObject({ code: 'CONDITION_FAILED', by: PEOPLE.nora, at: env.clock.t });
    // Running the test again is a new run: the old confirmation does not carry over.
    await adminAction(env.deps, nora, { op: 'storageSelfTest' });
    expect((await storageItem(env)).ok).toBe(false);
  });

  it('R3-1e: a FAIL cannot be confirmed away, and a different code on a later run is not covered by the old confirmation', async () => {
    const env = await makeEnv();
    env.kv.selfTest = async () => ({ ok: false, status: 'FAIL' as const, mixedTransaction: true, conditionBlocksStaleWrite: false, conflictCode: 'RATE_LIMIT_EXCEEDED', observedStatus: 429, detail: 'x' });
    await adminAction(env.deps, nora, { op: 'storageSelfTest' });
    expect((await adminAction(env.deps, nora, { op: 'confirmConditionCode', code: 'RATE_LIMIT_EXCEEDED' })).ok).toBe(false);
    expect((await storageItem(env)).ok).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R3-2: a grant applies only while the current assignee IS that agent', () => {
  async function trusted() {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    return env;
  }
  it('R3-2a: a ticket that was assigned to the agent and is now unassigned does not close on the grant', async () => {
    const env = await trusted();
    env.jira.issues.set('HELP-41', issueFacts('HELP-41', { assigneeId: null }));
    const d = await decideTransition(env.deps, payload('HELP-41', KESTREL));
    expect(d.pass).toBe(false);
    expect(d.code).toBe('NEEDS_REVIEW');
  });
  it('R3-2b: assigned to a different person: refused (control); assigned to the agent: passes (control)', async () => {
    const env = await trusted();
    env.jira.issues.set('HELP-41', issueFacts('HELP-41', { assigneeId: PEOPLE.leo }));
    expect((await decideTransition(env.deps, payload('HELP-41', KESTREL))).pass).toBe(false);
    env.jira.issues.set('HELP-41', issueFacts('HELP-41'));
    expect((await decideTransition(env.deps, payload('HELP-41', KESTREL))).pass).toBe(true);
  });
  it('R3-2c: the closing transition itself assigning the agent passes; clearing the assignee does not', async () => {
    const env = await trusted();
    env.jira.issues.set('HELP-41', issueFacts('HELP-41', { assigneeId: null }));
    const assignsAgent = { ...payload('HELP-41', KESTREL), modifiedFields: { assignee: { accountId: KESTREL } } };
    expect((await decideTransition(env.deps, assignsAgent)).pass).toBe(true);
    env.jira.issues.set('HELP-41', issueFacts('HELP-41'));
    const clears = { ...payload('HELP-41', KESTREL), modifiedFields: { assignee: null } };
    expect((await decideTransition(env.deps, clears)).pass).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R3-3: approve-to-close earns no automatic credit unless the close is provably the one new entry', () => {
  async function setup() {
    const env = await makeEnv();
    env.jira.actor = MAYA;
    env.jira.clock = () => env.clock.t;
    await loadEvents(env, proposalEvents());
    env.clock.t = T0 + 600_000;
    await env.store.logDecision({ issue: 'HELP-41', closer: MAYA, pass: true, code: 'PERSON', row: 3, text: '', at: env.clock.t });
    return env;
  }
  const doneEntry = (id: string, created: number, author: string, from = 'Ready for review', fromId = '3') => ({ id, created, authorId: author, authorType: 'atlassian' as const, items: [status(from, 'Done', fromId, '10')] });

  it('R3-3a: a native close by the same reviewer lands just before the panel\'s move, which then runs Done to Done: no credit by the panel', async () => {
    const env = await setup();
    const native = doneEntry('nat-1', env.clock.t - 500, MAYA);
    env.jira.transition = async (key) => {
      env.jira.changelogs.set(key, [...(env.jira.changelogs.get(key) ?? []), native, doneEntry('dd-1', env.clock.t, MAYA, 'Done', '10')]);
      return { ok: true, status: 204, message: '' };
    };
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' });
    expect(r.ok).toBe(true);
    expect(await creditsFor(env, 'HELP-41')).toBe(0);
    expect((await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41' && 'approvalId' in e && e.approvalId)).toHaveLength(0);
    // The fall-back works: Jira's own event records the native close; the reviewer then confirms it explicitly, once.
    await handleIssueEvent(env.deps, ev('HELP-41', MAYA, [status('Ready for review', 'Done', '3', '10')], native.created, 'nat-1'));
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'countAsApproval', issueKey: 'HELP-41' })).ok).toBe(true);
    expect(await creditsFor(env, 'HELP-41')).toBe(1);
  });

  it('R3-3b: the only new entry predates the panel\'s own move (Jira recorded nothing for it): not bound, no credit', async () => {
    const env = await setup();
    env.jira.transition = async (key) => {
      env.jira.changelogs.set(key, [...(env.jira.changelogs.get(key) ?? []), doneEntry('nat-2', env.clock.t - 500, MAYA)]);
      return { ok: true, status: 204, message: '' };
    };
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' })).ok).toBe(true);
    expect(await creditsFor(env, 'HELP-41')).toBe(0);
    expect((await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41')).toHaveLength(0);
  });

  it('R3-3c: any other new entry beside the close (another person\'s change) means it is not provably the one: no credit', async () => {
    const env = await setup();
    const real = env.jira.transition.bind(env.jira);
    env.jira.transition = async (key, id, as) => {
      const out = await real(key, id, as);
      env.jira.changelogs.get(key)!.push({ id: 'other-1', created: env.clock.t, authorId: PEOPLE.leo, authorType: 'atlassian', items: [{ field: 'labels', from: null, to: null, fromString: '', toString: 'x' }] });
      return out;
    };
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' })).ok).toBe(true);
    expect(await creditsFor(env, 'HELP-41')).toBe(0);
  });

  it('R3-3d: control: exactly one new entry, by the reviewer, into Done, made at or after the move began: one credit', async () => {
    const env = await setup();
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' })).ok).toBe(true);
    expect(await creditsFor(env, 'HELP-41')).toBe(1);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R3-4: the bulk path is verified only by a refusal of the scripted agent', () => {
  const BULK = 'Bulk transition';
  it('R3-4a: the bulk probe expects the scripted agent to be refused on that ticket; a person\'s pass there verifies nothing', async () => {
    const env = await makeEnv();
    expect((await adminAction(env.deps, nora, { op: 'armPathProbe', path: BULK, issue: 'HELP-93' })).ok).toBe(true);
    expect((await env.store.getConfig()).pathProbes[BULK]!.expect).toEqual({ closer: KESTREL, pass: false, row: 4 });
    const result = async () => (await adminView(env.deps, nora)).setup.paths.find((p) => p.path === BULK)!.result;
    await env.store.logDecision({ issue: 'HELP-93', closer: PEOPLE.nora, pass: true, code: 'PERSON', row: 3, text: 'x', at: env.clock.t + 10 });
    expect(await result()).toBe('unexpected decision');
    await env.store.logDecision({ issue: 'HELP-93', closer: KESTREL, pass: false, code: 'NOT_WORKER', row: 4, text: 'x', at: env.clock.t + 20 });
    expect(await result()).toBe('validator ran');
  });
  it('R3-4b: with no scripted agent the bulk path cannot be armed at all (a pass would verify nothing)', async () => {
    const env = await makeEnv();
    const cfg = await env.store.getConfig();
    await env.store.saveConfig({ ...cfg, scriptedActors: [] });
    const r = await adminAction(env.deps, nora, { op: 'armPathProbe', path: BULK, issue: 'HELP-93' });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/scripted/i);
  });
  it('R3-4c: a bulk probe armed earlier with a pass expectation is not trusted', async () => {
    const env = await makeEnv();
    const cfg = await env.store.getConfig();
    await env.store.saveConfig({ ...cfg, pathProbes: { [BULK]: { issue: 'HELP-93', armedAt: env.clock.t, armedBy: PEOPLE.nora, expect: { closer: PEOPLE.nora, pass: true, row: 3 } } } });
    await env.store.logDecision({ issue: 'HELP-93', closer: PEOPLE.nora, pass: true, code: 'PERSON', row: 3, text: 'x', at: env.clock.t + 10 });
    expect((await adminView(env.deps, nora)).setup.paths.find((p) => p.path === BULK)!.result).not.toBe('validator ran');
  });
});

// ------------------------------------------------------------------------------------------------
describe('R3-5: isLast false always means more pages', () => {
  it('R3-5a: a page that says isLast false is followed whatever total says', async () => {
    const entry = (id: string) => ({ id, created: new Date(T0).toISOString(), items: [] });
    jiraScript.handler = (path) => {
      const startAt = Number(new URLSearchParams(path.split('?')[1] ?? '').get('startAt') ?? 0);
      return startAt === 0 ? { status: 200, body: { values: [entry('1')], isLast: false, total: 1 } } : { status: 200, body: { values: [entry('2')], isLast: true, total: 1 } };
    };
    expect((await forgeJira().getChangelog('HELP-1')).map((e) => e.id)).toEqual(['1', '2']);
  });
  it('R3-5b: total is still used when the page does not say isLast at all', async () => {
    jiraScript.handler = () => ({ status: 200, body: { values: [{ id: '1', created: new Date(T0).toISOString(), items: [] }], total: 1 } });
    expect(await forgeJira().getChangelog('HELP-1')).toHaveLength(1);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R3-6: a close with no exact changelog ID is a bypass candidate; reconcile resolves it, and visits probe and unbound tickets', () => {
  const entry = (id: string, at: number, who: string, type: 'atlassian' | 'app' = 'atlassian') => ({ id, created: at, authorId: who, authorType: type, items: [status('In progress', 'Done', '3', '10')] });
  const PATH = 'Native Jira transition';
  const doneItems = [status('In progress', 'Done', '3', '10')];

  it('R3-6a: an armed probe ticket whose close has no exact entry is logged as a bypass candidate; reconcile settles it from the entry', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    expect((await adminAction(env.deps, nora, { op: 'armPathProbe', path: PATH, issue: 'HELP-90' })).ok).toBe(true);
    env.clock.t += 1000;
    await env.store.logDecision({ issue: 'HELP-90', closer: PEOPLE.nora, pass: true, code: 'PERSON', row: 3, text: 'x', at: env.clock.t });
    env.jira.changelogs.set('HELP-90', [entry('6001', env.clock.t, PEOPLE.nora)]);
    await handleIssueEvent(env.deps, ev('HELP-90', PEOPLE.nora, doneItems, env.clock.t, 'not-in-history'));
    expect((await env.store.listBypass()).map((b) => b.issue)).toEqual(['HELP-90']); // candidate, until the entry is read
    const r = await runReconcile(env.deps);
    expect(r.complete).toBe(true);
    const closes = (await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-90');
    expect(closes).toHaveLength(1);
    expect(closes[0]).toMatchObject({ changelogId: '6001', decisionRow: 3 });
    expect(await env.store.listBypass()).toHaveLength(0);
  });

  it('R3-6b: reconcile alone visits an armed probe ticket that the trigger never reported, and logs the bypass it finds', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    await adminAction(env.deps, nora, { op: 'armPathProbe', path: PATH, issue: 'HELP-90' });
    env.jira.changelogs.set('HELP-90', [entry('6002', env.clock.t + 10, PEOPLE.nora)]);
    await runReconcile(env.deps);
    expect((await env.store.listBypass()).map((b) => b.issue)).toEqual(['HELP-90']);
    expect((await adminView(env.deps, nora)).setup.paths.find((p) => p.path === PATH)!.result).toBe('got past the validator');
  });

  it('R3-6c: a provisional close on an UNBOUND ticket is resolved by reconcile (the exact entry replaces it), with no bypass', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.clock.t = T0 + 700_000;
    await env.store.logDecision({ issue: 'HELP-77', closer: MAYA, pass: true, code: 'PERSON', row: 3, text: 'x', at: env.clock.t });
    env.jira.changelogs.set('HELP-77', [entry('6003', env.clock.t, MAYA)]);
    await handleIssueEvent(env.deps, ev('HELP-77', MAYA, doneItems, env.clock.t, 'not-in-history'));
    expect((await env.store.loadEvents()).some((e) => e.type === 'CLOSE' && e.issue === 'HELP-77' && e.changelogId.startsWith('pv:'))).toBe(true);
    await runReconcile(env.deps);
    const closes = (await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-77');
    expect(closes.map((c) => (c as { changelogId: string }).changelogId)).toEqual(['6003']);
    expect(closes[0]).toMatchObject({ decisionRow: 3 });
    expect(await env.store.listBypass()).toHaveLength(0);
  });

  it('R3-6d: a bound agent\'s close with no exact entry is a bypass candidate, and reconcile clears it once the entry shows the validator passed it', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.jira.issues.set('HELP-41', issueFacts('HELP-41'));
    env.clock.t = T0 + 700_000;
    expect((await decideTransition(env.deps, payload('HELP-41', KESTREL, '3', '10'))).pass).toBe(true);
    env.jira.changelogs.set('HELP-41', [entry('6004', env.clock.t, KESTREL, 'app')]);
    await handleIssueEvent(env.deps, ev('HELP-41', KESTREL, doneItems, env.clock.t, 'not-in-history'));
    expect((await env.store.listBypass()).map((b) => b.issue)).toEqual(['HELP-41']);
    await runReconcile(env.deps);
    expect((await env.store.loadEvents()).some((e) => e.type === 'CLOSE' && e.issue === 'HELP-41' && e.changelogId === '6004' && e.decisionRow === 5)).toBe(true);
    expect(await env.store.listBypass()).toHaveLength(0);
  });

  it('R3-6e: an ordinary unbound ticket that is not a probe is not a bypass candidate (control)', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.jira.changelogs.set('HELP-77', [entry('6005', env.clock.t, MAYA)]);
    await handleIssueEvent(env.deps, ev('HELP-77', MAYA, doneItems, env.clock.t, 'not-in-history'));
    expect(await env.store.listBypass()).toHaveLength(0);
  });

  it('R3-6f: a probe ticket that does not exist (404) does not block reconcile for ever', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    await adminAction(env.deps, nora, { op: 'armPathProbe', path: PATH, issue: 'HELP-99' });
    env.jira.getChangelog = async (key: string) => {
      if (key === 'HELP-99') throw Object.assign(new Error('Jira read failed (changelog, HTTP 404)'), { status: 404 });
      return [];
    };
    expect((await runReconcile(env.deps)).complete).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------
describe('R3-7: the request type is read only from the documented sources', () => {
  async function trustedReal(fieldId: string | null = null) {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    if (fieldId) {
      await env.store.saveConfig({ ...(await env.store.getConfig()), requestTypeFieldId: fieldId });
      await env.store.rebuild(env.clock.t, []);
    }
    return { env, deps: { ...env.deps, jira: forgeJira() } };
  }
  const serve = (issue: unknown, request: { status: number; body: unknown } = { status: 404, body: {} }, issueStatus = 200) => {
    jiraScript.handler = (path) => (path.includes('/servicedeskapi/request/') ? request : { status: issueStatus, body: issue });
  };
  const assignedKestrel = { accountId: KESTREL };

  it('R3-7a: an unrelated field shaped like requestType.id cannot stand in for an unreadable request type', async () => {
    const { deps } = await trustedReal();
    serve({ fields: { assignee: assignedKestrel, customfield_9999: { requestType: { id: 'rt-vpn' } } } }, { status: 404, body: {} });
    const d = await decideTransition(deps, payload('HELP-41', KESTREL));
    expect(d.pass).toBe(false);
    expect(d.code).toBe('HOLD');
  });

  it('R3-7b: with no field configured, the request type is the Service Management request API\'s requestTypeId for the issue', async () => {
    const { deps } = await trustedReal();
    serve({ fields: { assignee: assignedKestrel, customfield_9999: { requestType: { id: 'rt-evil' } } } }, { status: 200, body: { issueKey: 'HELP-41', requestTypeId: 'rt-vpn' } });
    expect((await decideTransition(deps, payload('HELP-41', KESTREL))).pass).toBe(true);
    expect(jiraScript.calls.some((c) => c.includes('/servicedeskapi/request/HELP-41'))).toBe(true);
    // A different request type there is a changed type.
    serve({ fields: { assignee: assignedKestrel } }, { status: 200, body: { requestTypeId: 'rt-hw' } });
    expect((await decideTransition(deps, payload('HELP-41', KESTREL))).code).toBe('NEEDS_REVIEW');
    // A request response with no readable requestTypeId is unreadable.
    for (const body of [{}, { requestTypeId: 25 }, { requestTypeId: '' }, { requestTypeId: { id: 'rt-vpn' } }]) {
      serve({ fields: { assignee: assignedKestrel } }, { status: 200, body });
      const d = await decideTransition(deps, payload('HELP-41', KESTREL));
      expect(d.code, JSON.stringify(body)).toBe('HOLD');
    }
  });

  it('R3-7c: with a request-type field configured, only that field is read, and only in its documented object shape', async () => {
    const { deps } = await trustedReal('customfield_10010');
    const ok = { fields: { assignee: assignedKestrel, customfield_10010: { requestType: { id: 'rt-vpn' } }, customfield_9999: { requestType: { id: 'rt-evil' } } } };
    serve(ok, { status: 500, body: {} });
    expect((await decideTransition(deps, payload('HELP-41', KESTREL))).pass).toBe(true);
    expect(jiraScript.calls.some((c) => c.includes('/servicedeskapi/request/'))).toBe(false); // one read
    // The configured field is absent, or has any other shape: unreadable, whatever other fields say.
    for (const f of [{}, { customfield_10010: 'rt-vpn' }, { customfield_10010: { id: 'rt-vpn' } }, { customfield_10010: [{ requestType: { id: 'rt-vpn' } }] }, { customfield_10010: { requestType: { id: 7 } } }]) {
      serve({ fields: { assignee: assignedKestrel, customfield_9999: { requestType: { id: 'rt-vpn' } }, ...f } });
      expect((await decideTransition(deps, payload('HELP-41', KESTREL))).code, JSON.stringify(f)).toBe('HOLD');
    }
    // An explicit null in the configured field is "not a service request": a different type from the binding.
    serve({ fields: { assignee: assignedKestrel, customfield_10010: null } });
    expect((await decideTransition(deps, payload('HELP-41', KESTREL))).code).toBe('NEEDS_REVIEW');
  });
});

// ------------------------------------------------------------------------------------------------
describe('R3-8: release runs a second listing pass and reports what it still finds', () => {
  async function partnerActs() {
    const env = await makeEnv();
    env.store.listLagMs = 0;
    env.jira.users.set('acct-partner', { accountType: 'app', displayName: 'Partner agent' });
    env.jira.issues.set('HELP-50', issueFacts('HELP-50', { reporterId: PEOPLE.lin, requestTypeId: 'rt-sw', statusName: 'In progress' }));
    await handleIssueEvent(env.deps, ev('HELP-50', 'acct-partner', [status('Waiting for support', 'In progress')], T0 + 1000));
    await handleIssueEvent(env.deps, ev('HELP-50', 'acct-partner', [status('In progress', 'Ready for review', '2', '3')], T0 + 2000));
    return env;
  }
  it('R3-8a: a clean release says its second pass found nothing', async () => {
    const env = await partnerActs();
    const r = await adminAction(env.deps, nora, { op: 'releaseDiscoveredApp', accountId: 'acct-partner' });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/second listing pass found nothing/i);
  });
  it('R3-8b: records the listing still shows after the deletes are reported, and the release is not called complete', async () => {
    const env = await partnerActs();
    const victims = (await env.store.readLog()).records.filter((r) => JSON.stringify(r.value).includes('acct-partner'));
    expect(victims.length).toBeGreaterThan(0);
    let released = false;
    const rebuild = env.store.rebuild.bind(env.store);
    env.store.rebuild = async (...a: Parameters<typeof rebuild>) => {
      const out = await rebuild(...a);
      if (a[3] === true) released = true; // the release's final projection: everything after it is the second pass
      return out;
    };
    const readLog = env.store.readLog.bind(env.store);
    env.store.readLog = async (retries?: number) => {
      const r = await readLog(retries);
      return released ? { ...r, records: [...r.records, ...victims.slice(0, 2)], stale: true } : r;
    };
    const r = await adminAction(env.deps, nora, { op: 'releaseDiscoveredApp', accountId: 'acct-partner' });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/still/i);
    expect(r.message).toMatch(/2 record/);
    expect(r.message).toMatch(/eventually consistent/i);
    const audit = (await env.kv.list('au#')).map((x) => JSON.stringify(x.value)).filter((s) => s.includes('releaseDiscoveredApp'));
    expect(audit.join('')).toMatch(/stillListed/);
  });
});

