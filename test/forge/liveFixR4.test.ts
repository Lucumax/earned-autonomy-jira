// Tests for docs/briefs/LIVEFIX_R4.md (closing fixes after CODEX_LIVEFIX_R4). Each one failed on the code before its fix.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE } from '../../src/engine';
import { adminAction, adminView } from '../../src/forge/admin';
import { getPanel } from '../../src/forge/resolvers';
import { loadDemo, resetDemo } from '../../src/forge/seed';
import { mergeRuns } from '../../static/agents-ui/src/payload';
import { KESTREL, MAYA, T0, demoStoredConfig, loadEvents, makeEnv, type Env } from './helpers';

const NORA = PEOPLE.nora;
const kestrelCfg = () => demoStoredConfig({ presetName: 'Standard', roster: [{ id: KESTREL, displayName: 'Kestrel', version: 'Model A v3' }], names: {}, scriptedActors: [], admins: [], granters: [], reviewers: {}, doneStatusIds: [] });
async function loadAll(env: Env, max = 40) {
  let r = await loadDemo(env.deps, 'acct-installer', 'Pat');
  for (let i = 0; i < max && r.more; i++) r = await loadDemo(env.deps, 'acct-installer', 'Pat');
  return r;
}

describe('R4 1: an unfinished Reset keeps Reset available', () => {
  it('1a: partial load, Reset deletes the last ticket and pauses, Load refuses, Reset finishes, Load works', async () => {
    const env = await makeEnv(kestrelCfg());
    // a partial load: stop after a few requests
    const make = env.jira.createRequest.bind(env.jira);
    let made = 0;
    env.jira.createRequest = async (a) => {
      made += 1;
      env.clock.t += made > 2 ? 20_000 : 0;
      return make(a);
    };
    const first = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(first.more).toBe(true);
    env.jira.createRequest = make;
    expect(Object.keys((await env.store.getConfig()).seedKeys).length).toBeGreaterThan(0);
    // Reset deletes every ticket and then runs out of time before the records step
    const del = env.jira.deleteIssue.bind(env.jira);
    let deleted = 0;
    const total = Object.keys((await env.store.getConfig()).seedKeys).length;
    env.jira.deleteIssue = async (id: string) => {
      const ok = await del(id);
      deleted += 1;
      if (deleted === total) env.clock.t += 13_000; // the last delete uses up the call's 12 s budget
      return ok;
    };
    const r1 = await resetDemo(env.deps);
    expect(r1.more).toBe(true);
    expect(Object.keys((await env.store.getConfig()).seedKeys)).toEqual([]); // nothing left in the list
    expect((await env.store.getConfig()).resetTally).toBeDefined();
    // Reset is still offered, and Load refuses
    env.jira.users.set(NORA, { accountType: 'atlassian', displayName: 'Nora' });
    env.jira.admins.add(NORA);
    expect((await adminView(env.deps, { accountId: NORA, extension: { type: 'jira:adminPage' } })).demoLoaded).toBe(true);
    const refused = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(refused.ok).toBe(false);
    expect(refused.message).toMatch(/reset is not finished/i);
    // Reset finishes, and Load works again
    let r = await resetDemo(env.deps);
    for (let i = 0; i < 10 && r.more; i++) r = await resetDemo(env.deps);
    expect(r.ok).toBe(true);
    expect((await env.store.getConfig()).resetTally).toBeUndefined();
    expect((await loadAll(env)).ok).toBe(true);
  });
});

describe('R4 2: write controls and the time zone need committed membership', () => {
  it('2a: the losing first opener sees no write controls and saves no time zone', async () => {
    const env = await makeEnv(demoStoredConfig({ admins: [], granters: [], timeZone: null }));
    for (const id of ['acct-first-1', 'acct-first-2']) {
      env.jira.admins.add(id);
      env.jira.users.set(id, { accountType: 'atlassian', displayName: id, timeZone: id === 'acct-first-1' ? 'Asia/Tokyo' : 'America/Chicago' });
    }
    const ctx = (id: string) => ({ accountId: id, extension: { type: 'jira:adminPage' } });
    const [a, b] = await Promise.all([adminView(env.deps, ctx('acct-first-1')), adminView(env.deps, ctx('acct-first-2'))]);
    const winner = a.isAdmin ? 'acct-first-1' : 'acct-first-2';
    expect([a.isAdmin, b.isAdmin].filter(Boolean)).toHaveLength(1);
    expect((await env.store.getConfig()).timeZone).toBe(winner === 'acct-first-1' ? 'Asia/Tokyo' : 'America/Chicago');
    expect(readFileSync('src/admin/index.tsx', 'utf8')).toMatch(/!view\.isAdmin/);
    void adminAction;
  });
});

