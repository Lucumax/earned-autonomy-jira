import { describe, expect, it } from 'vitest';
import { AGENTS, EventBuilder, PEOPLE, deriveState, demoConfig, isRepairCycle } from '../../src/engine';
import { getPanel, panelAction } from '../../src/forge/resolvers';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv } from './helpers';

const ctx = (accountId?: string) => ({ accountId, accountType: 'licensed' });
const credits = async (env: Awaited<ReturnType<typeof makeEnv>>, issue: string) =>
  (await env.store.readState(env.clock.t + 10 * 86_400_000)).state.signals.filter((s) => s.kind === 'CREDIT' && s.issue === issue).length;

type Env = Awaited<ReturnType<typeof makeEnv>>;
const move = (id: string, created: number, authorId: string, from: string, to: string) => ({
  id,
  created,
  authorId,
  authorType: 'atlassian' as const,
  items: [{ field: 'status', from: null, to: null, fromString: from, toString: to }],
});
/** What Jira holds for HELP-41: the history entries and the current status. */
function setLive(env: Env, entries: ReturnType<typeof move>[], statusName: string) {
  env.jira.issues.set('HELP-41', { id: '10041', key: 'HELP-41', projectKey: 'HELP', reporterId: PEOPLE.leo, statusName, assigneeId: KESTREL, requestTypeId: 'rt-vpn', labels: [] });
  env.jira.changelogs.set('HELP-41', entries);
}
const reopenId = async (env: Env) => {
  const ev = (await env.store.loadEvents()).filter((e) => e.type === 'REOPEN' && e.issue === 'HELP-41');
  const last = ev[ev.length - 1];
  return last && 'changelogId' in last ? last.changelogId : '';
};
/** The agent's close and the reopen that began the stored cycle, as Jira's history has them. */
const closeAndReopen = (rid: string, reopener: string = PEOPLE.leo) => [
  move('c1', T0 + 30_000, KESTREL, 'Ready for review', 'Done'),
  move(rid, T0 + 60_000, reopener, 'Done', 'Reopened'),
];

/** HELP-41: Kestrel (Trusted) closed it on its own authority (row 5) and its requester (or `reopener`) reopened it. */
async function reopenedEnv(opts: { reopener?: string; resubmit?: boolean; cfg?: Parameters<typeof demoStoredConfig>[0] } = {}) {
  const env = await makeEnv(demoStoredConfig(opts.cfg ?? {}));
  env.jira.actor = MAYA;
  env.jira.clock = () => env.clock.t;
  const evs = earnedEvents();
  const b = new EventBuilder(T0 + 60_000, 'DEMO', 'l3');
  b.trustedClose('HELP-41', KESTREL);
  b.reopen('HELP-41', opts.reopener ?? PEOPLE.leo);
  if (opts.resubmit) b.ready('HELP-41', KESTREL);
  await loadEvents(env, [...evs, ...b.events]);
  env.clock.t = T0 + 600_000;
  const rid = await reopenId(env);
  const hist = closeAndReopen(rid, opts.reopener ?? PEOPLE.leo);
  if (opts.resubmit) hist.push(move('r-sub', T0 + 90_000, KESTREL, 'Reopened', 'Ready for review'));
  setLive(env, hist, opts.resubmit ? 'Ready for review' : 'Reopened');
  return env;
}

