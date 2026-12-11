import { describe, expect, it } from 'vitest';
import { deriveState, declareVersion, type EngineEvent } from '../../src/engine';
import {
  DAY, HERON, KESTREL, LEO, LIN, MAYA, NORA, STRANGER, T0,
  agentCloser, builder, cfg, decide, derive, earn, kv, std, trustedWorld, work,
} from './helpers';

// A1: 5.5 grants, 5.6 loss signals, Hold, Pause, 5.8 versions, 5.9 edges.

function reopenWorld() {
  const w = trustedWorld();
  work(w.b, 'HELP-41', KESTREL, 'vpn', LEO);
  w.b.trustedClose('HELP-41', KESTREL);
  return w;
}

describe('5.6 loss of trust: a counted reopen', () => {
  it('the captured requester reopens within 30 days: back to Needs review, streak reset, reason written', () => {
    const { b, config } = reopenWorld();
    expect(kv(derive(b, config)).status).toBe('TRUSTED');
    b.reopen('HELP-41', LEO);
    const c = kv(derive(b, config));
    expect(c.status).toBe('NEEDS_REVIEW');
    expect(c.streak).toBe(0);
    expect(c.reasons[0]).toMatchObject({ code: 'LOST_TRUST', cause: 'REOPEN', issue: 'HELP-41' });
    expect(c.grant).toBeNull();
  });
  it('the loss is charged to the cell only, one ticket type at a time', () => {
    const w = trustedWorld();
    earn(w.b, 3, { type: 'software', prefix: 'SW' });
    w.b.grant(KESTREL, `${KESTREL}@d1`, 'software', MAYA);
    work(w.b, 'HELP-41', KESTREL, 'vpn', LEO);
    w.b.trustedClose('HELP-41', KESTREL);
    w.b.reopen('HELP-41', LEO);
    const st = derive(w.b, w.config);
    expect(kv(st, KESTREL, 'vpn').status).toBe('NEEDS_REVIEW');
    expect(kv(st, KESTREL, 'software').status).toBe('TRUSTED');
  });
  it('the 30-day window is inclusive of day 30 and not day 30 plus 1 ms (elapsed days, UTC)', () => {
    const inside = trustedWorld();
    work(inside.b, 'HELP-41', KESTREL, 'vpn', LEO);
    inside.b.trustedClose('HELP-41', KESTREL);
    const closedAt = inside.b.now - inside.b.step;
    inside.b.at(closedAt + 30 * DAY).reopen('HELP-41', LEO);
    expect(kv(derive(inside.b, inside.config)).status).toBe('NEEDS_REVIEW');

    const outside = trustedWorld();
    work(outside.b, 'HELP-41', KESTREL, 'vpn', LEO);
    outside.b.trustedClose('HELP-41', KESTREL);
    const closedAt2 = outside.b.now - outside.b.step;
    outside.b.at(closedAt2 + 30 * DAY + 1).reopen('HELP-41', LEO);
    const c = kv(derive(outside.b, outside.config));
    expect(c.status).toBe('TRUSTED'); // logged, not counted
    expect(c.lastLoss).toBeNull();
  });
  it('a reopen with no recorded close still counts (missing data never grants)', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    // the agent's close event was lost in delivery; only the reopen arrives
    b.reopen('HELP-41', LEO);
    expect(kv(derive(b, config)).status).toBe('NEEDS_REVIEW');
  });
  it('a listed reviewer\'s reopen counts the same, labelled staff reopen (probe 3)', () => {
    const { b, config } = reopenWorld();
    b.reopen('HELP-41', MAYA);
    const c = kv(derive(b, config));
    expect(c.status).toBe('NEEDS_REVIEW');
    expect(c.lastLoss).toMatchObject({ cause: 'STAFF_REOPEN', issue: 'HELP-41' });
    const d = decide(derive(b, config), config, 'HELP-41', agentCloser(KESTREL));
    expect(d.text).toContain('staff reopen');
  });
  it('with the staff-reopen rule off, a reviewer\'s reopen is logged only', () => {
    const w = reopenWorld();
    const config = cfg(undefined, { staffReopenCounts: false });
    w.b.reopen('HELP-41', MAYA);
    expect(kv(derive(w.b, config)).status).toBe('TRUSTED');
  });
  it('a person changing the agent\'s resolution is a loss', () => {
    const { b, config } = reopenWorld();
    b.resolutionChange('HELP-41', STRANGER);
    const c = kv(derive(b, config));
    expect(c.status).toBe('NEEDS_REVIEW');
    expect(c.lastLoss).toMatchObject({ cause: 'RESOLUTION_CHANGE', issue: 'HELP-41' });
  });
  it('a resolution change inside the close\'s own changelog entry is part of the close, not a loss (matched by changelog ID, not by time)', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    const close = b.trustedClose('HELP-41', KESTREL);
    const part = b.resolutionChange('HELP-41', STRANGER);
    b.events[b.events.length - 1] = { ...part, at: close.at, changelogId: close.changelogId };
    expect(kv(derive(b, config)).status).toBe('TRUSTED');
  });
  it('one loss per close: a resolution change then a reopen charge once', () => {
    const { b, config } = reopenWorld();
    b.resolutionChange('HELP-41', STRANGER);
    b.reopen('HELP-41', LEO);
    expect(derive(b, config).signals.filter((s) => s.kind === 'LOSS')).toHaveLength(1);
  });
});

