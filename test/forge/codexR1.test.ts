// Regression tests for Codex review R1 of the Forge layer (docs/reviews/CODEX_FORGE_R1.md).
// One describe per finding, named F<n>. Each was written first and run against the code as it stood
// at commit 61a7af0 (see docs/reviews/FORGE_FIX_LOG.md for what failed), then the fix was made.

import { beforeEach, describe, expect, it, vi } from 'vitest';

// The real Jira and storage adapters run against scripted Forge modules, so pagination, HTTP errors
// and failed keys are tested through the adapters themselves and not through the fakes.
const jiraScript = vi.hoisted(() => ({ handler: (_path: string, _opts?: Record<string, unknown>): { status: number; body: unknown } => ({ status: 404, body: {} }) }));
const kvsScript = vi.hoisted(() => ({ batchGet: (_items: Array<{ key: string }>): unknown => ({ successfulKeys: [], failedKeys: [] }) }));
vi.mock('@forge/api', () => {
  const route = (s: TemplateStringsArray, ...v: unknown[]) => s.reduce((a, x, i) => a + x + (i < v.length ? String(v[i]) : ''), '');
  const call = async (path: string, opts?: Record<string, unknown>) => {
    const r = jiraScript.handler(path, opts);
    return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body, text: async () => JSON.stringify(r.body) };
  };
  return { route, default: { asApp: () => ({ requestJira: call }), asUser: () => ({ requestJira: call }) } };
});
vi.mock('@forge/kvs', () => {
  class Filter {
    and() {
      return this;
    }
  }
  const FilterConditions = { equalTo: (v: unknown) => v, notExists: () => 'notExists' };
  const kvs = { batchGet: async (items: Array<{ key: string }>) => kvsScript.batchGet(items) };
  return { kvs, Filter, FilterConditions };
});

import { EventBuilder, PEOPLE, SEED_TICKETS } from '../../src/engine';
import { forgeKv } from '../../src/forge/kv';
import { forgeJira } from '../../src/forge/jira';
import { K } from '../../src/forge/store';
import { decideTransition, runValidator, resetValidatorCache } from '../../src/forge/validator';
import { handleIssueEvent } from '../../src/forge/triggers';
import { runReconcile } from '../../src/forge/reconcile';
import { getRoster, panelAction } from '../../src/forge/resolvers';
import { adminAction, adminView } from '../../src/forge/admin';
import { loadDemo } from '../../src/forge/seed';
import { defaultConfig } from '../../src/forge/config';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { join } from 'node:path';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv, payload, type Env } from './helpers';