describe('R4 3: an unclear create names its title at once; Reset deletes only by recorded ID', () => {
  it('3a: the first call that ends without an answer already names the title', async () => {
    const env = await makeEnv(kestrelCfg());
    const make = env.jira.createRequest.bind(env.jira);
    let dropped = false;
    env.jira.createRequest = async (a) => {
      const r = await make(a);
      if (!dropped && r.key === 'HELP-3') {
        dropped = true;
        throw new Error('the call ended before Jira answered');
      }
      return r;
    };
    const first = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(first.guided.join(' ')).toMatch(/SAMPLE: \w+ request 3/);
    expect(first.guided.join(' ')).not.toMatch(/delete (it|them|the extra)/i);
  });
  it('3b: a request in the list with no recorded ID is not deleted, and is named as left alone', async () => {
    const env = await makeEnv(kestrelCfg());
    expect((await loadAll(env)).ok).toBe(true);
    await env.store.updateConfig((c) => { delete c.seedIds; });
    let r = await resetDemo(env.deps);
    for (let i = 0; i < 10 && r.more; i++) r = await resetDemo(env.deps);
    expect(env.jira.deleted).toEqual([]);
    expect(r.message).toMatch(/left alone/);
    expect(env.jira.issues.has('HELP-1')).toBe(true);
  });
});

describe('R4 5: chart and panel wording', () => {
  const pt = (step: string, at: number, needsYou: number, status: 'TRUSTED' | 'NEEDS_REVIEW') => ({ step, at, needsYou, reviewsNoLongerDone: 0, kestrelVpn: status, kestrelVpnStreak: 0 });
  it('5a: when the retained history starts at a loss point, it says "Now" (nothing to verify it against)', () => {
    const pts = [pt('reopen', 100, 40, 'NEEDS_REVIEW'), pt('bind', 200, 41, 'NEEDS_REVIEW')];
    expect(mergeRuns(pts, []).map((p) => p.step)[0]).toBe('now');
    expect(mergeRuns(pts, [{ at: 90, cause: 'EXPIRED', issue: null }]).map((p) => p.step)[0]).toBe('now');
    expect(mergeRuns(pts, [{ at: 90, cause: 'REOPEN', issue: 'HELP-1' }]).map((p) => p.step)[0]).toBe('reopen');
  });
  it('5b: the closing line uses the actual close and its approval, not a later Done to Done move', async () => {
    const env = await makeEnv(demoStoredConfig());
    const b = new EventBuilder(T0, 'DEMO', 'x');
    b.bind('HELP-1', KESTREL, 'vpn', PEOPLE.lin);
    b.ready('HELP-1', KESTREL);
    b.close('HELP-1', MAYA, 3, { native: true }); // no Approve
    b.close('HELP-1', NORA, 1, { native: true }); // a later Done to Done move
    env.clock.t = T0 + 600_000;
    await loadEvents(env, b.events);
    const p = await getPanel(env.deps, { accountId: MAYA, accountType: 'licensed' }, { issueKey: 'HELP-1' });
    expect(p.stageText).toBe('Closed by Maya.');
    const b2 = new EventBuilder(T0 + 10_000, 'DEMO', 'y');
    b2.bind('HELP-2', KESTREL, 'vpn', PEOPLE.lin);
    b2.ready('HELP-2', KESTREL);
    b2.approveAndClose('HELP-2', MAYA);
    b2.close('HELP-2', NORA, 1, { native: true });
    await loadEvents(env, b2.events);
    expect((await getPanel(env.deps, { accountId: MAYA, accountType: 'licensed' }, { issueKey: 'HELP-2' })).stageText).toBe('Closed by Maya after review.');
  });
});

describe('R4 6 and 7: wording and links', () => {
  it('6: no message tells a person to delete by title', () => {
    const src = readFileSync('src/forge/seed.ts', 'utf8');
    expect(src).not.toMatch(/delete them by hand|and delete the extra|delete it by hand/i);
    expect(src).toMatch(/SAMPLE ticket made by this app/);
  });
  it('7: PROBES row 10 links the HELP-108 log', () => {
    expect(readFileSync('docs/PROBES.md', 'utf8')).toMatch(/\| 10 \|[^\n]*live-2026-12-10\/gate-decisions-matrix\.txt/);
  });
});