describe('5.6 failed spot check', () => {
  it('Send back on a spot-checked ticket while the cell is Trusted is a loss', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-36');
    b.sendBack('HELP-36', MAYA);
    const c = kv(derive(b, config));
    expect(c.status).toBe('NEEDS_REVIEW');
    expect(c.lastLoss).toMatchObject({ cause: 'SPOT_CHECK_FAILED', issue: 'HELP-36' });
    const d = decide(derive(b, config), config, 'HELP-36', agentCloser(KESTREL));
    expect(d.code).toBe('LOST_TRUST:HELP-36');
    expect(d.text).toContain('failed a spot check');
  });
  it('Send back on an ordinary ticket is not a loss', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    b.sendBack('HELP-300', MAYA);
    expect(kv(derive(b, config)).status).toBe('TRUSTED');
  });
  it('Send back on a spot-checked ticket while the cell is not Trusted is not a loss', () => {
    const b = builder();
    work(b, 'HELP-36');
    b.sendBack('HELP-36', MAYA);
    expect(kv(derive(b, cfg())).lastLoss).toBeNull();
  });
  it('a Send back from someone who is not a listed reviewer is ignored', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-36');
    b.sendBack('HELP-36', STRANGER);
    expect(kv(derive(b, config)).status).toBe('TRUSTED');
  });
  it('a second reviewer, where one exists, checks a spot check: the granter\'s own Approve earns no credit', () => {
    const config = cfg(undefined, { reviewers: { vpn: [MAYA, NORA], hardware: [MAYA], software: [MAYA] } });
    const b = builder();
    earn(b, 3);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    work(b, 'HELP-36');
    b.approveAndClose('HELP-36', MAYA);
    work(b, 'HELP-37');
    b.approveAndClose('HELP-37', NORA);
    const st = derive(b, config);
    expect(kv(st).streak).toBe(4); // 3 earlier + HELP-37 by the second reviewer; HELP-36 by the granter does not count
  });
});

