// Tests for docs/briefs/LIVEFIX_R1.md (fix round 1 after CODEX_LIVEFIX_R1). Each one failed on the code before its fix.
import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE, SEED_TICKETS, formatClock, texts, type State, type TimelinePoint } from '../../src/engine';
import { chainCalls, retryQueue, startWork, type KestrelJira } from '../../kestrel/src/actions';
import { adminAction, adminView } from '../../src/forge/admin';
import { SAMPLE_LABEL, loadDemo, resetDemo } from '../../src/forge/seed';
import { handleIssueEvent } from '../../src/forge/triggers';
import { getRoster } from '../../src/forge/resolvers';
import { withCurrentPoint } from '../../src/forge/snapshot';
import { mergeRuns } from '../../static/agents-ui/src/payload';
import { K } from '../../src/forge/store';
import { decideTransition, runValidator } from '../../src/forge/validator';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv, payload } from './helpers';

describe('LIVEFIX 9: a malformed loss timestamp never throws', () => {
  const OUT_OF_RANGE = [8.64e15 + 1, -8.64e15 - 1, 1e300, -1e300];
  it('9a: every loss text prints without a time instead of throwing', () => {
    for (const at of OUT_OF_RANGE) {
      for (const cause of ['REOPEN', 'STAFF_REOPEN', 'RESOLUTION_CHANGE', 'SPOT_CHECK_FAILED', 'NEW_VERSION', 'EXPIRED'] as const) {
        expect(() => texts.lostTrustText('HELP-1', cause, at, 'America/New_York')).not.toThrow();
        expect(texts.lostTrustText('HELP-1', cause, at, 'America/New_York')).not.toMatch(/ at \d|expired on|NaN|Invalid/);
      }
      expect(texts.lostTrustText('HELP-1', 'REOPEN', at)).toBe('Needs review again: HELP-1 was reopened by its requester.');
      expect(texts.lostTrustText('HELP-1', 'EXPIRED', at)).toBe('Needs review again: the grant expired.');
      expect(texts.expiredText('VPN', at)).toBe('Needs review: the grant for VPN expired.');
    }
  });
  it('9b: the clock helpers do not throw either, and a valid time still prints', () => {
    for (const at of OUT_OF_RANGE) expect(() => formatClock(at, 'Asia/Tokyo')).not.toThrow();
    expect(texts.lostTrustText('HELP-1', 'REOPEN', Date.UTC(2026, 11, 10, 4, 14), 'America/New_York')).toBe('Needs review again: HELP-1 was reopened by its requester at 11:14 PM EST.');
  });
  it('9c: the validator refuses with text, not an error, when the stored loss time is out of range', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const b = new EventBuilder(T0 + 600_000, 'DEMO', 'u');
    b.reopen('HELP-1', PEOPLE.lin);
    await loadEvents(env, b.events);
    const gate = (await env.kv.get(K.gate)) as { cells: Record<string, { lastLoss?: { at: number } | null }> };
    let patched = 0;
    for (const c of Object.values(gate.cells)) if (c.lastLoss) { c.lastLoss.at = 1e300; patched += 1; }
    expect(patched).toBeGreaterThan(0);
    await env.kv.set(K.gate, gate);
    const r = await runValidator(env.deps, payload('HELP-41', KESTREL));
    expect(r.result).toBe(false);
    expect(r.errorMessage).toBe('Needs review again: HELP-1 was reopened by its requester.');
  });
});