const LIVE_KEY = /^(?!\s+$)[a-zA-Z0-9:._\s\-#]+$/;
const status = (from: string, to: string, fromId = '1', toId = '2') => ({ field: 'status', from: fromId, to: toId, fromString: from, toString: to });
function ev(issueKey: string, atlassianId: string | null, items: unknown[], ts: number, extra: Record<string, unknown> = {}) {
  return {
    eventType: 'avi:jira:updated:issue',
    timestamp: String(ts),
    issue: { id: '10041', key: issueKey },
    changelog: { id: `cl-${ts}`, items },
    ...(atlassianId ? { atlassianId } : {}),
    selfGenerated: false,
    ...extra,
  };
}
const ctx = (accountId?: string) => ({ accountId, accountType: 'licensed' });
const issueFacts = (key: string, over: Record<string, unknown> = {}) => ({
  id: '10041', key, projectKey: 'HELP', reporterId: PEOPLE.leo as string | null, statusName: 'Ready for review', assigneeId: KESTREL as string | null, requestTypeId: 'rt-vpn' as string | null, labels: [] as string[], ...over,
});
function proposalEvents() {
  return earnedEvents().filter((e) => e.type !== 'GRANT');
}
/** What the validator and Jira do for one native close: the validator runs at `ts`, then Jira's event follows. */
async function closeAt(env: Env, issue: string, who: string, ts: number, fromId = '3', toId = '10', fromName = 'Ready for review', toName = 'Done') {
  env.clock.t = ts;
  const r = await runValidator(env.deps, payload(issue, who, fromId, toId));
  // Jira's history has the entry the payload's changelog ID names (an exact match is the only way a close earns its row, R2 #3).
  const list = env.jira.changelogs.get(issue) ?? [];
  list.push({ id: `cl-${ts}`, created: ts, authorId: who, authorType: 'atlassian', items: [status(fromName, toName, fromId, toId)] });
  env.jira.changelogs.set(issue, list);
  return { result: r, event: ev(issue, who, [status(fromName, toName, fromId, toId)], ts) };
}
const creditsFor = async (env: Env, issue: string) => (await env.store.readState(env.clock.t + 10 * 86_400_000)).state.signals.filter((s) => s.kind === 'CREDIT' && s.issue === issue).length;

beforeEach(() => {
  jiraScript.handler = () => ({ status: 404, body: {} });
  kvsScript.batchGet = () => ({ successfulKeys: [], failedKeys: [] });
});

// ------------------------------------------------------------------------------------------------
describe('F1: commits are atomic and conditional', () => {
  it('F1a: a gate write that fails leaves no half-committed event', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.kv.failNextWrite = ['gate'];
    await handleIssueEvent(env.deps, ev('HELP-1', PEOPLE.lin, [status('Done', 'In progress', '10', '3')], T0 + 900_000)).catch(() => undefined);
    const reopens = (await env.store.loadEvents()).filter((e) => e.type === 'REOPEN').length;
    const gate = (await env.kv.get<{ cells: Record<string, { status: string }> }>(K.gate))!;
    const trusted = gate.cells[`${KESTREL}|${KESTREL}@d1|vpn`]?.status === 'TRUSTED';
    // Either the event and the demoted gate are both there, or neither is.
    expect(reopens === 0 ? trusted : !trusted).toBe(true);
  });

  it('F1b: a failed grant write leaves no claim behind: the same press can be retried', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const p = (await getRoster(env.deps, ctx(MAYA))).proposals.find((x) => x.agentId === KESTREL && x.ticketTypeId === 'vpn')!;
    const body = { action: 'grant', agentId: KESTREL, ticketTypeId: 'vpn', ledgerVersion: p.ledgerVersion } as const;
    env.kv.failNextWrite = ['ev#'];
    await panelAction(env.deps, ctx(MAYA), body).catch(() => undefined);
    const again = await panelAction(env.deps, ctx(MAYA), body);
    expect(again.ok).toBe(true);
    expect((await env.store.loadEvents()).filter((e) => e.type === 'GRANT')).toHaveLength(1);
  });

  it('F1c: a writer working from an older listing cannot overwrite the gate of a newer commit', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const reopen = ev('HELP-1', PEOPLE.lin, [status('Done', 'In progress', '10', '3')], T0 + 900_000);
    // While writer A is between listing the log and writing the gate, writer B commits a Pause.
    env.kv.afterList = async () => {
      const b = new EventBuilder(T0 + 950_000, 'DEMO', 'pz');
      b.pause(MAYA);
      await loadEvents(env, b.events);
    };
    await handleIssueEvent(env.deps, reopen);
    const gate = (await env.kv.get<{ paused: boolean }>(K.gate))!;
    expect((await env.store.loadEvents()).some((e) => e.type === 'PAUSE')).toBe(true);
    expect(gate.paused).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------
describe('F2: the validator reads the ticket\'s current facts before an agent pass', () => {
  async function trusted() {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.jira.issues.set('HELP-41', issueFacts('HELP-41'));
    return env;
  }
  it('F2a: control: an unchanged ticket passes as a Trusted close', async () => {
    const env = await trusted();
    expect(await runValidator(env.deps, payload('HELP-41', KESTREL))).toEqual({ result: true });
  });
  it('F2b: a request type changed since binding is refused (goes to review)', async () => {
    const env = await trusted();
    env.jira.issues.set('HELP-41', issueFacts('HELP-41', { requestTypeId: 'rt-hw' }));
    const r = await runValidator(env.deps, payload('HELP-41', KESTREL));
    expect(r.result).toBe(false);
    expect(r.errorMessage).toContain('changed hands or type');
  });
  it('F2c: a handoff to a person since binding is refused', async () => {
    const env = await trusted();
    env.jira.issues.set('HELP-41', issueFacts('HELP-41', { assigneeId: PEOPLE.leo }));
    expect((await runValidator(env.deps, payload('HELP-41', KESTREL))).result).toBe(false);
  });
  it('F2d: an assignee change inside the closing transition itself (modifiedFields) is refused', async () => {
    const env = await trusted();
    const p = { ...payload('HELP-41', KESTREL), modifiedFields: { assignee: { accountId: PEOPLE.leo } } };
    expect((await runValidator(env.deps, p)).result).toBe(false);
  });
  it('F2e: when the read fails the agent gets Hold, and a person is never refused for it', async () => {
    const env = await trusted();
    env.jira.failIssueRead = true;
    const d = await decideTransition(env.deps, payload('HELP-41', KESTREL));
    expect(d.pass).toBe(false);
    expect(d.code).toBe('HOLD');
    expect((await decideTransition(env.deps, payload('HELP-41', MAYA))).pass).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------
describe('F3: authorship and direction come only from atlassianId or the exact history entry', () => {
  it('F3a: a sole associated user (here an assignee) is not taken as the author: Hold, not a staff reopen', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    await handleIssueEvent(env.deps, ev('HELP-1', null, [status('Done', 'In progress', '10', '3')], T0 + 900_000, { associatedUsers: [{ accountId: MAYA }] }));
    const gate = (await env.kv.get<{ cells: Record<string, { status: string; lastLoss: unknown }> }>(K.gate))!;
    const cell = gate.cells[`${KESTREL}|${KESTREL}@d1|vpn`]!;
    expect(cell.status).toBe('HOLD');
    expect(cell.lastLoss).toBeNull();
  });

  it('F3b: today\'s status does not orient an old transition: a requester reopen is not turned into a close', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    // HELP-41's requester reopened a Done ticket; by now the ticket has been closed again, so "today" says Done.
    env.jira.issues.set('HELP-41', issueFacts('HELP-41', { statusName: 'Done' }));
    const raw = {
      eventType: 'avi:jira:updated:issue', timestamp: String(T0 + 900_000), issue: { id: '10041', key: 'HELP-41' }, atlassianId: PEOPLE.leo, selfGenerated: false,
      changelog: { id: 'cl-x', items: [] },
      associatedStatuses: [{ id: '10', name: 'Done' }, { id: '3', name: 'In progress' }],
    };
    await handleIssueEvent(env.deps, raw);
    const closes = (await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41' && e.changelogId.includes('cl-x'));
    expect(closes).toHaveLength(0);
    // Direction unknown: the cell is held until the history is read, so Kestrel's close is refused as Hold.
    expect((await decideTransition(env.deps, payload('HELP-42', KESTREL))).code).not.toBe('TRUSTED_CLOSE');
    expect((await decideTransition(env.deps, payload('HELP-41', KESTREL))).code).toBe('HOLD');
  });
});

// ------------------------------------------------------------------------------------------------
describe('F4: the canonical close is the Jira history entry into Done', () => {
  it('F4a: a Done to Done event delivered first does not consume the real close', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const real = await closeAt(env, 'HELP-41', MAYA, T0 + 500_000);
    await handleIssueEvent(env.deps, ev('HELP-41', MAYA, [status('Done', 'Closed', '10', '11')], T0 + 502_000, { changelog: { id: 'cl-dd', items: [status('Done', 'Closed', '10', '11')] } }));
    await handleIssueEvent(env.deps, real.event);
    const closes = (await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41');
    expect(closes.some((e) => e.type === 'CLOSE' && e.changelogId.endsWith(`cl-${T0 + 500_000}`) && e.decisionRow === 3)).toBe(true);
  });

  it('F4b: a reclose delivered before its reopen still ends with the ticket closed', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const c1 = await closeAt(env, 'HELP-41', MAYA, T0 + 501_000);
    const c2 = await closeAt(env, 'HELP-41', MAYA, T0 + 505_000);
    await handleIssueEvent(env.deps, c1.event);
    await handleIssueEvent(env.deps, c2.event); // the reclose arrives first
    await handleIssueEvent(env.deps, ev('HELP-41', PEOPLE.leo, [status('Done', 'In progress', '10', '3')], T0 + 503_000));
    const st = (await env.store.readState(T0 + 86_400_000)).state;
    expect(st.tickets['HELP-41']?.stage).toBe('CLOSED');
    expect(st.bindings['HELP-41']?.cycle).toBe(1);
  });

  it('F4c: a Forge-path panel Approve then close earns exactly one credit; a native close earns none until confirmed', async () => {
    const env = await makeEnv();
    env.jira.actor = MAYA;
    env.jira.clock = () => env.clock.t;
    await loadEvents(env, proposalEvents());
    env.clock.t = T0 + 600_000;
    // Jira runs the validator on the REST move as Maya; the fake Jira does not, so its decision is logged here.
    await env.store.logDecision({ issue: 'HELP-41', closer: MAYA, pass: true, code: 'PERSON', row: 3, text: '', at: env.clock.t });
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' });
    expect(r.ok).toBe(true);
    const entry = env.jira.changelogs.get('HELP-41')!.at(-1)!;
    // Jira's own event for that same history entry arrives later.
    await handleIssueEvent(env.deps, { ...ev('HELP-41', MAYA, [status('Ready for review', 'Done', '3', '10')], env.clock.t), changelog: { id: entry.id, items: [status('Ready for review', 'Done', '3', '10')] } });
    expect(await creditsFor(env, 'HELP-41')).toBe(1);
    expect((await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41')).toHaveLength(1);

    // A native close with no panel Approve: no credit.
    const native = await closeAt(env, 'HELP-42', MAYA, T0 + 700_000);
    await handleIssueEvent(env.deps, native.event);
    expect(await creditsFor(env, 'HELP-42')).toBe(0);
    env.clock.t = T0 + 800_000;
    const c = await panelAction(env.deps, ctx(MAYA), { action: 'countAsApproval', issueKey: 'HELP-42' });
    expect(c.ok).toBe(true);
    expect(await creditsFor(env, 'HELP-42')).toBe(1);
    const confirm = (await env.store.loadEvents()).find((e) => e.type === 'APPROVE' && e.issue === 'HELP-42');
    expect(confirm && 'closeId' in confirm && confirm.closeId).toBeTruthy();
    expect(confirm!.at).toBeGreaterThanOrEqual(T0 + 700_000); // never back-dated
  });
});

// ------------------------------------------------------------------------------------------------
describe('F5: reconcile reads the whole history and fails closed', () => {
  const entries = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: String(1000 + i), created: new Date(T0 + i * 1000).toISOString(), author: { accountId: PEOPLE.lin, accountType: 'customer' }, items: [{ field: 'summary', fromString: 'a', toString: 'b' }] }));

  it('F5a: the adapter follows every page of the changelog', async () => {
    const all = entries(250);
    jiraScript.handler = (path) => {
      if (!path.includes('/changelog')) return { status: 404, body: {} };
      const q = new URLSearchParams(path.split('?')[1] ?? '');
      const startAt = Number(q.get('startAt') ?? 0);
      const size = Math.min(Number(q.get('maxResults') ?? 100), 100);
      return { status: 200, body: { startAt, maxResults: size, total: all.length, isLast: startAt + size >= all.length, values: all.slice(startAt, startAt + size) } };
    };
    expect(await forgeJira().getChangelog('HELP-1')).toHaveLength(250);
  });

  it('F5b: an HTTP error is an error, not an empty history', async () => {
    jiraScript.handler = () => ({ status: 500, body: {} });
    await expect(forgeJira().getChangelog('HELP-1')).rejects.toBeTruthy();
  });

  it('F5c: a reconcile that could not read history keeps Hold and does not refresh freshness', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    jiraScript.handler = () => ({ status: 500, body: {} });
    await runReconcile({ ...env.deps, jira: forgeJira() }).catch(() => undefined);
    const gate = (await env.kv.get<{ lastReconcileAt: number | null }>(K.gate))!;
    expect((await env.store.loadEvents()).some((e) => e.type === 'RECONCILE')).toBe(false);
    expect(gate.lastReconcileAt).toBeNull();
  });

  it('F5d: distinct signals within five seconds are all kept', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    await handleIssueEvent(env.deps, ev('HELP-1', PEOPLE.lin, [status('Done', 'In progress', '10', '3')], T0 + 900_000));
    const h = (id: string, at: number, who: string, from: string, to: string, fromId: string, toId: string) => ({ id, created: at, authorId: who, authorType: 'customer' as const, items: [{ field: 'status', from: fromId, to: toId, fromString: from, toString: to }] });
    env.jira.changelogs.set('HELP-1', [
      h('701', T0 + 900_000, PEOPLE.lin, 'Done', 'In progress', '10', '3'),
      h('702', T0 + 901_000, MAYA, 'In progress', 'Done', '3', '10'),
      h('703', T0 + 902_000, PEOPLE.lin, 'Done', 'In progress', '10', '3'),
    ]);
    await runReconcile(env.deps);
    const reopens = (await env.store.loadEvents()).filter((e) => e.type === 'REOPEN' && e.issue === 'HELP-1');
    expect(reopens.some((e) => e.type === 'REOPEN' && e.changelogId.endsWith('703'))).toBe(true);
  });

  it('F5e: a grant runs reconcile first, so an undelivered reopen stops it', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const p = (await getRoster(env.deps, ctx(MAYA))).proposals.find((x) => x.agentId === KESTREL && x.ticketTypeId === 'vpn')!;
    // Jira's history has a requester reopen of HELP-1 that no event ever delivered.
    env.jira.changelogs.set('HELP-1', [{ id: '801', created: T0 + 1_800_000, authorId: PEOPLE.lin, authorType: 'customer', items: [{ field: 'status', from: '10', to: '3', fromString: 'Done', toString: 'In progress' }] }]);
    env.clock.t = T0 + 2_000_000;
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'grant', agentId: KESTREL, ticketTypeId: 'vpn', ledgerVersion: p.ledgerVersion });
    expect(r.ok).toBe(false);
    expect((await env.store.loadEvents()).some((e) => e.type === 'GRANT')).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------
describe('F6: storage keys fit the live alphabet and length', () => {
  it('F6a: an event with a | in its identity is stored under a key the live rule accepts', async () => {
    const env = await makeEnv();
    env.kv.strictKeys = true;
    await loadEvents(env, earnedEvents());
    await handleIssueEvent(env.deps, ev('HELP-1', PEOPLE.lin, [status('Done', 'In progress', '10', '3')], T0 + 900_000));
    for (const k of env.kv.keys()) expect(k.length <= 500 && LIVE_KEY.test(k), k).toBe(true);
    expect((await env.store.loadEvents()).some((e) => e.type === 'REOPEN')).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------
describe('F7: tenants, failed reads and partial batches', () => {
  it('F7a: a warm function does not carry one tenant\'s roster into another tenant\'s outage', async () => {
    const a = await makeEnv();
    const b = await makeEnv(); // makeEnv resets the warm cache, so both tenants are made before either runs
    await loadEvents(a, earnedEvents());
    const pa = { ...payload('HELP-41', MAYA), context: { cloudId: 'tenant-a' } };
    expect((await runValidator(a.deps, pa)).result).toBe(true); // tenant A warms the function: Kestrel is on its roster
    // Tenant B: its storage is down, and the same account ID is an ordinary person there.
    b.jira.users.set(KESTREL, { accountType: 'atlassian', displayName: 'A person' });
    b.kv.failReads = true;
    const d = await decideTransition(b.deps, { ...payload('HELP-41', KESTREL), context: { cloudId: 'tenant-b' } });
    expect(d.pass).toBe(true);
  });

  it('F7b: a batch read with failed keys throws instead of dropping them', async () => {
    kvsScript.batchGet = () => ({ successfulKeys: [], failedKeys: [{ key: 'x', error: { code: 'E', message: 'm' } }] });
    await expect(forgeKv().batchGet(['x'])).rejects.toBeTruthy();
  });
});

// ------------------------------------------------------------------------------------------------
describe('F8: every validator decision leaves evidence', () => {
  it('F8a: a person close, an automation close and an outage pass each log a console line and a storage row', async () => {
    const env = await makeEnv(demoStoredConfig({ allowlist: ['acct-bot'] }));
    await loadEvents(env, earnedEvents());
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await runValidator(env.deps, payload('HELP-41', MAYA));
    await runValidator(env.deps, payload('HELP-41', 'acct-bot'));
    env.kv.failReads = true;
    await runValidator(env.deps, payload('HELP-41', PEOPLE.nora));
    env.kv.failReads = false;
    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('[earned-autonomy] decision'));
    log.mockRestore();
    expect(lines).toHaveLength(3);
    expect(env.kv.keys('dg#').length).toBeGreaterThanOrEqual(2); // the outage pass has no storage row; its console line is the record
  });
});

// ------------------------------------------------------------------------------------------------
describe('F10: Kestrel scope and the server-side admin check', () => {
  it('F10a: Kestrel declares read:jira-user for its /myself probe', () => {
    const k = parse(readFileSync(join(__dirname, '..', '..', 'kestrel', 'manifest.yml'), 'utf8')) as { permissions: { scopes: string[] } };
    expect(k.permissions.scopes).toContain('read:jira-user');
  });
  it('F10b: a context that merely says "admin page" does not make anyone an admin when Jira says they are not', async () => {
    const env = await makeEnv(demoStoredConfig({ admins: [] }));
    const v = await adminView(env.deps, { accountId: 'acct-first-admin', extension: { type: 'jira:adminPage' } });
    expect(v.isAdmin).toBe(false);
    const r = await adminAction(env.deps, { accountId: 'acct-first-admin', extension: { type: 'jira:adminPage' } }, { op: 'addGranter', accountId: 'acct-x1' });
    expect(r.ok).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------
describe('F11: the setup check does not turn green on attestation', () => {
  it('F11a: recording the three paths by hand does not verify coverage', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const nora = { accountId: PEOPLE.nora };
    env.jira.actor = PEOPLE.nora;
    env.jira.admins.add(PEOPLE.nora);
    await adminAction(env.deps, nora, { op: 'recordPaths', paths: ['Native Jira transition', 'REST transition as the actor', 'Bulk transition'] } as never);
    const v = await adminView(env.deps, nora);
    expect(v.setup.coverageVerified).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------
describe('F12: the seed requester is never the installer by default', () => {
  it('F12a: when no seeded customer can be made and no second account is chosen, the loader stops and asks', async () => {
    const env = await makeEnv(demoStoredConfig({ presetName: 'Standard', roster: [{ id: KESTREL, displayName: 'Kestrel', version: 'v' }], scriptedActors: [], admins: [] }));
    env.jira.customerOk = false;
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(false);
    expect(r.guided.join(' ')).toMatch(/second real account/);
    // Nothing was raised on the installer's behalf for the requesters that are not Leo.
    expect(env.jira.created.length).toBe(0);
  });
});

// ------------------------------------------------------------------------------------------------
describe('F13: allowlist validation uses the effective roster', () => {
  it('F13a: a discovered app account cannot be put on the allowlist while it is on the roster', async () => {
    const env = await makeEnv();
    env.jira.users.set('acct-partner', { accountType: 'app', displayName: 'Partner agent' });
    env.jira.issues.set('HELP-50', issueFacts('HELP-50', { reporterId: PEOPLE.lin, requestTypeId: 'rt-sw', statusName: 'In progress' }));
    await handleIssueEvent(env.deps, ev('HELP-50', 'acct-partner', [status('Waiting for support', 'In progress')], T0 + 1000));
    expect((await env.store.readState(env.clock.t)).state.roster.map((a) => a.id)).toContain('acct-partner');
    env.jira.actor = PEOPLE.nora;
    env.jira.admins.add(PEOPLE.nora);
    const r = await adminAction(env.deps, { accountId: PEOPLE.nora }, { op: 'addAllowlist', accountId: 'acct-partner' });
    expect(r.ok).toBe(false);
    expect((await env.store.getConfig()).allowlist).not.toContain('acct-partner');
  });
});

// ------------------------------------------------------------------------------------------------
describe('F14: the tests assert the outcomes the review named', () => {
  it('F14a: an agent listed as a granter cannot grant', async () => {
    const env = await makeEnv(demoStoredConfig({ granters: [KESTREL, MAYA] }));
    await loadEvents(env, proposalEvents());
    const p = (await getRoster(env.deps, ctx(MAYA))).proposals.find((x) => x.agentId === KESTREL && x.ticketTypeId === 'vpn')!;
    const r = await panelAction(env.deps, ctx(KESTREL), { action: 'grant', agentId: KESTREL, ticketTypeId: 'vpn', ledgerVersion: p.ledgerVersion });
    expect(r.ok).toBe(false);
    expect((await env.store.loadEvents()).some((e) => e.type === 'GRANT')).toBe(false);
  });

  it('F14b: a close that gets past a refusal is logged as a bypass and the setup check says so', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.jira.actor = PEOPLE.nora;
    env.jira.admins.add(PEOPLE.nora);
    env.jira.changelogs.set('HELP-42', [{ id: `cl-${T0 + 7000}`, created: T0 + 7000, authorId: KESTREL, authorType: 'app', items: [status('Ready for review', 'Done', '3', '10')] }]);
    await handleIssueEvent(env.deps, ev('HELP-42', KESTREL, [status('Ready for review', 'Done', '3', '10')], T0 + 7000));
    expect(await env.store.listBypass()).toHaveLength(1);
    const v = await adminView(env.deps, { accountId: PEOPLE.nora });
    expect(v.setup.coverageVerified).toBe(false);
    expect(v.setup.items.some((i) => !i.ok && /got past a refusal|no validator decision/i.test(i.text))).toBe(true);
  });
});

void resetValidatorCache;
void SEED_TICKETS;