describe('5.6 not a loss', () => {
  it('the agent reopening its own ticket only voids pending credit', () => {
    const b = builder(T0);
    const [k] = earn(b, 1);
    const config = std();
    b.advance(DAY);
    b.reopen(k!, KESTREL);
    const st = deriveState(b.events, config, b.now + 30 * DAY);
    expect(kv(st).streak).toBe(0); // pending credit voided
    expect(kv(st).lastLoss).toBeNull(); // no loss
    expect(st.signals.some((s) => s.kind === 'VOID_CREDIT' && s.cause === 'AGENT_REOPEN')).toBe(true);
  });
  it('another app\'s reopen is logged, not a loss', () => {
    const { b, config } = reopenWorld();
    b.reopen('HELP-41', HERON);
    expect(kv(derive(b, config)).status).toBe('TRUSTED');
  });
  it('a reopen by an unrelated person is logged, not a loss', () => {
    const { b, config } = reopenWorld();
    b.reopen('HELP-41', STRANGER);
    expect(kv(derive(b, config)).status).toBe('TRUSTED');
  });
  it('an agent changing a resolution is ignored', () => {
    const { b, config } = reopenWorld();
    b.resolutionChange('HELP-41', HERON);
    expect(kv(derive(b, config)).status).toBe('TRUSTED');
  });
});

describe('5.6 regaining trust always needs a new grant', () => {
  it('after a loss, N new credits only make a proposal; a new grant is needed, and the old one stays dead', () => {
    const { b, config } = reopenWorld();
    b.reopen('HELP-41', LEO);
    earn(b, 3, { prefix: 'RE' });
    const mid = derive(b, config);
    expect(kv(mid).status).toBe('NEEDS_REVIEW');
    expect(kv(mid).proposal).not.toBeNull();
    expect(mid.grants[0]!.revokedAt).not.toBeNull();
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    const end = derive(b, config);
    expect(kv(end).status).toBe('TRUSTED');
    expect(end.grants).toHaveLength(2);
    expect(end.grants[0]!.revokedAt).not.toBeNull();
    expect(end.grants[1]!.revokedAt).toBeNull();
  });
});

describe('Hold: an event whose author cannot be resolved', () => {
  it('the cell acts as Needs review until a resolved copy of the event arrives (reconcile)', () => {
    const { b, config } = reopenWorld();
    const unresolved = b.reopen('HELP-41', null);
    expect(kv(derive(b, config)).status).toBe('HOLD');
    // reconcile reads paginated history and delivers the same changelog entry with its author
    const resolved: EngineEvent = { ...unresolved, id: 'recon-1', author: LEO } as EngineEvent;
    const events = [...b.events, resolved];
    const st = deriveState(events, config, b.now + 10);
    expect(kv(st).status).toBe('NEEDS_REVIEW'); // now it is a counted reopen
    expect(kv(st).lastLoss).toMatchObject({ cause: 'REOPEN' });
  });
  it('a resolved copy that turns out to be the agent\'s own reopen releases the Hold', () => {
    const { b, config } = reopenWorld();
    const unresolved = b.reopen('HELP-41', null);
    const resolved = { ...unresolved, id: 'recon-2', author: KESTREL } as EngineEvent;
    const st = deriveState([...b.events, resolved], config, b.now + 10);
    expect(kv(st).status).toBe('TRUSTED');
  });
  it('unresolved resolution changes and send backs hold the cell too', () => {
    const a = reopenWorld();
    a.b.resolutionChange('HELP-41', null);
    expect(kv(derive(a.b, a.config)).status).toBe('HOLD');
    const c = trustedWorld();
    work(c.b, 'HELP-36');
    c.b.sendBack('HELP-36', null);
    expect(kv(derive(c.b, c.config)).status).toBe('HOLD');
  });
  it('stale state is a Hold too (Standard, reconcile older than 26 hours)', () => {
    const b = builder(T0);
    earn(b, 10, { gap: DAY });
    b.advance(15 * DAY);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    const config = std();
    expect(kv(derive(b, config)).status).toBe('HOLD'); // never reconciled
    b.reconcile();
    expect(kv(derive(b, config)).status).toBe('TRUSTED');
    expect(kv(deriveState(b.events, config, b.now + 25 * 3_600_000)).status).toBe('TRUSTED');
    expect(kv(deriveState(b.events, config, b.now + 27 * 3_600_000)).status).toBe('HOLD');
  });
});

