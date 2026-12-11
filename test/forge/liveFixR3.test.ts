// Tests for docs/briefs/LIVEFIX_R3.md (fix round 3 after CODEX_LIVEFIX_R3). Each one failed on the code before its fix unless its name says "control".
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { startWork, type KestrelJira } from '../../kestrel/src/actions';
import { EventBuilder, PEOPLE } from '../../src/engine';
import { adminAction, adminView } from '../../src/forge/admin';
import { getPanel, getRoster, panelAction } from '../../src/forge/resolvers';
import { LEASE_MS, loadDemo, resetDemo } from '../../src/forge/seed';
import { K, LeaseLostError } from '../../src/forge/store';
import { mergeRuns } from '../../static/agents-ui/src/payload';
import { KESTREL, MAYA, T0, demoStoredConfig, loadEvents, makeEnv, type Env } from './helpers';

const NORA = PEOPLE.nora;
const adminCtx = { accountId: NORA, extension: { type: 'jira:adminPage' } };
const kestrelCfg = () => demoStoredConfig({ presetName: 'Standard', roster: [{ id: KESTREL, displayName: 'Kestrel', version: 'Model A v3' }], names: {}, scriptedActors: [], admins: [], granters: [], reviewers: {}, doneStatusIds: [] });
async function loadAll(env: Env, max = 40) {
  let r = await loadDemo(env.deps, 'acct-installer', 'Pat');
  for (let i = 0; i < max && r.more; i++) r = await loadDemo(env.deps, 'acct-installer', 'Pat');
  return r;
}
async function resetAll(env: Env, max = 40) {
  let r = await resetDemo(env.deps);
  for (let i = 0; i < max && r.more; i++) r = await resetDemo(env.deps);
  return r;
}

describe('R3 1: settings are read under the revision the write is conditional on', () => {
  it('1a: a rebuild that read an allowlist entry before another writer removed it does not put it back in the gate', async () => {
    const env = await makeEnv(demoStoredConfig({ allowlist: ['acct-auto-1'], admins: [NORA], timeZone: null }));
    const get = env.kv.get.bind(env.kv);
    let armed = true;
    env.kv.get = (async (k: string) => {
      const v = await get(k);
      if (k === K.cfg && armed) {
        armed = false;
        const r = await adminAction(env.deps, adminCtx, { op: 'removeAllowlist', accountId: 'acct-auto-1' }); // lands right after this read
        expect(r.ok).toBe(true);
      }
      return v;
    }) as typeof env.kv.get;
    await env.store.rebuild(env.clock.t, [], 'event');
    expect(((await env.kv.get(K.gate)) as { allowlist: string[] }).allowlist).not.toContain('acct-auto-1');
    expect((await env.store.getConfig()).allowlist).toEqual([]);
  });
});

describe('R3 2: the first admin is named inside the write; controls come from committed membership', () => {
  it('2a: two first openers at once: only one sees admin controls, and the other cannot change settings', async () => {
    const env = await makeEnv(demoStoredConfig({ admins: [], granters: [], timeZone: null }));
    for (const id of ['acct-first-1', 'acct-first-2']) {
      env.jira.admins.add(id);
      env.jira.users.set(id, { accountType: 'atlassian', displayName: id });
    }
    const ctx = (id: string) => ({ accountId: id, extension: { type: 'jira:adminPage' } });
    const [a, b] = await Promise.all([adminView(env.deps, ctx('acct-first-1')), adminView(env.deps, ctx('acct-first-2'))]);
    expect([a.isAdmin, b.isAdmin].filter(Boolean)).toHaveLength(1);
    const loser = a.isAdmin ? 'acct-first-2' : 'acct-first-1';
    const r = await adminAction(env.deps, ctx(loser), { op: 'addGranter', accountId: loser });
    expect(r.ok).toBe(false);
    expect((await env.store.getConfig()).granters).toEqual([]);
  });
  it('2b: two first actions at once: only one is named admin and applied', async () => {
    const env = await makeEnv(demoStoredConfig({ admins: [], granters: [], timeZone: null }));
    for (const id of ['acct-first-1', 'acct-first-2']) env.jira.admins.add(id);
    const ctx = (id: string) => ({ accountId: id, extension: { type: 'jira:adminPage' } });
    const [x, y] = await Promise.all([
      adminAction(env.deps, ctx('acct-first-1'), { op: 'addGranter', accountId: 'acct-g-1' }),
      adminAction(env.deps, ctx('acct-first-2'), { op: 'addGranter', accountId: 'acct-g-2' }),
    ]);
    expect([x.ok, y.ok].filter(Boolean)).toHaveLength(1);
    const cfg = await env.store.getConfig();
    expect(cfg.admins).toHaveLength(1);
    expect(cfg.granters).toHaveLength(1);
  });
});