describe('LIVEFIX 8: the chart never invents a reopen', () => {
  const pt = (step: string, at: number, needsYou: number, status: TimelinePoint['kestrelVpn'], streak = 0): TimelinePoint => ({ step, at, needsYou, reviewsNoLongerDone: 0, kestrelVpn: status, kestrelVpnStreak: streak });
  const trusted = pt('grant', 100, 40, 'TRUSTED', 3);

  it('8a: a drop from Trusted is a reopen only when a reopen happened in that interval', () => {
    const drop = pt('reconcile', 200, 41, 'NEEDS_REVIEW');
    expect(mergeRuns([trusted, drop], [{ at: 150, cause: 'REOPEN', issue: 'HELP-1' }]).map((p) => p.step)).toEqual(['grant', 'reopen']);
    expect(mergeRuns([trusted, drop], [{ at: 150, cause: 'STAFF_REOPEN', issue: 'HELP-1' }]).map((p) => p.step)).toEqual(['grant', 'reopen']);
    // a reopen BEFORE the interval, or after it, does not count
    expect(mergeRuns([trusted, drop], [{ at: 90, cause: 'REOPEN', issue: 'HELP-1' }, { at: 250, cause: 'REOPEN', issue: 'HELP-2' }]).map((p) => p.step)).toEqual(['grant', 'lost']);
    expect(mergeRuns([trusted, drop]).map((p) => p.step)).toEqual(['grant', 'lost']);
  });
  it('8b: expiry, a new version, a failed spot check and a resolution change each get their own true label', () => {
    const drop = pt('event', 200, 41, 'NEEDS_REVIEW');
    const of = (cause: string) => mergeRuns([trusted, drop], [{ at: 150, cause }]).map((p) => p.step)[1];
    expect(of('EXPIRED')).toBe('expired');
    expect(of('NEW_VERSION')).toBe('declare');
    expect(of('SPOT_CHECK_FAILED')).toBe('spot');
    expect(of('RESOLUTION_CHANGE')).toBe('resolution');
  });
  it('8c: the point added from the present state is named "now", so a grant that expired between reads is not a reopen', () => {
    const state = { counters: { needsYou: 41, reviewsNoLongerDone: 0 } } as unknown as State;
    const full = withCurrentPoint([trusted], state, { status: 'NEEDS_REVIEW', streak: 0 }, 300);
    expect(full[full.length - 1]?.step).toBe('now');
    expect(mergeRuns(full, [{ at: 50, cause: 'REOPEN', issue: 'HELP-1' }]).map((p) => p.step)).toEqual(['grant', 'now']);
  });
  it('8d: end to end, a grant that expired is not called a reopen and the chart ends at "Now"', async () => {
    const env = await makeEnv(demoStoredConfig({ presetName: 'Standard' }));
    const DAY = 86_400_000;
    const b = new EventBuilder(T0, 'LIVE', 't');
    for (let i = 1; i <= 40; i++) {
      const k = `HELP-${i}`;
      b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
      b.ready(k, KESTREL);
      b.approveAndClose(k, MAYA);
    }
    const g = new EventBuilder(T0 + 15 * DAY, 'LIVE', 'g');
    g.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    g.reconcile(); // a Standard check older than 26 hours would hold every cell
    env.clock.t = T0 + 16 * DAY;
    await loadEvents(env, [...b.events, ...g.events]);
    const ctx = { accountId: MAYA, accountType: 'licensed' };
    const before = await getRoster(env.deps, ctx);
    expect(before.cells.some((c) => c.status === 'TRUSTED')).toBe(true);
    env.clock.t = T0 + 120 * DAY; // past the 90-day expiry of a grant made on day 15; nobody reopened anything
    const after = await getRoster(env.deps, ctx);
    expect(after.cells.some((c) => c.status === 'TRUSTED')).toBe(false);
    const captions = after.series.map((s) => s.caption);
    expect(captions.join('|')).not.toMatch(/reopened/);
    expect(captions[captions.length - 1]).toBe('Now');
  });
});

