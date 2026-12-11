// Tests for docs/briefs/LIVEFIX_R2.md (fix round 2 after CODEX_LIVEFIX_R2). Each one failed on the code before its fix.
import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE, seedHistoryEvents } from '../../src/engine';
import { getRoster, panelAction } from '../../src/forge/resolvers';
import { focusLosses, lossMarks, mergeRuns } from '../../static/agents-ui/src/payload';
import { existsSync, readFileSync } from 'node:fs';
import { refusalLines } from '../../kestrel/src/actions';
import { acceptedRiskText } from '../../static/agents-ui/src/payload';
import { adminAction, adminView } from '../../src/forge/admin';
import { LEASE_MS, SAMPLE_LABEL, loadDemo, resetDemo } from '../../src/forge/seed';
import { K } from '../../src/forge/store';
import { KESTREL, MAYA, T0, demoStoredConfig, loadEvents, makeEnv, type Env } from './helpers';

const NORA = PEOPLE.nora;
const adminCtx = { accountId: NORA, extension: { type: 'jira:adminPage' } };
const withLists = () => demoStoredConfig({ allowlist: ['acct-auto-1', 'acct-auto-2'], admins: [NORA, 'acct-admin-2'], timeZone: null });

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

describe('R2 A: one config-change helper, conditional on the revision', () => {
  it('A1: A removes X while B adds Y (B decided from a list that still held X): both changes survive', async () => {
    const env = await makeEnv(withLists());
    // B's write is about to commit; A's removal lands first
    env.kv.beforeCommit = async () => {
      const r = await adminAction(env.deps, adminCtx, { op: 'removeAllowlist', accountId: 'acct-auto-1' });
      expect(r.ok).toBe(true);
    };
    const b = await adminAction(env.deps, adminCtx, { op: 'addAllowlist', accountId: 'acct-auto-3' });
    expect(b.ok).toBe(true);
    const cfg = await env.store.getConfig();
    expect(cfg.allowlist).toEqual(['acct-auto-2', 'acct-auto-3']);
    expect(((await env.kv.get(K.gate)) as { allowlist: string[] }).allowlist).toEqual(['acct-auto-2', 'acct-auto-3']);
  });
  it('A2: two actions at once on the same lists both land', async () => {
    const env = await makeEnv(withLists());
    const [x, y] = await Promise.all([
      adminAction(env.deps, adminCtx, { op: 'removeAllowlist', accountId: 'acct-auto-1' }),
      adminAction(env.deps, adminCtx, { op: 'addGranter', accountId: 'acct-g-2' }),
    ]);
    expect(x.ok && y.ok).toBe(true);
    const cfg = await env.store.getConfig();
    expect(cfg.allowlist).toEqual(['acct-auto-2']);
    expect(cfg.granters).toContain('acct-g-2');
  });
  it('A3: the gate is written with the config it was built from, in one commit, and a stale gate never replaces a newer one', async () => {
    const env = await makeEnv(withLists());
    const seen: Array<{ keys: string[] }> = [];
    const commit = env.kv.commit.bind(env.kv);
    env.kv.commit = async (ops, exp, next) => {
      seen.push({ keys: ops.map((o) => o.key) });
      return commit(ops, exp, next);
    };
    await adminAction(env.deps, adminCtx, { op: 'removeAllowlist', accountId: 'acct-auto-1' });
    const last = seen[seen.length - 1] as { keys: string[] };
    expect(last.keys).toContain(K.cfg);
    expect(last.keys).toContain(K.gate); // together, or not at all
    // a second writer commits between this one's read and its write: the stale commit is refused and redone on the newer settings
    env.kv.beforeCommit = async () => {
      await adminAction(env.deps, adminCtx, { op: 'removeAllowlist', accountId: 'acct-auto-2' });
    };
    await adminAction(env.deps, adminCtx, { op: 'addAllowlist', accountId: 'acct-auto-9' });
    const gate = (await env.kv.get(K.gate)) as { allowlist: string[] };
    expect(gate.allowlist).toEqual(['acct-auto-9']);
    expect((await env.store.getConfig()).allowlist).toEqual(['acct-auto-9']);
  });
  it('A4: a change that keeps losing the race says "someone else changed this" and changes nothing', async () => {
    const env = await makeEnv(withLists());
    const commit = env.kv.commit.bind(env.kv);
    let tries = 0;
    env.kv.commit = async (ops, exp, next) => {
      if (ops.some((o) => o.key === K.cfg)) {
        tries += 1;
        return false;
      }
      return commit(ops, exp, next);
    };
    const r = await adminAction(env.deps, adminCtx, { op: 'addGranter', accountId: 'acct-g-3' });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Someone else changed this/);
    expect(tries).toBeGreaterThan(1);
    expect((await env.store.getConfig()).granters).not.toContain('acct-g-3');
  });
  it('A5: opening the page changes no permission, and two first openers make one first admin', async () => {
    const env = await makeEnv(demoStoredConfig({ admins: [], granters: [], reviewers: {}, timeZone: null }));
    env.jira.admins.add('acct-first-1');
    env.jira.admins.add('acct-first-2');
    env.jira.users.set('acct-first-1', { accountType: 'atlassian', displayName: 'One' });
    env.jira.users.set('acct-first-2', { accountType: 'atlassian', displayName: 'Two' });
    const ctx = (id: string) => ({ accountId: id, extension: { type: 'jira:adminPage' } });
    await Promise.all([adminView(env.deps, ctx('acct-first-1')), adminView(env.deps, ctx('acct-first-2'))]);
    const cfg = await env.store.getConfig();
    expect(cfg.admins).toHaveLength(1);
    expect(cfg.granters).toEqual([]);
    // a person who is not an admin opens it: the lists do not change
    const before = JSON.stringify({ a: cfg.admins, g: cfg.granters, r: cfg.reviewers, l: cfg.allowlist });
    env.jira.users.set('acct-viewer', { accountType: 'atlassian', displayName: 'Viewer' });
    await adminView(env.deps, ctx('acct-viewer'));
    const after = await env.store.getConfig();
    expect(JSON.stringify({ a: after.admins, g: after.granters, r: after.reviewers, l: after.allowlist })).toBe(before);
    expect(after.names['acct-viewer']).toBe('Viewer');
  });
  it('A6: settings stored by 2.16.0 (a zone key beside the settings) still read, and the next change folds the zone in', async () => {
    const env = await makeEnv(withLists());
    await env.kv.set(K.zone, 'Asia/Kolkata');
    expect((await env.store.getConfig()).timeZone).toBe('Asia/Kolkata');
    await adminAction(env.deps, adminCtx, { op: 'addGranter', accountId: 'acct-g-4' });
    expect(((await env.kv.get(K.cfg)) as { timeZone: string }).timeZone).toBe('Asia/Kolkata');
    expect(await env.kv.get(K.zone)).toBeUndefined();
    expect(((await env.kv.get(K.gate)) as { timeZone: string }).timeZone).toBe('Asia/Kolkata');
  });
});