describe('R3 3: a grant looks at the proposal\'s own tickets again just before it commits', () => {
  const ctx = { accountId: MAYA, accountType: 'licensed' };
  const reopenEntry = (at: number) => ({ id: `cl-r-${at}`, created: at, authorId: PEOPLE.lin, authorType: 'atlassian' as const, items: [{ field: 'status', from: '10', to: '3', fromString: 'Done', toString: 'In Progress' }] });
  async function proposalEnv() {
    const env = await makeEnv(demoStoredConfig());
    const b = new EventBuilder(T0, 'DEMO', 'x');
    for (const k of ['HELP-101', 'HELP-102', 'HELP-103']) {
      b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
      b.ready(k, KESTREL);
      b.approveAndClose(k, MAYA);
    }
    env.clock.t = T0 + 3_600_000;
    await loadEvents(env, b.events);
    const p = (await getRoster(env.deps, ctx)).proposals[0]!;
    return { env, p };
  }
  it('3a (control): a reopen dated before the grant that arrives after it removes trust', async () => {
    const { env, p } = await proposalEnv();
    const r = await panelAction(env.deps, ctx, { action: 'grant', agentId: p.agentId, ticketTypeId: p.ticketTypeId, ledgerVersion: p.ledgerVersion });
    expect(r.ok).toBe(true);
    env.jira.changelogs.set('HELP-102', [reopenEntry(T0 + 3_000_000)]); // made before the grant, reaches the record only now
    env.clock.t += 60_000;
    await env.jira.getChangelog('HELP-102');
    const { runReconcile } = await import('../../src/forge/reconcile');
    await runReconcile(env.deps);
    const roster = await getRoster(env.deps, ctx);
    expect(roster.cells.find((c) => c.agentId === KESTREL && c.ticketTypeId === 'vpn')?.status).not.toBe('TRUSTED');
  });
  it('3b: a reopen of a proposal ticket that shows up only on the second read stops the grant', async () => {
    const { env, p } = await proposalEnv();
    const real = env.jira.getChangelog.bind(env.jira);
    const reads = new Map<string, number>();
    env.jira.getChangelog = async (k: string) => {
      const n = (reads.get(k) ?? 0) + 1;
      reads.set(k, n);
      if (k === 'HELP-102' && n >= 2) return [reopenEntry(env.clock.t - 1_000)];
      return real(k);
    };
    const r = await panelAction(env.deps, ctx, { action: 'grant', agentId: p.agentId, ticketTypeId: p.ticketTypeId, ledgerVersion: p.ledgerVersion });
    expect(r.ok).toBe(false);
    const roster = await getRoster(env.deps, ctx);
    expect(roster.cells.find((c) => c.agentId === KESTREL && c.ticketTypeId === 'vpn')?.status).not.toBe('TRUSTED');
  });
});

describe('R3 4: a create with no clear answer is never searched for, adopted or deleted', () => {
  async function dropAt(env: Env, key: string) {
    const make = env.jira.createRequest.bind(env.jira);
    let dropped = false;
    env.jira.createRequest = async (a) => {
      const r = await make(a);
      if (!dropped && r.key === key) {
        dropped = true;
        throw new Error('the call ended before Jira answered');
      }
      return r;
    };
  }
  it('4a: Load stops and names the title that may exist twice; nothing is adopted or made again', async () => {
    const env = await makeEnv(kestrelCfg());
    await dropAt(env, 'HELP-3');
    await loadDemo(env.deps, 'acct-installer', 'Pat');
    const second = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(second.ok).toBe(false);
    expect(second.guided.join(' ')).toMatch(/SAMPLE: \w+ request 3.*may already hold/);
    expect(env.jira.created).toHaveLength(3);
    expect((await env.store.getConfig()).seedKeys['HELP-3']).toBeUndefined();
  });
  it('4b: Reset deletes only mapped requests, never searches, and names the unresolved title, even after a long wait', async () => {
    const env = await makeEnv(kestrelCfg());
    await dropAt(env, 'HELP-3');
    await loadDemo(env.deps, 'acct-installer', 'Pat');
    env.clock.t += 600_000;
    let searched = 0;
    const search = env.jira.searchKeys.bind(env.jira);
    env.jira.searchKeys = async (q: string) => {
      searched += 1;
      return search(q);
    };
    const r = await resetAll(env);
    expect(searched).toBe(0);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/may still be in Jira.*SAMPLE: \w+ request 3/);
    expect(env.jira.issues.has('HELP-3')).toBe(true); // the orphan is left for a person
    expect(env.jira.issues.has('HELP-1')).toBe(false);
    expect((await env.store.getConfig()).seedPending).toEqual({});
  });
});