describe('LIVEFIX 2: a page load or a slow action never writes back an older copy of the settings', () => {
  const NORA = PEOPLE.nora;
  const withAllowlist = () => demoStoredConfig({ allowlist: ['acct-auto-1', 'acct-auto-2'], admins: [NORA, 'acct-admin-2'], timeZone: null });

  it('2a: an allowlist removal that lands during the page load Jira call survives, and the zone is still saved', async () => {
    const env = await makeEnv(withAllowlist());
    env.jira.users.set(NORA, { accountType: 'atlassian', displayName: 'Nora', timeZone: 'America/Chicago' });
    const real = env.jira.getUser.bind(env.jira);
    let removed = false;
    env.jira.getUser = async (id: string) => {
      if (!removed) {
        removed = true;
        const r = await adminAction(env.deps, { accountId: NORA, extension: { type: 'jira:adminPage' } }, { op: 'removeAllowlist', accountId: 'acct-auto-1' });
        expect(r.ok).toBe(true);
      }
      return real(id);
    };
    const v = await adminView(env.deps, { accountId: NORA, extension: { type: 'jira:adminPage' } });
    expect(removed).toBe(true);
    expect(v.timeZone).toBe('America/Chicago');
    const cfg = await env.store.getConfig();
    expect(cfg.allowlist).toEqual(['acct-auto-2']);
    expect(((await env.kv.get(K.gate)) as { allowlist: string[]; timeZone: string }).allowlist).not.toContain('acct-auto-1');
    expect(((await env.kv.get(K.gate)) as { timeZone: string }).timeZone).toBe('America/Chicago');
  });

  it('2b: a page load saves the zone in the settings with one operation on the stored copy (no stale write)', async () => {
    const env = await makeEnv(withAllowlist());
    env.jira.users.set(NORA, { accountType: 'atlassian', displayName: 'Nora', timeZone: 'Asia/Tokyo' });
    await adminView(env.deps, { accountId: NORA, extension: { type: 'jira:adminPage' } });
    expect((await env.store.getConfig()).timeZone).toBe('Asia/Tokyo');
    expect(await env.kv.get(K.zone)).toBeUndefined();
  });

  it('2c: settings stored in today\'s shape (the zone inside cfg, no zone key) keep working with no migration', async () => {
    const env = await makeEnv(demoStoredConfig({ timeZone: 'America/New_York' }));
    expect(env.kv.keys(K.zone)).toEqual([]);
    expect((await env.store.getConfig()).timeZone).toBe('America/New_York');
    await loadEvents(env, earnedEvents());
    const b = new EventBuilder(T0 + 600_000, 'DEMO', 'u');
    b.reopen('HELP-1', PEOPLE.lin);
    await loadEvents(env, b.events);
    expect(((await env.kv.get(K.gate)) as { timeZone: string }).timeZone).toBe('America/New_York');
    expect((await runValidator(env.deps, payload('HELP-41', KESTREL))).errorMessage).toBe('Needs review again: HELP-1 was reopened by its requester at 4:00 AM EST.');
    // a zone saved under its own key then wins over the old one
    await env.kv.set(K.zone, 'Asia/Kolkata');
    expect((await env.store.getConfig()).timeZone).toBe('Asia/Kolkata');
  });

  it('2d: an admin action that waits on Jira (the permission check) edits the lists as stored after the wait', async () => {
    const env = await makeEnv(withAllowlist());
    const real = env.jira.hasAdminPermission.bind(env.jira);
    let once = false;
    env.jira.hasAdminPermission = async (id: string) => {
      if (!once) {
        once = true;
        const c = await env.store.getConfig();
        c.allowlist = ['acct-auto-2']; // another tab removed acct-auto-1 meanwhile
        await env.store.saveConfig(c);
      }
      return real(id);
    };
    const r = await adminAction(env.deps, { accountId: NORA, extension: { type: 'jira:adminPage' } }, { op: 'addGranter', accountId: 'acct-granter-2' });
    expect(r.ok).toBe(true);
    const cfg = await env.store.getConfig();
    expect(cfg.granters).toContain('acct-granter-2');
    expect(cfg.allowlist).toEqual(['acct-auto-2']);
  });

  it('2e: a Jira event that learns a name does not put a removed allowlist entry back', async () => {
    const env = await makeEnv(withAllowlist());
    env.jira.users.set('acct-partner', { accountType: 'app', displayName: 'Partner agent' });
    env.jira.issues.set('HELP-50', { id: '10050', key: 'HELP-50', projectKey: 'HELP', reporterId: PEOPLE.lin, statusName: 'In progress', assigneeId: null, requestTypeId: 'rt-sw', labels: [] });
    const real = env.jira.getUser.bind(env.jira);
    let once = false;
    env.jira.getUser = async (id: string) => {
      if (!once) {
        once = true;
        const c = await env.store.getConfig();
        c.allowlist = ['acct-auto-2'];
        await env.store.saveConfig(c);
      }
      return real(id);
    };
    const raw = { eventType: 'avi:jira:updated:issue', timestamp: String(T0 + 1000), issue: { id: '10050', key: 'HELP-50' }, changelog: { id: 'cl-1', items: [{ field: 'status', from: '1', to: '2', fromString: 'Waiting for support', toString: 'In progress' }] }, atlassianId: 'acct-partner', selfGenerated: false };
    await handleIssueEvent(env.deps, raw);
    expect(once).toBe(true);
    const cfg = await env.store.getConfig();
    expect(cfg.names['acct-partner']).toBe('Partner agent');
    expect(cfg.allowlist).toEqual(['acct-auto-2']);
  });

  it('2f: the viewer-name save on the Agents page keeps a concurrent removal', async () => {
    const env = await makeEnv(withAllowlist());
    env.jira.users.set('acct-viewer', { accountType: 'atlassian', displayName: 'Vee' });
    const real = env.jira.getUser.bind(env.jira);
    env.jira.getUser = async (id: string) => {
      const c = await env.store.getConfig();
      c.allowlist = ['acct-auto-2'];
      await env.store.saveConfig(c);
      return real(id);
    };
    await getRoster(env.deps, { accountId: 'acct-viewer', accountType: 'licensed' });
    const cfg = await env.store.getConfig();
    expect(cfg.names['acct-viewer']).toBe('Vee');
    expect(cfg.allowlist).toEqual(['acct-auto-2']);
  });
});