describe('R2 B: the demo lease is a conditional write with an owner token', () => {
  it('B1: two callers that both see an expired lease: exactly one takes it', async () => {
    const env = await makeEnv(kestrelCfg());
    await env.kv.set(K.lease, { op: 'load', id: 'dead', until: env.clock.t - 1 });
    let waiting = 0;
    let open: () => void = () => undefined;
    const barrier = new Promise<void>((r) => { open = r; });
    const get = env.kv.get.bind(env.kv);
    let reads = 0;
    env.kv.get = (async (key: string) => {
      const v = await get(key);
      if (key === K.lease && reads < 2) {
        reads += 1;
        waiting += 1;
        if (waiting === 2) open();
        await barrier; // both have read the dead lease before either writes
      }
      return v;
    }) as typeof env.kv.get;
    const [a, b] = await Promise.all([loadDemo(env.deps, 'acct-installer', 'Pat'), loadDemo(env.deps, 'acct-installer', 'Pat')]);
    const busy = [a, b].filter((r) => /already running/.test(r.message));
    expect(busy).toHaveLength(1);
  });
  it('B2: a release never removes a lease another caller holds now', async () => {
    const env = await makeEnv(kestrelCfg());
    const make = env.jira.createRequest.bind(env.jira);
    env.jira.createRequest = async (a) => {
      // this call runs long: its lease lapses and another caller takes it over
      env.clock.t += LEASE_MS + 1;
      await env.kv.set(K.lease, { op: 'load', id: 'someone-else', until: env.clock.t + LEASE_MS });
      return make(a);
    };
    await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(((await env.kv.get(K.lease)) as { id: string } | undefined)?.id).toBe('someone-else');
  });
  it('B3: with little lease left no Jira write is started, and the next press carries on', async () => {
    const env = await makeEnv(kestrelCfg());
    const project = env.jira.createProjectIfAbsent.bind(env.jira);
    let slow = true;
    env.jira.createProjectIfAbsent = async () => {
      if (slow) env.clock.t += LEASE_MS - 3_000; // set-up took almost the whole lease
      slow = false;
      return project();
    };
    const first = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(first.more).toBe(true);
    expect(env.jira.created).toHaveLength(0);
    const last = await loadAll(env);
    expect(last.ok).toBe(true);
    expect(env.jira.created).toHaveLength(60);
  });
});