describe('R3 5: the lease is checked before every Jira write, and progress needs ownership', () => {
  it('5a: after a create that used up the lease no label, project or delete write is started', async () => {
    const env = await makeEnv(kestrelCfg());
    const make = env.jira.createRequest.bind(env.jira);
    env.jira.createRequest = async (a) => {
      env.clock.t += LEASE_MS - 7_000; // the POST returns with seven seconds of lease left
      return make(a);
    };
    let labels = 0;
    const add = env.jira.addLabel.bind(env.jira);
    env.jira.addLabel = async (k: string, l: string) => {
      labels += 1;
      return add(k, l);
    };
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.more).toBe(true);
    expect(labels).toBe(0);
  });
  it('5b: a call whose lease was taken over saves no progress', async () => {
    const env = await makeEnv(kestrelCfg());
    const make = env.jira.createRequest.bind(env.jira);
    env.jira.createRequest = async (a) => {
      await env.kv.set(K.lease, { op: 'load', id: 'someone-else', until: env.clock.t + LEASE_MS });
      return make(a);
    };
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/took over/);
    expect(Object.keys((await env.store.getConfig()).seedKeys)).toEqual([]);
    await expect(env.store.updateConfig((c) => { c.presetName = 'Demo'; }, env.clock.t, 'config', { key: K.lease, id: 'mine' })).rejects.toBeInstanceOf(LeaseLostError);
  });
});

describe('R3 6: Load will not start while a Reset is unfinished', () => {
  it('6a: Load refuses and says to finish Reset', async () => {
    const env = await makeEnv(kestrelCfg());
    expect((await loadAll(env)).ok).toBe(true);
    await env.store.updateConfig((c) => { c.resetTally = { issues: 5, events: 0, skipped: [], step: 'bypass' }; });
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/reset is not finished/i);
    expect(env.jira.created).toHaveLength(60);
  });
});

