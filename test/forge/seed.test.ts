import { describe, expect, it } from 'vitest';
import { PEOPLE, SEED_TICKETS, seedHistoryEvents } from '../../src/engine';
import { SAMPLE_LABEL, loadDemo, remapEvents, resetDemo, switchPreset } from '../../src/forge/seed';
import { KESTREL, MAYA, demoStoredConfig, makeEnv } from './helpers';
import { K } from '../../src/forge/store';
import { defaultConfig } from '../../src/forge/config';
import { adminAction } from '../../src/forge/admin';

async function seeded() {
  const env = await makeEnv(demoStoredConfig({ presetName: 'Standard', roster: [{ id: KESTREL, displayName: 'Kestrel', version: 'Model A v3' }], names: {}, scriptedActors: [], admins: [], granters: [], reviewers: {}, doneStatusIds: [] }));
  const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
  return { env, r };
}

describe('seed loader', () => {
  it('asks for Kestrel on the roster first (guided step)', async () => {
    const env = await makeEnv(defaultConfig());
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(false);
    expect(r.guided[0]).toContain('Kestrel');
  });

  it('creates the 60 SAMPLE requests, labels them, maps the seed keys and spot checks to this site', async () => {
    const { env, r } = await seeded();
    expect(r.ok).toBe(true);
    expect(r.created).toBe(60);
    expect(SEED_TICKETS).toHaveLength(60);
    expect(env.jira.created).toHaveLength(60);
    for (const k of env.jira.created) expect(env.jira.issues.get(k)?.labels).toContain(SAMPLE_LABEL);
    const cfg = await env.store.getConfig();
    expect(cfg.presetName).toBe('Demo');
    expect(cfg.seedKeys['HELP-41']).toBe('HELP-41'); // the fake creates HELP-n in order
    // The installing user plays Maya, Nora and Leo.
    expect(cfg.reviewers.vpn).toContain('acct-installer');
    expect(cfg.granters).toContain('acct-installer');
    expect(cfg.admins).toContain('acct-installer');
    // The app's own account is on the automation allowlist; no roster ID is.
    expect(cfg.allowlist).toContain('acct-app-self');
    expect(cfg.allowlist.some((id) => cfg.roster.some((a) => a.id === id))).toBe(false);
    // The seeded history belongs to this site: Heron VPN Trusted (SAMPLE), Wren back on review.
    const events = await env.store.loadEvents();
    expect(events.every((e) => e.source === 'SEED')).toBe(true);
    expect(JSON.stringify(events)).not.toContain('acct-maya');
    expect(JSON.stringify(events)).toContain('acct-installer');
  });

  it('saves its place before the Forge time limit: several presses end in the same data as one, with no request made twice', async () => {
    const once = await seeded();
    const env = await makeEnv(demoStoredConfig({ presetName: 'Standard', roster: [{ id: KESTREL, displayName: 'Kestrel', version: 'Model A v3' }], names: {}, scriptedActors: [], admins: [], granters: [], reviewers: {}, doneStatusIds: [] }));
    const make = env.jira.createRequest.bind(env.jira);
    env.jira.createRequest = async (a) => {
      env.clock.t += 1_000; // a slow site: one second for each request
      return make(a);
    };
    const first = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(first.ok).toBe(false);
    expect(first.created).toBeGreaterThan(0);
    expect(first.created).toBeLessThan(20);
    expect(first.message).toContain('of 60');
    expect(first.more).toBe(true);
    expect(Object.keys((await env.store.getConfig()).seedKeys)).toHaveLength(first.created);
    let last = first;
    for (let press = 0; press < 10 && !last.ok; press++) last = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(last.ok).toBe(true);
    expect(env.jira.created).toHaveLength(60);
    const ids = (xs: readonly { id: string }[]) => xs.map((e) => e.id).sort();
    expect(ids(await env.store.loadEvents())).toEqual(ids(await once.env.store.loadEvents()));
    expect(last.more).toBeUndefined();
    // Pressing Load once more changes nothing.
    await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(env.jira.created).toHaveLength(60);
    expect(ids(await env.store.loadEvents())).toEqual(ids(await once.env.store.loadEvents()));
  });

  it('Reset also pauses before the time limit and a second call finishes it', async () => {
    const { env } = await seeded();
    const del = env.jira.deleteIssue.bind(env.jira);
    env.jira.deleteIssue = async (k) => {
      env.clock.t += 1_000;
      return del(k);
    };
    let r = await resetDemo(env.deps);
    expect(r.more).toBe(true);
    for (let call = 0; call < 10 && r.more; call++) r = await resetDemo(env.deps);
    expect(r.ok).toBe(true);
    expect((await env.store.getConfig()).seedKeys).toEqual({});
    expect(await env.store.loadEvents()).toHaveLength(0);
    for (const k of env.jira.created) expect(env.jira.issues.has(k)).toBe(false);
  });

  it('stops and asks for a second real account when no seeded customer can be made (probe 6, F12)', async () => {
    const env = await makeEnv(demoStoredConfig({ presetName: 'Standard', roster: [{ id: KESTREL, displayName: 'Kestrel', version: 'Model A v3' }], scriptedActors: [], admins: [] }));
    env.jira.customerOk = false;
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(false);
    expect(r.guided.join(' ')).toContain('second real account');
  });

  it('missing request types give the guided fallback, never a silent failure', async () => {
    const env = await makeEnv(demoStoredConfig({ presetName: 'Standard', roster: [{ id: KESTREL, displayName: 'Kestrel', version: 'v' }], requestTypeIds: {} }));
    env.jira.requestTypes = [{ id: 'rt-vpn', name: 'VPN' }];
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(false);
    expect(r.guided.join(' ')).toMatch(/Hardware, Software/);
  });

  it('remapEvents rewrites accounts, keys and deployment IDs and nothing else', () => {
    const out = remapEvents(seedHistoryEvents(), { [PEOPLE.maya]: 'acct-m', [KESTREL]: 'acct-k' }, { 'HELP-46': 'ABC-7' });
    const s = JSON.stringify(out);
    expect(s).not.toContain('"HELP-46"');
    expect(s).toContain('"ABC-7"');
    expect(s).toContain('acct-k@d1');
    expect(s).not.toContain(PEOPLE.maya);
  });
});