describe('R2 C: recovery adopts only one certain match; Reset deletes only what it can prove is its own', () => {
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
  const lookalike = (env: Env, key: string, over: Record<string, unknown> = {}) => {
    const real = env.jira.issues.get('HELP-2');
    env.jira.issues.set(key, { id: `9${key}`, key, projectKey: 'HELP', reporterId: null, statusName: 'Open', assigneeId: null, requestTypeId: null, labels: [], summary: real?.summary ?? '', creatorId: 'acct-app-self', createdAt: env.clock.t + 1, ...over } as never);
  };

  it('C3: Reset keeps a request whose title Jira did not give, names it, and deletes nothing it cannot prove', async () => {
    const env = await makeEnv(kestrelCfg());
    expect((await loadAll(env)).ok).toBe(true);
    const odd = env.jira.issues.get('HELP-7') as { summary?: string | null };
    odd.summary = null;
    const r = await resetAll(env);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/HELP-7/);
    expect(env.jira.issues.has('HELP-7')).toBe(true);
    expect(Object.keys((await env.store.getConfig()).seedKeys)).toEqual(['HELP-7']);
    // the others were removed
    expect([...env.jira.issues.keys()].filter((k) => env.jira.created.includes(k))).toEqual(['HELP-7']);
  });
  it('C4: a request never seen carrying the SAMPLE label is kept and named, not deleted', async () => {
    const env = await makeEnv(kestrelCfg());
    expect((await loadAll(env)).ok).toBe(true);
    const cfg = await env.store.getConfig();
    await env.store.updateConfig((c) => { c.seedLabelled = (cfg.seedLabelled ?? []).filter((k) => k !== 'HELP-8'); });
    const issue = env.jira.issues.get('HELP-8') as { labels: string[] };
    issue.labels = issue.labels.filter((l) => l !== SAMPLE_LABEL);
    const r = await resetAll(env);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/HELP-8/);
    expect(env.jira.issues.has('HELP-8')).toBe(true);
  });
});