describe('loop 3: the panel on an agent close its requester reopened', () => {
  it('Close after fixing is the action; Approve and Approve with changes are not offered', async () => {
    const env = await reopenedEnv();
    const p = await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-41' });
    expect(p.stage).toBe('REOPENED');
    expect(p.actions).toMatchObject({ closeAfterFixing: true, approve: false, approveWithChanges: false });
  });

  it('a normal waiting ticket keeps Approve and has no Close after fixing', async () => {
    const env = await reopenedEnv();
    const p = await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-35' });
    expect(p.actions).toMatchObject({ closeAfterFixing: false, approve: true });
  });

  it('the resolver refuses Approve here, and Close after fixing closes with no Approve written and no credit', async () => {
    const env = await reopenedEnv();
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' })).ok).toBe(false);
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'approveWithChanges', issueKey: 'HELP-41' })).ok).toBe(false);
    const before = await credits(env, 'HELP-41');
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'closeAfterFixing', issueKey: 'HELP-41' });
    expect(r.ok).toBe(true);
    expect(env.jira.transitionLog.filter((t) => t.key === 'HELP-41')).toHaveLength(1);
    const evs = (await env.store.loadEvents()).filter((e) => 'issue' in e && e.issue === 'HELP-41');
    expect(evs.filter((e) => e.type === 'APPROVE' || e.type === 'APPROVE_WITH_CHANGES')).toHaveLength(0);
    expect(evs.filter((e) => e.type === 'CLOSE' && 'approvalId' in e && e.approvalId)).toHaveLength(0);
    expect(await credits(env, 'HELP-41')).toBe(before);
  });

  it('Close after fixing is refused on a ticket the agent never closed, and for the requester', async () => {
    const env = await reopenedEnv();
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'closeAfterFixing', issueKey: 'HELP-35' })).ok).toBe(false);
    expect((await panelAction(env.deps, ctx(PEOPLE.leo), { action: 'closeAfterFixing', issueKey: 'HELP-41' })).ok).toBe(false);
  });

  it('the loss headline reads "needs review again", from the agent and type in the data', async () => {
    const env = await reopenedEnv();
    const p = await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-41' });
    expect(p.loss?.headline).toBe("Kestrel's VPN tickets need review again.");
  });
});

describe('loop 3: one repair predicate, zero credit by every path', () => {
  const creditsIn = (b: EventBuilder, issue: string) => deriveState(b.events, demoConfig(), b.now + 1_000).signals.filter((s) => s.kind === 'CREDIT' && s.issue === issue).length;
  /** Kestrel closed on its own authority (row 5); the requester Leo reopened. */
  function agentClosedAndReopened(by: string = PEOPLE.leo) {
    const b = new EventBuilder(Date.UTC(2026, 11, 7, 10, 0, 0), 'DEMO', 'rep');
    b.bind('HELP-700', AGENTS.kestrel, 'vpn', PEOPLE.leo);
    b.ready('HELP-700', AGENTS.kestrel);
    b.trustedClose('HELP-700', AGENTS.kestrel);
    b.reopen('HELP-700', by);
    return b;
  }
  const bindingOf = (b: EventBuilder) => deriveState(b.events, demoConfig(), b.now + 1_000).bindings['HELP-700'];

  it('the predicate: requester reopen of an agent close is a repair; so is a staff reopen while staffReopenCounts is on; an outsider or an untouched ticket is not', () => {
    expect(isRepairCycle(bindingOf(agentClosedAndReopened()))).toBe(true);
    expect(isRepairCycle(bindingOf(agentClosedAndReopened(PEOPLE.maya)))).toBe(true);
    expect(isRepairCycle(bindingOf(agentClosedAndReopened(PEOPLE.nora)))).toBe(false);
    const b = new EventBuilder(Date.UTC(2026, 11, 7, 10, 0, 0), 'DEMO', 'rep2');
    b.bind('HELP-700', AGENTS.kestrel, 'vpn', PEOPLE.lin);
    b.ready('HELP-700', AGENTS.kestrel);
    expect(isRepairCycle(bindingOf(b))).toBe(false);
  });

  it('path 1: the panel Approve and the close it triggers earn nothing in the repair cycle', () => {
    const b = agentClosedAndReopened();
    b.approveAndClose('HELP-700', PEOPLE.maya);
    expect(creditsIn(b, 'HELP-700')).toBe(0);
  });

  it('path 2: a plain Jira close followed by "Count this as an approval?" earns nothing and is rejected', () => {
    const b = agentClosedAndReopened();
    const close = b.close('HELP-700', PEOPLE.maya, 3, { native: true });
    b.countAsApproval('HELP-700', PEOPLE.maya, close.changelogId);
    const s = deriveState(b.events, demoConfig(), b.now + 1_000);
    expect(s.signals.filter((x) => x.kind === 'CREDIT' && x.issue === 'HELP-700')).toHaveLength(0);
    expect(s.rejected.some((r) => r.reason === 'NOT_CREDITED')).toBe(true);
  });

  it('path 3: the resolver refuses Count it on a repair close (and the panel does not offer it)', async () => {
    const env = await reopenedEnv();
    env.jira.actor = MAYA;
    await loadEvents(env, [
      (() => {
        const b = new EventBuilder(T0 + 120_000, 'DEMO', 'l3c');
        return b.close('HELP-41', MAYA, 3, { native: true });
      })(),
    ]);
    const p = await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-41' });
    expect(p.stage).toBe('CLOSED');
    expect(p.actions.countAsApproval).toBe(false);
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'countAsApproval', issueKey: 'HELP-41' })).ok).toBe(false);
    expect(await credits(env, 'HELP-41')).toBe(0);
  });

  it('an unrelated reopen of a later cycle is no repair: a person-closed ticket reopened again can still earn credit', () => {
    const b = agentClosedAndReopened();
    b.close('HELP-700', PEOPLE.maya, 3, { native: true }); // the repair close, cycle 1
    b.reopen('HELP-700', PEOPLE.leo); // Leo reopens Maya's close: this cycle follows a person's close
    expect(isRepairCycle(bindingOf(b))).toBe(false);
    b.approveAndClose('HELP-700', PEOPLE.maya);
    expect(creditsIn(b, 'HELP-700')).toBe(1);
  });

  it('row 14 is unchanged: an untouched ticket closed by hand still earns credit once the reviewer counts it', async () => {
    const b = new EventBuilder(Date.UTC(2026, 11, 7, 10, 0, 0), 'DEMO', 'row14b');
    b.bind('HELP-900', AGENTS.kestrel, 'vpn', PEOPLE.lin);
    b.ready('HELP-900', AGENTS.kestrel);
    const close = b.close('HELP-900', PEOPLE.maya, 3, { native: true });
    expect(creditsIn(b, 'HELP-900')).toBe(0);
    b.countAsApproval('HELP-900', PEOPLE.maya, close.changelogId);
    expect(creditsIn(b, 'HELP-900')).toBe(1);
  });
});