describe('LIVEFIX 1: a failed Jira lookup with healthy storage never refuses a person (EA-03, spec 5.3 row 8). Pinned, not changed', () => {
  it('1a: a never-seen account (no user-cache key was ever written) passes, logged, with no credit, while the lookup is down', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    expect(env.kv.keys('ul#')).toEqual([]); // the cache key for this closer was never written
    env.jira.failUserLookup = true;
    const d = await decideTransition(env.deps, payload('HELP-41', 'acct-never-seen'));
    expect(d.pass).toBe(true);
    expect(d.decisionRow).toBe(3);
    expect(d.row.reason).toBe('LOOKUP_FAILED_PASSED');
    expect(d.text).toBe(texts.PASS_LOOKUP_FAILED);
    expect(env.kv.keys('ul#')).toEqual([]); // and the outage cached nothing
  });
  it('1b: in the same outage a roster agent is refused, so the pass never reaches an agent', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.jira.failUserLookup = true;
    const d = await decideTransition(env.deps, payload('HELP-41', KESTREL));
    // Kestrel is a roster agent: no lookup is needed to know it (decision table row 4 to 7), and it has no grant for this ticket yet.
    expect(d.pass).toBe(false);
    expect(d.row.reason).toBeUndefined();
    const other = await decideTransition(env.deps, payload('HELP-9999', KESTREL));
    expect(other.pass).toBe(false);
    expect(other.decisionRow).toBe(4);
  });
});

// ---- the demo loader and Reset (items 4 to 7) ------------------------------------------------------------------------
const kestrelCfg = () => demoStoredConfig({ presetName: 'Standard', roster: [{ id: KESTREL, displayName: 'Kestrel', version: 'Model A v3' }], names: {}, scriptedActors: [], admins: [], granters: [], reviewers: {}, doneStatusIds: [] });
async function loaded() {
  const env = await makeEnv(kestrelCfg());
  const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
  return { env, r };
}
async function loadAll(env: Awaited<ReturnType<typeof makeEnv>>, max = 40) {
  let r = await loadDemo(env.deps, 'acct-installer', 'Pat');
  for (let i = 0; i < max && r.more; i++) r = await loadDemo(env.deps, 'acct-installer', 'Pat');
  return r;
}
async function resetAll(env: Awaited<ReturnType<typeof makeEnv>>, max = 40) {
  let r = await resetDemo(env.deps);
  for (let i = 0; i < max && r.more; i++) r = await resetDemo(env.deps);
  return r;
}