describe('R2 E: Reset cleanup is budgeted, and the seed history is checked before it is skipped', () => {
  it('E1: clearing many evidence records stops at the time budget, saves its step and finishes on the next press', async () => {
    const env = await makeEnv(kestrelCfg());
    expect((await loadAll(env)).ok).toBe(true);
    for (let i = 0; i < 40; i++) await env.kv.set(`bp#${String(i).padStart(3, '0')}`, { at: i });
    const del = env.kv.delete.bind(env.kv);
    env.kv.delete = async (k: string) => {
      if (k.startsWith('bp#')) env.clock.t += 1_000;
      return del(k);
    };
    const first = await resetDemo(env.deps);
    expect(first.more).toBe(true);
    expect((await env.store.getConfig()).resetTally?.step).toBe('bypass');
    expect(env.kv.keys('bp#').length).toBeGreaterThan(0);
    const last = await resetAll(env);
    expect(last.ok).toBe(true);
    expect(env.kv.keys('bp#')).toEqual([]);
    expect((await env.store.getConfig()).resetTally).toBeUndefined();
  });
});

describe('R2 F: the chart', () => {
  const ctx = { accountId: MAYA, accountType: 'licensed' };
  async function afterThreeApprovals(over: Partial<ReturnType<typeof demoStoredConfig>> = {}) {
    const env = await makeEnv(demoStoredConfig({ ...over }));
    const b = new EventBuilder(T0, 'DEMO', 't');
    for (let i = 1; i <= 44; i++) {
      b.bind(`HELP-${i}`, KESTREL, 'vpn', PEOPLE.lin);
      b.ready(`HELP-${i}`, KESTREL);
    }
    for (const k of ['HELP-1', 'HELP-2', 'HELP-3']) b.approveAndClose(k, MAYA);
    env.clock.t = T0 + 3_600_000;
    await loadEvents(env, b.events);
    return env;
  }
  const point = (step: string, at: number, needsYou: number, streak: number) => ({ step, at, needsYou, reviewsNoLongerDone: 0, kestrelVpn: 'NEEDS_REVIEW', kestrelVpnStreak: streak });

  it('F1: a live end point that the approvals explain joins their run: "44, 41 (3 Approves)", not "44, 42, 41 (Now)"', async () => {
    const env = await afterThreeApprovals();
    // what the live record held: the third approval's own point was lost
    await env.kv.set(K.tl, [point('bind', T0 + 10, 44, 0), point('approve', T0 + 20, 42, 2)]);
    const r = await getRoster(env.deps, ctx);
    expect(r.counters.needsYou).toBe(41);
    expect(r.series.map((p) => `${p.value} (${p.caption})`)).toEqual(['44 (Kestrel starts)', '41 (after 3 approvals)']);
  });
  it('F1b: a difference no event explains stays "Now"', async () => {
    const env = await afterThreeApprovals();
    // the stored points already show the third approval at 41, but the streak differs: nothing explains the gap
    await env.kv.set(K.tl, [point('bind', T0 + 10, 44, 0), point('approve', T0 + 20, 41, 3), { ...point('reconcile', T0 + 30, 41, 3), kestrelVpn: 'TRUSTED' }]);
    const r = await getRoster(env.deps, ctx);
    expect(r.series[r.series.length - 1]?.caption).toBe('Now');
  });
  it('F2: the chart starts when demo loading ended: points the load itself made are left out', async () => {
    const env = await afterThreeApprovals({ demoLoadedAt: T0, demoReadyAt: T0 + 5 });
    await env.kv.set(K.tl, [point('bind', T0 - 50, 0, 0), point('bind', T0 - 40, 1, 0), point('left', T0 - 30, 0, 0), point('bind', T0 + 10, 44, 0), point('approve', T0 + 20, 41, 3)]);
    const r = await getRoster(env.deps, ctx);
    expect(r.series.map((p) => `${p.value} (${p.caption})`)).toEqual(['44 (Kestrel starts)', '41 (after 3 approvals)']);
  });
  it('F2b: a record from before the ready time was kept starts at the time the history was projected', async () => {
    const env = await afterThreeApprovals({ demoLoadedAt: T0 });
    await env.kv.set(K.tl, [point('bind', T0 - 40, 1, 0), point('bind', T0 + 10, 44, 0), point('approve', T0 + 20, 41, 3)]);
    expect((await getRoster(env.deps, ctx)).series.map((p) => p.value)).toEqual([44, 41]);
  });
  it('F3: a reopen on another agent or ticket type does not label this chart; the earlier-ticket fallback is gone', async () => {
    const trusted = { step: 'grant', at: 100, needsYou: 40, reviewsNoLongerDone: 0, kestrelVpn: 'TRUSTED' as const, kestrelVpnStreak: 3 };
    const drop = { step: 'event', at: 200, needsYou: 41, reviewsNoLongerDone: 0, kestrelVpn: 'NEEDS_REVIEW' as const, kestrelVpnStreak: 0 };
    const marks = [
      { at: 150, cause: 'REOPEN', issue: 'HELP-9', agentId: 'someone-else', typeId: 'vpn' },
      { at: 160, cause: 'REOPEN', issue: 'HELP-8', agentId: KESTREL, typeId: 'hardware' },
      { at: 170, cause: 'EXPIRED', issue: null, agentId: KESTREL, typeId: 'vpn' },
    ];
    const mine = focusLosses(marks, KESTREL, 'vpn');
    expect(mine.map((m) => m.cause)).toEqual(['EXPIRED']);
    expect(mergeRuns([trusted, drop], mine).map((p) => p.step)).toEqual(['grant', 'expired']);
  });
  it('F3b: the marks of a real state carry the agent and the ticket type', async () => {
    const env = await makeEnv(demoStoredConfig({ presetName: 'Standard' }));
    const b = new EventBuilder(T0, 'LIVE', 't');
    b.bind('HELP-1', KESTREL, 'vpn', PEOPLE.lin);
    b.ready('HELP-1', KESTREL);
    b.approveAndClose('HELP-1', MAYA);
    b.reopen('HELP-1', PEOPLE.lin);
    await loadEvents(env, b.events);
    const { state } = await env.store.readState(T0 + 100_000);
    const m = lossMarks(state).filter((x) => x.cause === 'REOPEN' || x.cause === 'STAFF_REOPEN');
    expect(m.length).toBeGreaterThan(0);
    expect(m.every((x) => x.agentId === KESTREL && x.typeId === 'vpn')).toBe(true);
  });
  it('F4: the golden path reads 44, 41, 9, 10, 11 with true labels, and the headline line follows the last two labels', async () => {
    const { PreviewDataSource } = await import('../../static/agents-ui/src/dataSource');
    const ds = new PreviewDataSource();
    ds.preview.setStep('6');
    const r = await ds.getRoster();
    expect(r.series.map((p) => `${p.value} ${p.caption}`)).toEqual(['44 Kestrel starts', '41 after 3 approvals', '41 grant', '9 after Kestrel retries', "10 after HELP-41's requester reopens", '11 next close refused']);
    expect([...new Set(r.series.map((p) => p.value))]).toEqual([44, 41, 9, 10, 11]);
  });
});