describe('5.2 Pause', () => {
  it('only granters may pause or resume; both are logged; resume restores only still-valid grants', () => {
    const { b, config } = trustedWorld();
    b.pause(STRANGER); // not a granter
    b.pause(KESTREL); // an agent
    let st = derive(b, config);
    expect(kv(st).status).toBe('TRUSTED');
    expect(st.pauseLog).toHaveLength(0);
    b.pause(MAYA);
    st = derive(b, config);
    expect(kv(st).status).toBe('PAUSED');
    expect(st.pauseLog).toEqual([{ at: expect.any(Number), by: MAYA, action: 'PAUSE' }]);
    b.resume(STRANGER);
    expect(kv(derive(b, config)).status).toBe('PAUSED');
    b.resume(MAYA);
    st = derive(b, config);
    expect(kv(st).status).toBe('TRUSTED');
    expect(st.pauseLog.map((p) => p.action)).toEqual(['PAUSE', 'RESUME']);
  });
  it('resume does not revive a grant that died while paused', () => {
    const { b, config } = trustedWorld();
    b.pause(MAYA);
    b.declare(KESTREL, 'Model A v4', NORA);
    b.resume(MAYA);
    expect(kv(derive(b, config)).status).toBe('NEEDS_REVIEW');
  });
  it('a loss while paused ends trust', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    b.trustedClose('HELP-41', KESTREL);
    b.pause(MAYA);
    b.reopen('HELP-41', LEO);
    b.resume(MAYA);
    expect(kv(derive(b, config)).status).toBe('NEEDS_REVIEW');
  });
  it('a grant is refused while paused', () => {
    const b = builder();
    earn(b, 3);
    b.pause(MAYA);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    const st = derive(b, cfg());
    expect(st.grants).toHaveLength(0);
    expect(st.rejected.some((r) => r.type === 'GRANT' && r.reason === 'PAUSED')).toBe(true);
  });
});

describe('5.5 grant validity inside the fold', () => {
  it('rejects a grant by a non-granter, an agent, or with no proposal', () => {
    const b = builder();
    earn(b, 3);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', STRANGER);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', KESTREL);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', null);
    b.grant(KESTREL, `${KESTREL}@d1`, 'hardware', MAYA); // no credits in Hardware
    const st = derive(b, cfg());
    expect(st.grants).toHaveLength(0);
    const reasons = st.rejected.filter((r) => r.type === 'GRANT').map((r) => r.reason).sort();
    expect(reasons).toEqual(['AGENT_WRITTEN', 'NOT_GRANTER', 'NOT_GRANTER', 'NO_PROPOSAL']);
  });
  it('the record keeps the granter, the N keys, the deployment, the rules version, the accepted-risk sentence and a 90-day expiry (Standard)', () => {
    const b = builder(T0);
    const keys = earn(b, 10, { gap: DAY });
    b.advance(15 * DAY);
    const at = b.now;
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    const g = derive(b, std()).grants[0]!;
    expect(g).toMatchObject({
      grantedBy: MAYA,
      deploymentId: `${KESTREL}@d1`,
      ticketTypeId: 'vpn',
      n: 10,
      rulesVersion: 'rules-v3',
      acceptedRisk: '10 reviews is a small sample, so spot checks continue',
      expiresAt: at + 90 * DAY,
    });
    expect(g.keys).toEqual(keys);
  });
  it('Demo grants never expire', () => {
    const { b, config } = trustedWorld();
    const g = derive(b, config).grants[0]!;
    expect(g.expiresAt).toBeNull();
    expect(g.acceptedRisk).toBe('3 reviews is a small sample, so spot checks continue');
    expect(kv(deriveState(b.events, config, b.now + 3650 * DAY)).status).toBe('TRUSTED');
  });
  it('a second grant while already Trusted is rejected', () => {
    const { b, config } = trustedWorld();
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    const st = derive(b, config);
    expect(st.grants).toHaveLength(1);
    expect(st.rejected.some((r) => r.reason === 'ALREADY_TRUSTED')).toBe(true);
  });
  it('Standard: grant expiry at 90 days is a loss and resets the streak', () => {
    const b = builder(T0);
    earn(b, 10, { gap: DAY });
    b.advance(15 * DAY);
    const at = b.now;
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    b.at(at + 89 * DAY).reconcile();
    const config = std();
    expect(kv(deriveState(b.events, config, at + 89 * DAY + 5000)).status).toBe('TRUSTED');
    const late = deriveState(b.events, config, at + 91 * DAY);
    expect(kv(late).status).toBe('NEEDS_REVIEW');
    expect(kv(late).reasons[0]).toMatchObject({ code: 'EXPIRED' });
    expect(kv(late).streak).toBe(0);
  });
});