describe('LIVEFIX 4: Reset deletes by the immutable issue ID and re-reads each ticket first', () => {
  it('4a: the ID is recorded at creation and every delete goes by that ID, not by key', async () => {
    const { env, r } = await loaded();
    expect(r.ok).toBe(true);
    const cfg = await env.store.getConfig();
    expect(Object.keys(cfg.seedIds ?? {})).toHaveLength(60);
    const res = await resetAll(env);
    expect(res.ok).toBe(true);
    expect(env.jira.deletedRefs).toHaveLength(60);
    for (const ref of env.jira.deletedRefs) expect(ref).toMatch(/^1\d{4}$/); // 10001..., an ID, never HELP-n
  });
  it('4b: a ticket that was moved, retitled or lost its label before the delete is left alone and reported', async () => {
    const { env } = await loaded();
    env.jira.issues.get('HELP-5')!.projectKey = 'OTHER'; // moved to another project
    env.jira.issues.get('HELP-6')!.summary = 'Please reset my laptop'; // repurposed: retitled
    env.jira.issues.get('HELP-7')!.labels = []; // staff removed the label
    const res = await resetAll(env);
    expect(res.ok).toBe(true);
    expect(res.deletedIssues).toBe(57);
    for (const k of ['HELP-5', 'HELP-6', 'HELP-7']) {
      expect(env.jira.issues.has(k)).toBe(true);
      expect(res.message).toContain(k);
    }
    expect(res.message).toMatch(/3 request\(s\) were left alone/);
  });
  it('4c (R4 3): tickets with no recorded ID (keys only) are never deleted by key; they are named as left alone and Reset still finishes', async () => {
    const { env } = await loaded();
    const c = await env.store.getConfig();
    delete c.seedIds;
    delete c.seedLabelled;
    delete c.seedPhase;
    await env.store.saveConfig(c);
    const res = await resetAll(env);
    expect(res.ok).toBe(true);
    expect(env.jira.deletedRefs).toHaveLength(0);
    expect(res.message).toMatch(/60 request\(s\) were left alone/);
    expect(await env.store.loadEvents()).toHaveLength(0);
  });
});

describe('LIVEFIX 5: Load never makes a request twice and never leaves one unlabelled', () => {
  it('5c: a failed label call is retried on the next press; the request is not made again and ends up labelled', async () => {
    const env = await makeEnv(kestrelCfg());
    env.jira.failLabelFor.add('HELP-3');
    const first = await loadAll(env);
    expect(first.ok).toBe(false);
    expect(first.guided.join(' ')).toMatch(/did not accept their labels/);
    expect(env.jira.issues.get('HELP-3')?.labels).toEqual([]);
    expect((await env.store.getConfig()).demoLoadedAt).toBeNull(); // not projected while Kestrel could not find a ticket
    env.jira.failLabelFor.clear();
    const second = await loadAll(env);
    expect(second.ok).toBe(true);
    expect(env.jira.created).toHaveLength(60);
    for (const k of env.jira.created) expect(env.jira.issues.get(k)?.labels).toContain(SAMPLE_LABEL);
  });
  it('5d: a second Load or Reset while one runs is refused with a plain message; the lease runs out by itself', async () => {
    const env = await makeEnv(kestrelCfg());
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => { release = r; });
    const make = env.jira.createRequest.bind(env.jira);
    env.jira.createRequest = async (a) => {
      await gate;
      return make(a);
    };
    const running = loadDemo(env.deps, 'acct-installer', 'Pat');
    await new Promise((r) => setTimeout(r, 20));
    const second = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(second.ok).toBe(false);
    expect(second.message).toMatch(/already running/);
    const reset = await resetDemo(env.deps);
    expect(reset.ok).toBe(false);
    expect(reset.message).toMatch(/already running/);
    release();
    await running;
    // finished: the lease is gone, so the next press works
    expect((await resetDemo(env.deps)).message).not.toMatch(/already running/);
    // a call that died leaves a lease: it blocks for its time and then lapses
    await env.kv.set(K.lease, { op: 'load', id: 'dead', until: env.clock.t + 20_000 });
    expect((await loadDemo(env.deps, 'acct-installer', 'Pat')).message).toMatch(/already running/);
    env.clock.t += 31_000;
    expect((await loadDemo(env.deps, 'acct-installer', 'Pat')).message).not.toMatch(/already running/);
  });
});