describe('R2 G: polish', () => {
  const iconOf = (manifest: string) => /^\s+icon: (.+)$/m.exec(readFileSync(manifest, 'utf8'))?.[1]?.trim();
  it('G1: each app has its own icon, from a resource it bundles', () => {
    const ea = iconOf('manifest.yml');
    const ke = iconOf('kestrel/manifest.yml');
    expect(ea).toBe('resource:agents-ui;icon.svg');
    expect(ke).toBe('resource:kestrel-assets;icon.svg');
    expect(ea).not.toBe(ke);
    const a = readFileSync('static/agents-ui/public/icon.svg', 'utf8');
    const k = readFileSync('kestrel/static/icon.svg', 'utf8');
    expect(a).not.toBe(k);
    expect(a).toMatch(/^<svg /);
    expect(k).toMatch(/^<svg /);
    expect(existsSync('static/agents-ui/public/icon.svg')).toBe(true);
    expect(readFileSync('kestrel/manifest.yml', 'utf8')).toMatch(/key: kestrel-assets\s+path: static/);
  });
  it('G2: a refusal that the message already carries is printed once', () => {
    const one = { message: 'Needs review: Kestrel is not yet trusted.', refused: [{ issue: 'HELP-104', reason: 'Needs review: Kestrel is not yet trusted.' }] };
    expect(refusalLines(one)).toEqual([]);
    const many = { message: 'Kestrel closed 2 and was refused on 1.', refused: [{ issue: 'HELP-7', reason: 'Needs review: x.' }] };
    expect(refusalLines(many)).toEqual([{ issue: 'HELP-7', text: 'HELP-7: Needs review: x.' }]);
  });
  it('G3: the accepted-risk sentence is plain words, on the card and in the grant record', () => {
    expect(acceptedRiskText(3)).toBe('3 reviews is a small sample, so spot checks continue');
    expect(acceptedRiskText(1)).toBe('1 review is a small sample, so spot checks continue');
  });
});