describe('finish R2: the repair policy holds in every waiting stage, with the live ticket checked first', () => {
  const closedOnce = async (env: Env) => env.jira.transitionLog.filter((t) => t.key === 'HELP-41' && t.as === 'user').length;

  it('stale cycle: a person has since closed and the requester reopened again, events lagging: refused, nothing moved', async () => {
    const env = await reopenedEnv();
    const rid = await reopenId(env);
    setLive(env, [...closeAndReopen(rid), move('c2', T0 + 120_000, MAYA, 'Reopened', 'Done'), move('r2', T0 + 150_000, PEOPLE.leo, 'Done', 'Reopened')], 'Reopened');
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'closeAfterFixing', issueKey: 'HELP-41' });
    expect(r).toEqual({ ok: false, message: 'This ticket changed. Reload the panel.' });
    expect(await closedOnce(env)).toBe(0);
  });

  it('already Done in Jira, or the reopen is not in its history: refused, nothing moved', async () => {
    const env = await reopenedEnv();
    const rid = await reopenId(env);
    setLive(env, closeAndReopen(rid), 'Done');
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'closeAfterFixing', issueKey: 'HELP-41' })).message).toBe('This ticket changed. Reload the panel.');
    setLive(env, [move('c1', T0 + 30_000, KESTREL, 'Ready for review', 'Done'), move('someone-else', T0 + 60_000, PEOPLE.leo, 'Done', 'Reopened')], 'Reopened');
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'closeAfterFixing', issueKey: 'HELP-41' })).message).toBe('This ticket changed. Reload the panel.');
    expect(await closedOnce(env)).toBe(0);
  });

  it('a person closed it last time, not the agent: refused; an unreadable history is a plain failure, not a pass', async () => {
    const env = await reopenedEnv();
    const rid = await reopenId(env);
    setLive(env, [move('c1', T0 + 30_000, MAYA, 'Ready for review', 'Done'), move(rid, T0 + 60_000, PEOPLE.leo, 'Done', 'Reopened')], 'Reopened');
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'closeAfterFixing', issueKey: 'HELP-41' })).message).toBe('This ticket changed. Reload the panel.');
    setLive(env, closeAndReopen(rid), 'Reopened');
    env.jira.failChangelog = true;
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'closeAfterFixing', issueKey: 'HELP-41' });
    expect(r.ok).toBe(false);
    expect(await closedOnce(env)).toBe(0);
  });

  it('a caller who is not a listed reviewer is refused, even with a live, matching history', async () => {
    const env = await reopenedEnv();
    expect((await panelAction(env.deps, ctx('acct-outsider'), { action: 'closeAfterFixing', issueKey: 'HELP-41' })).ok).toBe(false);
    expect(await closedOnce(env)).toBe(0);
  });

  it('after Kestrel resubmits the repaired ticket: no Approve offered, Approve refused (never a success), Close after fixing works and earns zero', async () => {
    const env = await reopenedEnv({ resubmit: true });
    const p = await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-41' });
    expect(p.stage).toBe('READY_FOR_REVIEW');
    expect(p.actions).toMatchObject({ approve: false, approveWithChanges: false, closeAfterFixing: true });
    expect((await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' })).ok).toBe(false);
    expect((await env.store.loadEvents()).filter((e) => e.type === 'APPROVE' && e.issue === 'HELP-41')).toHaveLength(0);
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'closeAfterFixing', issueKey: 'HELP-41' });
    expect(r.ok).toBe(true);
    expect(await credits(env, 'HELP-41')).toBe(0);
  });

  describe('a staff reopen of an agent close follows staffReopenCounts', () => {
    it('on: it is a repair cycle (no Approve, Close after fixing); the fold gives no credit either', async () => {
      const env = await reopenedEnv({ reopener: MAYA, cfg: { staffReopenCounts: true } });
      const p = await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-41' });
      expect(p.actions).toMatchObject({ approve: false, closeAfterFixing: true });
      expect((await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' })).ok).toBe(false);
      const b = new EventBuilder(Date.UTC(2026, 11, 7, 10, 0, 0), 'DEMO', 'staff-on');
      b.bind('HELP-701', AGENTS.kestrel, 'vpn', PEOPLE.leo);
      b.ready('HELP-701', AGENTS.kestrel);
      b.trustedClose('HELP-701', AGENTS.kestrel);
      b.reopen('HELP-701', PEOPLE.maya);
      b.approveAndClose('HELP-701', PEOPLE.maya);
      const s = deriveState(b.events, demoConfig(), b.now + 1_000);
      expect(isRepairCycle(s.bindings['HELP-701'])).toBe(true);
      expect(s.signals.filter((x) => x.kind === 'CREDIT' && x.issue === 'HELP-701')).toHaveLength(0);
    });
    it('off: it is not a repair cycle; Approve is offered and the repair can earn credit as before', async () => {
      const env = await reopenedEnv({ reopener: MAYA, cfg: { staffReopenCounts: false } });
      const p = await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-41' });
      expect(p.actions).toMatchObject({ approve: true, closeAfterFixing: false });
      const b = new EventBuilder(Date.UTC(2026, 11, 7, 10, 0, 0), 'DEMO', 'staff-off');
      b.bind('HELP-701', AGENTS.kestrel, 'vpn', PEOPLE.leo);
      b.ready('HELP-701', AGENTS.kestrel);
      b.trustedClose('HELP-701', AGENTS.kestrel);
      b.reopen('HELP-701', PEOPLE.maya);
      b.approveAndClose('HELP-701', PEOPLE.maya);
      const s = deriveState(b.events, { ...demoConfig(), staffReopenCounts: false }, b.now + 1_000);
      expect(isRepairCycle(s.bindings['HELP-701'])).toBe(false);
      expect(s.signals.filter((x) => x.kind === 'CREDIT' && x.issue === 'HELP-701')).toHaveLength(1);
    });
  });
});