describe('LIVEFIX 6: Reset never reports success with samples left', () => {
  it('6a: a failed read keeps the request on the list, says how many are left, and the next Reset finishes it', async () => {
    const { env } = await loaded();
    const id = (await env.store.getConfig()).seedIds!['HELP-5'] as string;
    env.jira.failGetIssue.add(id);
    const r = await resetAll(env);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/1 could not be deleted yet/);
    expect(Object.keys((await env.store.getConfig()).seedKeys)).toEqual(['HELP-5']);
    expect(env.jira.issues.has('HELP-5')).toBe(true);
    expect((await adminView(env.deps, { accountId: PEOPLE.nora })).demoLoaded).toBe(true);
    env.jira.failGetIssue.clear();
    const again = await resetAll(env);
    expect(again.ok).toBe(true);
    expect(env.jira.issues.has('HELP-5')).toBe(false);
    expect((await env.store.getConfig()).seedKeys).toEqual({});
  });
  it('6b: a failed delete is kept the same way', async () => {
    const { env } = await loaded();
    env.jira.failDeleteFor.add((await env.store.getConfig()).seedIds!['HELP-9'] as string);
    const r = await resetAll(env);
    expect(r.ok).toBe(false);
    expect(Object.keys((await env.store.getConfig()).seedKeys)).toEqual(['HELP-9']);
    env.jira.failDeleteFor.clear();
    expect((await resetAll(env)).ok).toBe(true);
    expect(env.jira.created.filter((k) => env.jira.issues.has(k))).toEqual([]);
  });
  it('6c: Reset is open as soon as anything was loaded, even a load that stopped part way', async () => {
    const env = await makeEnv(kestrelCfg());
    const make = env.jira.createRequest.bind(env.jira);
    env.jira.createRequest = async (a) => {
      env.clock.t += 5_000;
      return make(a);
    };
    const first = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(first.more).toBe(true);
    expect((await env.store.getConfig()).demoLoadedAt).toBeNull();
    env.jira.admins.add('acct-installer');
    expect((await adminView(env.deps, { accountId: 'acct-installer' })).demoLoaded).toBe(true);
  });
});

describe('LIVEFIX 7: a continuation always moves forward', () => {
  it('7a: Load does not replay its setup before each slice: slow setup is paid once', async () => {
    const env = await makeEnv(kestrelCfg());
    let myselfCalls = 0;
    env.jira.myself = async () => {
      myselfCalls += 1;
      env.clock.t += 13_000; // the setup alone uses more than a whole slice
      return { accountId: 'acct-app-self', displayName: 'Earned Autonomy' };
    };
    const make = env.jira.createRequest.bind(env.jira);
    env.jira.createRequest = async (a) => {
      env.clock.t += 1_000;
      return make(a);
    };
    const last = await loadAll(env, 30);
    expect(last.ok).toBe(true);
    expect(myselfCalls).toBe(1);
    expect(env.jira.created).toHaveLength(60);
  });
  it('7b: closing the history tickets moves past one that cannot be closed, and every call tries at least one new ticket', async () => {
    const env = await makeEnv(kestrelCfg());
    const slow = env.jira.getTransitions.bind(env.jira);
    const history = SEED_TICKETS.filter((t) => t.group === 'G').map((t) => t.key);
    let firstTries = 0;
    env.jira.getTransitions = async (key: string) => {
      env.clock.t += 6_000;
      if (key === history[0]) { // the first history ticket has no move into Done
        firstTries += 1;
        return [];
      }
      return slow();
    };
    const last = await loadAll(env, 40);
    expect(last.ok).toBe(true);
    expect(last.guided.join(' ')).toMatch(/could not be closed/);
    expect(firstTries).toBeLessThanOrEqual(2); // once to find Done, once to find In progress: not once per press
    const cfg = await env.store.getConfig();
    expect(cfg.seedPhase).toBe('done');
    expect((cfg.seedClosed ?? []).length).toBe(history.length - 1);
  });
  it('7c: Reset removes the demo records a slice at a time, with a budget, and finishes over several calls', async () => {
    const { env } = await loaded();
    expect((await env.store.loadEvents()).length).toBeGreaterThan(20);
    const mutate = env.store.mutate.bind(env.store);
    env.store.mutate = ((...a: Parameters<typeof mutate>) => {
      env.clock.t += 13_000;
      return mutate(...a);
    }) as typeof mutate;
    // delete the issues quickly so the time goes to the records
    const first = await resetDemo(env.deps);
    expect(first.more).toBe(true);
    const last = await resetAll(env, 40);
    expect(last.ok).toBe(true);
    expect(await env.store.loadEvents()).toHaveLength(0);
    expect(last.message).toMatch(/Demo reset: \d+ sample records and 60 SAMPLE requests deleted/);
  });
  it('7d: a load saved in today\'s shape (no phase, no IDs) keeps working: pressing Load again changes nothing that is done', async () => {
    const { env } = await loaded();
    const c = await env.store.getConfig();
    delete c.seedPhase; delete c.seedIds; delete c.seedLabelled; delete c.seedCloseTried;
    await env.store.saveConfig(c);
    const before = env.jira.created.length;
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(true);
    expect(env.jira.created).toHaveLength(before);
    expect(Object.keys((await env.store.getConfig()).seedKeys)).toHaveLength(60);
  });
});