describe('5.8 versions', () => {
  it('declareVersion gives a fresh ID per declaration, including a rollback to an old version string', () => {
    const k = { id: KESTREL };
    const d1 = declareVersion(k, 'Model A v3', 0, []);
    const d2 = declareVersion(k, 'Model A v4', 10, [d1]);
    const d3 = declareVersion(k, 'Model A v3', 20, [d1, d2]);
    expect(new Set([d1.id, d2.id, d3.id]).size).toBe(3);
    expect(d3.version).toBe(d1.version);
    expect(d3.seq).toBe(3);
  });
  it('in one atomic update every old grant of the agent stops on every ticket type; other agents are untouched', () => {
    const w = trustedWorld();
    earn(w.b, 3, { type: 'software', prefix: 'SW' });
    w.b.grant(KESTREL, `${KESTREL}@d1`, 'software', MAYA);
    earn(w.b, 3, { agent: HERON, prefix: 'HR' });
    w.b.grant(HERON, `${HERON}@d1`, 'vpn', MAYA);
    const before = derive(w.b, w.config);
    expect(kv(before, KESTREL, 'vpn').status).toBe('TRUSTED');
    expect(kv(before, KESTREL, 'software').status).toBe('TRUSTED');
    w.b.declare(KESTREL, 'Model A v4', NORA);
    const after = derive(w.b, w.config);
    for (const t of ['vpn', 'hardware', 'software']) expect(kv(after, KESTREL, t).status).toBe('NEEDS_REVIEW');
    expect(kv(after, KESTREL, 'vpn').reasons[0]).toMatchObject({ code: 'NEW_VERSION', version: 'Model A v4' });
    expect(kv(after, KESTREL, 'software').reasons[0]).toMatchObject({ code: 'NEW_VERSION' });
    for (const t of ['vpn', 'hardware', 'software']) {
      expect(kv(after, HERON, t)).toEqual(kv(before, HERON, t));
    }
    expect(after.grants.filter((g) => g.agentId === KESTREL).every((g) => g.revokedAt !== null)).toBe(true);
  });
  it('in-flight tickets go to review', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    b.declare(KESTREL, 'Model A v4', NORA);
    const st = derive(b, config);
    expect(st.tickets['HELP-300']).toMatchObject({ sentToReview: true, label: 'Needs review' });
    expect(decide(st, config, 'HELP-300', agentCloser(KESTREL)).code).toBe('NEW_VERSION');
  });
  it('a rollback to an old version string gets a new ID and never revives a grant', () => {
    const { b, config } = trustedWorld();
    b.declare(KESTREL, 'Model A v4', NORA);
    b.declare(KESTREL, 'Model A v3', NORA); // rollback to the version string that was granted
    const st = derive(b, config);
    const ids = st.deployments.filter((d) => d.agentId === KESTREL).map((d) => d.id);
    expect(new Set(ids).size).toBe(3);
    expect(st.currentDeployments[KESTREL]).toBe(ids[2]);
    expect(kv(st).status).toBe('NEEDS_REVIEW');
    expect(kv(st).grant).toBeNull();
    // a grant event written for the old deployment is refused
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    const st2 = derive(b, config);
    expect(st2.rejected.some((r) => r.reason === 'NOT_CURRENT_DEPLOYMENT')).toBe(true);
    expect(kv(st2).status).toBe('NEEDS_REVIEW');
  });
  it('later reopens of old closes count against the old deployment', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    b.trustedClose('HELP-41', KESTREL); // closed under deployment 1
    b.declare(KESTREL, 'Model A v4', NORA);
    const dep2 = `${KESTREL}@d2`;
    earn(b, 3, { prefix: 'V4' });
    b.grant(KESTREL, dep2, 'vpn', MAYA);
    expect(kv(derive(b, config)).status).toBe('TRUSTED');
    b.reopen('HELP-41', LEO);
    const st = derive(b, config);
    expect(kv(st).status).toBe('TRUSTED'); // the new deployment is untouched
    const oldCell = st.cells[`${KESTREL}|${KESTREL}@d1|vpn`]!;
    expect(oldCell.lastLoss).toMatchObject({ cause: 'REOPEN', issue: 'HELP-41' });
  });
  it('only an admin\'s declaration counts; people who are not admins and agents cannot declare', () => {
    const { b, config } = trustedWorld();
    b.declare(KESTREL, 'Model A v4', STRANGER);
    b.declare(KESTREL, 'Model A v4', KESTREL);
    b.declare(KESTREL, 'Model A v4', null);
    const st = derive(b, config);
    expect(st.deployments.filter((d) => d.agentId === KESTREL)).toHaveLength(1);
    expect(kv(st).status).toBe('TRUSTED');
  });
  it('declaring a version for an unknown agent is rejected', () => {
    const { b, config } = trustedWorld();
    b.declare('acct-nobody', 'v1', NORA);
    expect(derive(b, config).rejected.some((r) => r.reason === 'UNKNOWN_AGENT')).toBe(true);
  });
});

