// Positive paths for the C2 fixes: the setup check goes green only from recorded results, a discovered app leaves
// the roster only by an admin release that is logged, the sample requester is verified, the self-test is recorded.
import { describe, expect, it } from 'vitest';
import { PEOPLE } from '../../src/engine';
import { adminAction, adminView } from '../../src/forge/admin';
import { handleIssueEvent } from '../../src/forge/triggers';
import { loadDemo } from '../../src/forge/seed';
import { KESTREL, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv } from './helpers';

const status = (from: string, to: string, fromId = '1', toId = '2') => ({ field: 'status', from: fromId, to: toId, fromString: from, toString: to });
const ev = (key: string, who: string, items: unknown[], ts: number) => ({
  eventType: 'avi:jira:updated:issue',
  timestamp: String(ts),
  issue: { id: '10050', key },
  changelog: { id: `cl-${ts}`, items },
  atlassianId: who,
  selfGenerated: false,
});
const issue = (key: string) => ({ id: '10050', key, projectKey: 'HELP', reporterId: PEOPLE.lin as string | null, statusName: 'In progress', assigneeId: null as string | null, requestTypeId: 'rt-sw' as string | null, labels: [] as string[] });
const PATH = 'Native Jira transition';

describe('path probes are read from the decision and bypass logs', () => {
  it('a probe with no move stays waiting, a logged validator decision passes it, a bypass fails it', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const nora = { accountId: PEOPLE.nora };
    expect((await adminAction(env.deps, nora, { op: 'armPathProbe', path: PATH, issue: 'HELP-90' })).ok).toBe(true);
    let v = await adminView(env.deps, nora);
    expect(v.setup.paths.find((p) => p.path === PATH)?.result).toBe('waiting for the move');
    // Nothing a person can type turns it on: an unknown op is refused.
    expect((await adminAction(env.deps, nora, { op: 'recordPaths' } as never)).ok).toBe(false);
    await env.store.logDecision({ issue: 'HELP-90', closer: PEOPLE.nora, pass: true, code: 'PERSON', row: 3, text: 'x', at: env.clock.t + 10 });
    v = await adminView(env.deps, nora);
    expect(v.setup.paths.find((p) => p.path === PATH)?.result).toBe('validator ran');
    await env.store.logBypass({ issue: 'HELP-90', closer: KESTREL, row: 8, at: env.clock.t + 20, changelogId: 'c', kind: 'NO_DECISION' });
    v = await adminView(env.deps, nora);
    expect(v.setup.paths.find((p) => p.path === PATH)?.result).toBe('got past the validator');
    expect(v.setup.coverageVerified).toBe(false);
  });

  it('one test ticket cannot stand in for two paths', async () => {
    const env = await makeEnv();
    const nora = { accountId: PEOPLE.nora };
    await adminAction(env.deps, nora, { op: 'armPathProbe', path: PATH, issue: 'HELP-90' });
    expect((await adminAction(env.deps, nora, { op: 'armPathProbe', path: 'Bulk transition', issue: 'HELP-90' })).ok).toBe(false);
  });

  it('the storage self-test result is recorded and an outsider cannot run it', async () => {
    const env = await makeEnv();
    expect((await adminAction(env.deps, { accountId: 'acct-outsider' }, { op: 'storageSelfTest' })).ok).toBe(false);
    expect((await adminAction(env.deps, { accountId: PEOPLE.nora }, { op: 'storageSelfTest' })).ok).toBe(true);
    expect((await env.store.getConfig()).storageCheck?.ok).toBe(true);
  });
});

describe('a discovered app account', () => {
  async function discovered() {
    const env = await makeEnv();
    env.jira.users.set('acct-partner', { accountType: 'app', displayName: 'Partner agent' });
    env.jira.issues.set('HELP-50', issue('HELP-50'));
    await handleIssueEvent(env.deps, ev('HELP-50', 'acct-partner', [status('Waiting for support', 'In progress')], T0 + 1000));
    env.jira.actor = PEOPLE.nora;
    env.jira.admins.add(PEOPLE.nora);
    return env;
  }
  it('shows as not confirmed in the setup check', async () => {
    const env = await discovered();
    const v = await adminView(env.deps, { accountId: PEOPLE.nora });
    expect(v.roster.find((a) => a.id === 'acct-partner')?.discovered).toBe(true);
    expect(v.setup.items.some((i) => !i.ok && /Confirm each/.test(i.text))).toBe(true);
  });
  it('leaves the roster only by an admin release, which is logged and puts it on the allowlist', async () => {
    const env = await discovered();
    const nora = { accountId: PEOPLE.nora };
    expect((await adminAction(env.deps, { accountId: 'acct-outsider' }, { op: 'releaseDiscoveredApp', accountId: 'acct-partner' })).ok).toBe(false);
    expect((await adminAction(env.deps, nora, { op: 'releaseDiscoveredApp', accountId: 'acct-partner' })).ok).toBe(true);
    expect((await env.store.readState(env.clock.t)).state.roster.map((a) => a.id)).not.toContain('acct-partner');
    expect((await env.store.getConfig()).allowlist).toContain('acct-partner');
    expect((await env.kv.list('au#')).some((r) => JSON.stringify(r.value).includes('releaseDiscoveredApp'))).toBe(true);
  });
  it('can instead be confirmed as an agent, which keeps it on the roster', async () => {
    const env = await discovered();
    expect((await adminAction(env.deps, { accountId: PEOPLE.nora }, { op: 'confirmAgent', accountId: 'acct-partner' })).ok).toBe(true);
    const cfg = await env.store.getConfig();
    expect(cfg.roster.map((a) => a.id)).toContain('acct-partner');
    expect((await adminView(env.deps, { accountId: PEOPLE.nora })).roster.find((a) => a.id === 'acct-partner')?.discovered).toBe(false);
  });
});

describe('the sample requester', () => {
  it('is never the installer and must be a person Jira knows', async () => {
    const env = await makeEnv();
    const nora = { accountId: PEOPLE.nora };
    expect((await adminAction(env.deps, nora, { op: 'setSeedRequester', accountId: PEOPLE.nora })).ok).toBe(false);
    env.jira.users.set('acct-bot', { accountType: 'app', displayName: 'Bot' });
    expect((await adminAction(env.deps, nora, { op: 'setSeedRequester', accountId: 'acct-bot' })).ok).toBe(false);
    env.jira.users.set('acct-second', { accountType: 'atlassian', displayName: 'Second Person' });
    expect((await adminAction(env.deps, nora, { op: 'setSeedRequester', accountId: 'acct-second' })).ok).toBe(true);
    expect((await env.store.getConfig()).seedRequesterId).toBe('acct-second');
  });
  it('a chosen requester lets the loader go on, and it is added to the service desk', async () => {
    const env = await makeEnv(demoStoredConfig({ presetName: 'Standard', roster: [{ id: KESTREL, displayName: 'Kestrel', version: 'v' }], scriptedActors: [], admins: [], seedRequesterId: 'acct-second' }));
    env.jira.customerOk = false;
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(true);
    expect(env.jira.customersAdded).toContain('acct-second');
  });
});