// ---- Kestrel (items 3 and 7) -----------------------------------------------------------------------------------------
const SELF = 'acct-kestrel-self';
interface FakeTicket { assignee: string | null; labels: string[] }
function kestrelWorld(keys: string[], opts: { clock?: { t: number }; cost?: number } = {}) {
  const tickets = new Map<string, FakeTicket>(keys.map((k) => [k, { assignee: null, labels: ['EA-SAMPLE', 'EA-KESTREL'] }]));
  const log: string[] = [];
  const clock = opts.clock ?? { t: 1_000_000 };
  const tick = () => { clock.t += opts.cost ?? 0; };
  const jira: KestrelJira & { beforeAssign: (key: string) => void } = {
    beforeAssign: () => undefined,
    async selfId() { return SELF; },
    async searchKeys(jql) {
      // the search index is only a list of the tickets; it knows nothing newer than the ticket itself
      if (jql.includes('labels in')) return [];
      if (jql.includes('EA-KESTREL-WIP')) return [];
      if (jql.includes('status = "Ready for review"')) return keys.filter((k) => log.includes(`${k}:22`));
      return keys.filter((k) => !log.includes(`${k}:22`));
    },
    async readTicket(key) {
      log.push(`${key}:read`);
      tick();
      const t = tickets.get(key);
      return t ? { assigneeId: t.assignee, labels: [...t.labels] } : null;
    },
    async assignToSelf(key) {
      log.push(`${key}:mine`);
      tick();
      this.beforeAssign(key); // a person's own assign lands right here, between our read and our PUT
      const t = tickets.get(key) as FakeTicket;
      t.assignee = SELF;
      return { ok: true, message: '' };
    },
    async getTransitions() {
      return [{ id: '21', toName: 'In progress' }, { id: '22', toName: 'Ready for review' }, { id: '31', toName: 'Done' }];
    },
    async transition(key, id) {
      log.push(`${key}:${id}`);
      tick();
      return { ok: true, message: '' };
    },
  };
  return { jira, tickets, log, clock };
}