describe('misconfiguration never lets an agent write trust', () => {
  it('an agent mistakenly listed as a reviewer, granter or admin still cannot approve, grant or declare', () => {
    const config = cfg(undefined, {
      reviewers: { vpn: [KESTREL, MAYA], hardware: [MAYA], software: [MAYA] },
      granters: [MAYA, KESTREL],
      admins: [NORA, KESTREL],
    });
    const b = builder();
    for (let i = 1; i <= 3; i++) {
      work(b, `HELP-${i}`);
      b.approveAndClose(`HELP-${i}`, KESTREL); // an agent's Approve and an agent's close
    }
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', KESTREL);
    b.declare(KESTREL, 'Model A v9', KESTREL);
    const st = derive(b, config);
    expect(kv(st).streak).toBe(0);
    expect(st.grants).toHaveLength(0);
    expect(st.deployments.filter((d) => d.agentId === KESTREL)).toHaveLength(1);
  });
});

describe('5.9 events and edge cases', () => {
  it('duplicates are keyed by issue, changelog id and signal type: a duplicate reopen is one loss', () => {
    const { b, config } = reopenWorld();
    const r = b.reopen('HELP-41', LEO);
    const once = derive(b, config);
    const twice = deriveState([...b.events, r, { ...r, id: 'redelivered' }], config, b.now + 1);
    expect(twice).toEqual(once);
    expect(once.signals.filter((s) => s.kind === 'LOSS')).toHaveLength(1);
  });
  it('the same changelog id with another signal type is a different signal', () => {
    const { b, config } = reopenWorld();
    const r = b.reopen('HELP-41', LEO);
    const rc = { type: 'RESOLUTION_CHANGE' as const, id: 'x1', at: r.at + 1, issue: 'HELP-41', changelogId: r.changelogId, author: STRANGER };
    const st = deriveState([...b.events, rc], config, b.now + 1);
    expect(st.signals.filter((s) => s.kind === 'LOSS').length).toBeGreaterThanOrEqual(1);
  });
  it('a close landing before a reopen is processed is flagged; the reopen then ends trust', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    b.trustedClose('HELP-41', KESTREL);
    work(b, 'HELP-43');
    // the reopen happened at t1, but was processed after the agent's next close at t2 > t1
    const t1 = b.now;
    b.at(t1 + 5000);
    b.trustedClose('HELP-43', KESTREL);
    const late = { type: 'REOPEN' as const, id: 'zz-late', at: t1, issue: 'HELP-41', changelogId: 'cl-late', author: LEO };
    const st = deriveState([...b.events, late], config, b.now + 1);
    expect(kv(st).status).toBe('NEEDS_REVIEW');
    expect(st.evidence.find((r) => r.issue === 'HELP-43')!.flag).toBe('CLOSE_AFTER_LOSS');
    expect(st.evidence.find((r) => r.issue === 'HELP-41')!.flag).toBeUndefined();
  });
  it('the version check ends a reopen-grant race at Needs review either way (event-time ordering)', () => {
    const b = builder();
    earn(b, 3);
    const tGrant = b.now + 1000;
    // reopen of an earlier close processed after the grant was written but timestamped before it
    const lateReopen = { type: 'REOPEN' as const, id: 'zz-r', at: tGrant - 10, issue: 'HELP-101', changelogId: 'cl-r', author: LIN };
    b.at(tGrant).grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    const st = deriveState([...b.events, lateReopen], cfg(), tGrant + 10);
    expect(kv(st).status).toBe('NEEDS_REVIEW');
    expect(st.grants).toHaveLength(0);
  });
  it('events after asOf are not read', () => {
    const { b, config } = reopenWorld();
    const t = b.now;
    b.reopen('HELP-41', LEO);
    expect(kv(deriveState(b.events, config, t - 1)).status).toBe('TRUSTED');
    expect(kv(deriveState(b.events, config, t + 100)).status).toBe('NEEDS_REVIEW');
  });
  it('a reopen after a counted reopen starts a new cycle; the cycle is up by one per reopen', () => {
    const { b, config } = reopenWorld();
    b.reopen('HELP-41', LEO);
    b.reopen('HELP-41', KESTREL);
    expect(derive(b, config).bindings['HELP-41']!.cycle).toBe(2);
  });
  it('one worker and one type per ticket: a second agent acting on a bound ticket does not rebind it', () => {
    const b = builder();
    work(b, 'HELP-1', KESTREL);
    b.bind('HELP-1', HERON, 'vpn', LIN);
    const st = derive(b, cfg());
    expect(st.bindings['HELP-1']!.worker).toBe(KESTREL);
    expect(st.rejected.some((r) => r.reason === 'ALREADY_BOUND')).toBe(true);
  });
  it('a discovered app account joins the roster at Needs review', () => {
    const b = builder();
    b.rosterDiscovered('acct-newbie', 'Newbie', 'v0.1');
    work(b, 'HELP-1', 'acct-newbie');
    const st = derive(b, cfg());
    expect(st.roster.map((a) => a.id)).toContain('acct-newbie');
    expect(kv(st, 'acct-newbie').status).toBe('NEEDS_REVIEW');
    expect(st.bindings['HELP-1']!.worker).toBe('acct-newbie');
  });
  it('Demo scope: events outside the sample project never count', () => {
    const b = builder();
    work(b, 'OTHER-1');
    b.approveAndClose('OTHER-1', MAYA);
    const st = derive(b, cfg());
    expect(st.bindings['OTHER-1']).toBeUndefined();
    expect(st.rejected.some((r) => r.reason === 'OUT_OF_SCOPE')).toBe(true);
  });
});