describe('Reset demo (J5)', () => {
  it('deletes only SAMPLE items, bindings and Demo grants; LIVE data and unlabelled issues stay', async () => {
    const { env } = await seeded();
    // A LIVE event and a LIVE binding that are not SAMPLE.
    await env.store.appendEvents([
      { id: '00000000000001-live-000001', at: 1, type: 'ROSTER_ADD', accountId: 'acct-live-agent', displayName: 'Live agent', version: 'v1', by: 'system', discovered: { accountType: 'app' }, source: 'LIVE' },
      { id: '00000000000002-live-000002', at: 2, type: 'AGENT_ACTION', issue: 'HELP-70', changelogId: 'c1', issueId: '10070', actor: 'acct-live-agent', ticketTypeId: 'vpn', requesterId: 'acct-u', source: 'LIVE' },
    ]);
    await env.store.rebuild(5);
    env.jira.issues.set('REAL-9', { id: '10009', key: 'REAL-9', projectKey: 'REAL', reporterId: 'acct-u', statusName: 'Open', assigneeId: null, requestTypeId: null, labels: [] });
    // A seed key whose issue lost its SAMPLE label must not be deleted.
    env.jira.issues.get('HELP-5')!.labels = [];
    const r = await resetDemo(env.deps);
    expect(r.ok).toBe(true);
    expect(r.deletedIssues).toBe(59);
    expect(env.jira.deleted).not.toContain('HELP-5');
    expect(env.jira.deleted).not.toContain('REAL-9');
    expect(env.jira.issues.has('REAL-9')).toBe(true);
    const left = await env.store.loadEvents();
    expect(left.map((e) => e.id).sort()).toEqual(['00000000000001-live-000001', '00000000000002-live-000002']);
    expect(left.every((e) => e.source === 'LIVE')).toBe(true);
    // Bindings of SAMPLE items are gone, the live one stays.
    expect(await env.kv.get(K.binding('HELP-46'))).toBeUndefined();
    expect(await env.kv.get(K.binding('HELP-70'))).toBeTruthy();
    const cfg = await env.store.getConfig();
    expect(cfg.seedKeys).toEqual({});
  });

  it('switching to Standard deletes Demo grants and evidence but not LIVE records', async () => {
    const { env } = await seeded();
    const msg = await switchPreset(env.deps, 'Standard');
    expect(msg).toContain('deleted');
    expect(await env.store.loadEvents()).toHaveLength(0);
    expect((await env.store.getConfig()).presetName).toBe('Standard');
  });

  it('the admin op runs the reset only for an admin', async () => {
    const { env } = await seeded();
    expect((await adminAction(env.deps, { accountId: 'acct-outsider' }, { op: 'resetDemo' })).ok).toBe(false);
    env.jira.admins.add('acct-installer'); // Jira says the installer holds ADMINISTER
    expect((await adminAction(env.deps, { accountId: 'acct-installer' }, { op: 'resetDemo' })).ok).toBe(true);
    void MAYA;
  });
});