describe('LIVEFIX 3: Kestrel never takes a ticket a person holds', () => {
  it('3a: it reads the ticket itself right before it assigns, and a person\'s ticket is left alone, never assigned or moved', async () => {
    const w = kestrelWorld(['HELP-1', 'HELP-2']);
    w.tickets.get('HELP-1')!.assignee = 'acct-person'; // the search index has not caught up: it still lists HELP-1
    const r = await startWork(w.jira);
    expect(w.log.indexOf('HELP-2:read')).toBeLessThan(w.log.indexOf('HELP-2:mine'));
    expect(w.log.filter((l) => l.startsWith('HELP-1'))).toEqual(['HELP-1:read']);
    expect(w.tickets.get('HELP-1')!.assignee).toBe('acct-person');
    expect(r.refused).toEqual([{ issue: 'HELP-1', reason: 'HELP-1 is assigned to a person, so Kestrel left it alone.' }]);
    expect(r.worked).toBe(1);
  });
  it('3b: a ticket that lost the SAMPLE label is left alone', async () => {
    const w = kestrelWorld(['HELP-1']);
    w.tickets.get('HELP-1')!.labels = ['EA-KESTREL'];
    const r = await startWork(w.jira);
    expect(w.log).toEqual(['HELP-1:read']);
    expect(r.refused[0]?.reason).toMatch(/no longer carries the EA-SAMPLE label/);
  });
  it('3d: a ticket Kestrel already holds is worked as before, and an old history entry is not mistaken for a take-over', async () => {
    const w = kestrelWorld(['HELP-1']);
    const t = w.tickets.get('HELP-1')!;
    t.assignee = SELF;
    const r = await startWork(w.jira);
    expect(w.log.some((l) => l.includes('giveback'))).toBe(false);
    expect(r.worked).toBe(1);
    expect(t.assignee).toBe(SELF);
  });
});

describe('LIVEFIX 7 (Kestrel): a chain of calls carries on after the last ticket tried and ends', () => {
  const keys = Array.from({ length: 12 }, (_, i) => `HELP-${i + 1}`);
  it('7e: a refused ticket is not tried again by the next call, and a call that closed nothing does not stop the chain', async () => {
    const w = kestrelWorld(keys, { cost: 3_000 });
    // the first five tickets are held by people: the first call can only refuse them
    for (const k of keys.slice(0, 5)) w.tickets.get(k)!.assignee = 'acct-person';
    const calls: string[][] = [];
    const chain = await chainCalls(async (attempted) => {
      calls.push([...attempted]);
      return startWork(w.jira, () => w.clock.t, attempted);
    });
    expect(chain.complete).toBe(true);
    expect(chain.worked).toBe(7);
    expect(chain.refused.map((r) => r.issue)).toEqual(keys.slice(0, 5));
    expect(calls.length).toBeGreaterThan(1);
    for (const k of keys.slice(0, 5)) expect(w.log.filter((l) => l === `${k}:read`)).toHaveLength(1); // each refusal once, not once per call
  });
  it('7f: Retry my queue carries on after its refusals the same way', async () => {
    const w = kestrelWorld(keys, { cost: 3_000 });
    for (const k of keys) w.log.push(`${k}:22`); // all Ready for review
    let refusing = 0;
    const tr = w.jira.transition.bind(w.jira);
    w.jira.transition = async (key, id) => {
      if (id === '31' && refusing++ < 6) return { ok: false, message: 'Needs review: not yet trusted.' };
      return tr(key, id);
    };
    const chain = await chainCalls(async (attempted) => retryQueue(w.jira, () => w.clock.t, attempted));
    expect(chain.complete).toBe(true);
    expect(chain.refused).toHaveLength(6);
    expect(chain.worked).toBe(6);
    expect(refusing).toBe(12); // every ticket tried once, none twice
  });
  it('7g: every call tries at least one new ticket even when it has no time left, and the chain ends when nothing new is tried', async () => {
    const w = kestrelWorld(keys, { cost: 20_000 }); // one ticket costs more than a whole slice
    const chain = await chainCalls(async (attempted) => startWork(w.jira, () => w.clock.t, attempted));
    expect(chain.complete).toBe(true);
    expect(chain.worked).toBe(12);
    // a search that keeps listing a ticket nobody can move: the chain still ends
    const stuck = await chainCalls(async () => ({ ok: true, message: '', worked: 0, refused: [], more: true, attempted: [] }));
    expect(stuck.complete).toBe(false);
    expect(stuck.calls).toBe(1);
    const endless = await chainCalls(async (a) => ({ ok: true, message: '', worked: 0, refused: [], more: true, attempted: [`HELP-${a.length + 1}`] }), undefined, 5);
    expect(endless.complete).toBe(false);
    expect(endless.calls).toBe(5);
  });
});