describe('R3 8: Kestrel never hands a ticket back; it assigns only an unassigned one', () => {
  const SELF = 'acct-kestrel-self';
  function world(assignee: string | null) {
    const log: string[] = [];
    const state = { assignee };
    const jira: KestrelJira = {
      async selfId() { return SELF; },
      async searchKeys(jql) { return jql.includes('labels in') || jql.includes('WIP') || jql.includes('status = "Ready') ? [] : ['HELP-1']; },
      async readTicket() { log.push('read'); return { assigneeId: state.assignee, labels: ['EA-SAMPLE', 'EA-KESTREL'] }; },
      async assignToSelf() { log.push('assign'); state.assignee = SELF; return { ok: true, message: '' }; },
      async getTransitions() { return [{ id: '21', toName: 'In progress' }, { id: '22', toName: 'Ready for review' }]; },
      async transition(_k, id) { log.push(`t${id}`); return { ok: true, message: '' }; },
    };
    return { jira, log, state };
  }
  it('8a: already its own: no assign call', async () => {
    const w = world(SELF);
    expect((await startWork(w.jira)).worked).toBe(1);
    expect(w.log).not.toContain('assign');
  });
  it('8b: a person holds it: no assign call, left alone', async () => {
    const w = world('acct-person');
    const r = await startWork(w.jira);
    expect(w.log).toEqual(['read']);
    expect(r.refused[0]?.reason).toMatch(/assigned to a person/);
  });
  it('8c: unassigned: assigned once, and the interface has no history read or hand-back', async () => {
    const w = world(null);
    expect((await startWork(w.jira)).worked).toBe(1);
    expect(w.log.filter((l) => l === 'assign')).toHaveLength(1);
    expect(readFileSync('kestrel/src/actions.ts', 'utf8')).not.toMatch(/lastAssigneeChange|assignTo\(/);
  });
});

describe('R3 9: a chart caption needs matching evidence, else "Now"', () => {
  const pt = (step: string, at: number, needsYou: number, status: 'TRUSTED' | 'NEEDS_REVIEW', streak = 0) => ({ step, at, needsYou, reviewsNoLongerDone: 0, kestrelVpn: status, kestrelVpnStreak: streak });
  it('9a: a stored "reopen" with no reopen on the charted cell in its interval is "now"', () => {
    const pts = [pt('grant', 100, 40, 'TRUSTED', 3), pt('reopen', 200, 41, 'NEEDS_REVIEW')];
    expect(mergeRuns(pts, [{ at: 150, cause: 'EXPIRED', issue: null }]).map((p) => p.step)).toEqual(['grant', 'now']);
    expect(mergeRuns(pts, [{ at: 150, cause: 'REOPEN', issue: 'HELP-1' }]).map((p) => p.step)).toEqual(['grant', 'reopen']);
  });
  it('9b: an unexplained drop in the count on the present-state point is "now", not "Left the queue"', () => {
    const pts = [pt('bind', 100, 42, 'NEEDS_REVIEW', 2), pt('now', 200, 41, 'NEEDS_REVIEW', 2)];
    expect(mergeRuns(pts).map((p) => p.step)).toEqual(['bind', 'now']);
  });
});

describe('R3 10 and 11: the panel says only what the record shows', () => {
  const ctx = { accountId: MAYA, accountType: 'licensed' };
  async function closedByPerson(withApprove: boolean) {
    const env = await makeEnv(demoStoredConfig());
    const b = new EventBuilder(T0, 'DEMO', 'x');
    b.bind('HELP-107', KESTREL, 'vpn', PEOPLE.lin);
    b.ready('HELP-107', KESTREL);
    if (withApprove) b.approveAndClose('HELP-107', MAYA);
    else b.close('HELP-107', MAYA, 3, { native: true });
    env.clock.t = T0 + 600_000;
    await loadEvents(env, b.events);
    return env;
  }
  it('10: a close by a listed reviewer with no Approve is "Closed by X."; with an Approve it is "after review"', async () => {
    const plain = await getPanel((await closedByPerson(false)).deps, ctx, { issueKey: 'HELP-107' });
    expect(plain.stageText).toBe('Closed by Maya.');
    const reviewed = await getPanel((await closedByPerson(true)).deps, ctx, { issueKey: 'HELP-107' });
    expect(reviewed.stageText).toBe('Closed by Maya after review.');
  });
  it('11: a refusal older than the close that followed it is past tense and no longer the lead decision', async () => {
    const env = await closedByPerson(false);
    await env.store.putDecision({ issue: 'HELP-107', closer: KESTREL, pass: false, code: 'NEEDS_REVIEW', text: 'Needs review: Kestrel is not yet trusted for VPN.', decisionRow: 7, at: T0 + 1 });
    const p = await getPanel(env.deps, ctx, { issueKey: 'HELP-107' });
    expect(p.lastDecision?.pass).toBe(false);
    expect(p.decisionHistorical).toBe(true);
  });
});

describe('R3 13 and 14: the admin page shows each result beside its button and reads typed text on press', () => {
  const src = readFileSync('src/admin/index.tsx', 'utf8');
  it('13: every result is rendered by section, once, and there is no result at the top or bottom of the page', () => {
    const secs = [...src.matchAll(/\{result\('(\w+)'\)\}/g)].map((m) => m[1]);
    expect(new Set(secs).size).toBe(secs.length);
    for (const s of ['setup', 'roster', 'reviewers', 'granters', 'allowlist', 'rules', 'status', 'field', 'requester', 'preset', 'demo']) expect(secs).toContain(s);
    expect(src).not.toMatch(/\{result\}/);
    for (const m of src.matchAll(/run\('(\w+)', \{ op: '(\w+)'/g)) expect(secs).toContain(m[1]);
  });
  it('14: no Textfield is controlled; each is registered with the form and read when a button is pressed', () => {
    const fields = [...src.matchAll(/<Textfield [^>]*\/>/g)].map((m) => m[0]);
    expect(fields.length).toBeGreaterThan(10);
    for (const f of fields) {
      expect(f).toMatch(/\{\.\.\.register\('\w+'\)\}/);
      expect(f).not.toMatch(/value=|onChange=/);
    }
  });
});