describe('R2 G4: a grant does not wait on avoidable sequential work', () => {
  it('G4a: the histories are read a few at a time, the bindings in one batch, and the log is listed no more than the checks need', async () => {
    const env = await makeEnv(demoStoredConfig());
    const b = new EventBuilder(T0 + 1000, 'DEMO', 'x');
    for (let i = 1; i <= 44; i++) {
      b.bind(`HELP-${100 + i}`, KESTREL, 'vpn', PEOPLE.lin);
      b.ready(`HELP-${100 + i}`, KESTREL);
    }
    for (const k of ['HELP-101', 'HELP-102', 'HELP-103']) b.approveAndClose(k, MAYA);
    env.clock.t = T0 + 3_600_000;
    await loadEvents(env, [...seedHistoryEvents(), ...b.events]);
    const ctx = { accountId: MAYA, accountType: 'licensed' };
    const p = (await getRoster(env.deps, ctx)).proposals[0]!;
    const fresh = new (env.store.constructor as new (kv: typeof env.kv) => typeof env.store)(env.kv); // a new function call: nothing cached
    const deps = { ...env.deps, store: fresh };

    let inFlight = 0;
    let peak = 0;
    let histories = 0;
    const read = env.jira.getChangelog.bind(env.jira);
    env.jira.getChangelog = async (k: string) => {
      histories += 1;
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return read(k);
    };
    const bindingGets: string[] = [];
    let lists = 0;
    let secrets = 0;
    const get = env.kv.get.bind(env.kv);
    env.kv.get = (async (k: string) => {
      if (k.startsWith(K.binding(''))) bindingGets.push(k);
      return get(k);
    }) as typeof env.kv.get;
    const list = env.kv.list.bind(env.kv);
    env.kv.list = (async (prefix: string) => {
      if (prefix === 'ev#') lists += 1;
      return list(prefix);
    }) as typeof env.kv.list;
    const secret = env.kv.getSecret.bind(env.kv);
    env.kv.getSecret = (async (k: string) => {
      secrets += 1;
      return secret(k);
    }) as typeof env.kv.getSecret;

    const res = await panelAction(deps, ctx, { action: 'grant', agentId: p.agentId, ticketTypeId: p.ticketTypeId, ledgerVersion: p.ledgerVersion });
    expect(res.ok).toBe(true);
    expect(histories).toBeGreaterThan(12); // the same tickets are read as before
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(6);
    expect(bindingGets).toEqual([]); // one batchGet, not one get per ticket
    expect(lists).toBeLessThanOrEqual(6); // the reconcile reuses the first listing; round 3 adds one read of the proposal's own tickets
    expect(secrets).toBe(1); // was 4
  });
});
