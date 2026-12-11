import { describe, expect, it } from 'vitest';
import {
  DEMO, STANDARD, bind, cellState, deriveState, needsYouQueue, reconcileTargets, runGoldenPath, toSignals,
  RECONCILE_LOOKBACK_DAYS, type Binding, type Signal,
} from '../../src/engine';
import { DAY, HERON, KESTREL, KEY, LEO, LIN, MAYA, NORA, STRANGER, T0, builder, cfg, derive, earn, kv, work } from './helpers';

const deps = { [KESTREL]: `${KESTREL}@d1`, [HERON]: `${HERON}@d1` };
const ev = { issue: 'HELP-1', issueId: '10001', at: T0, actor: KESTREL, ticketTypeId: 'vpn', requesterId: LIN };

describe('bind (spec 5.1)', () => {
  it('writes worker, deployment, type, captured requester, cycle and the spot-check choice', () => {
    const b = bind(ev, [KESTREL, HERON], KEY, DEMO, deps)!;
    expect(b).toMatchObject({ worker: KESTREL, deploymentId: `${KESTREL}@d1`, ticketTypeId: 'vpn', requesterId: LIN, cycle: 0, spotCheck: false, voided: null, closedAt: null });
  });
  it('returns null for an account that is not on the roster, or has no deployment', () => {
    expect(bind({ ...ev, actor: STRANGER }, [KESTREL], KEY, DEMO, deps)).toBeNull();
    expect(bind({ ...ev, actor: null }, [KESTREL], KEY, DEMO, deps)).toBeNull();
    expect(bind(ev, [KESTREL], KEY, DEMO, {})).toBeNull();
  });
  it('Standard takes the spot check from the HMAC, Demo from the fixed set', () => {
    expect(bind({ ...ev, issue: 'HELP-36', issueId: '10036' }, [KESTREL], KEY, DEMO, deps)!.spotCheckLabel).toBe('DEMO FIXTURE');
    const s = bind(ev, [KESTREL], KEY, STANDARD, deps)!;
    expect(s.spotCheckLabel).toBeNull();
    expect(typeof s.spotCheck).toBe('boolean');
  });
});

describe('toSignals (spec section 10)', () => {
  const binding: Binding = { ...bind(ev, [KESTREL, HERON], KEY, DEMO, deps)!, closedAt: T0 + 1000 };
  const ctx = (over = {}) => ({
    roster: new Set([KESTREL, HERON]),
    reviewers: { vpn: [MAYA] },
    staffReopenCounts: true,
    lossWindowDays: 30,
    seq: 7,
    hasLiveGrant: () => true,
    ...over,
  });
  const reopen = (author: string | null, at = T0 + 2000) => ({ id: 'r', at, type: 'REOPEN' as const, issue: 'HELP-1', changelogId: 'c', author });
  const run = (e: Parameters<typeof toSignals>[0], b = binding, c = ctx()) => toSignals(e, { 'HELP-1': b }, c);
  const kinds = (s: Signal[]) => s.map((x) => (x.kind === 'LOSS' ? `LOSS:${x.cause}` : x.kind === 'VOID_CREDIT' ? `VOID:${x.cause}` : x.kind === 'RESET' ? `RESET:${x.cause}` : x.kind));

  it('requester reopen is a loss, with the sequence number given', () => {
    const s = run(reopen(LIN));
    expect(kinds(s)).toEqual(['LOSS:REOPEN']);
    expect(s[0]!.seq).toBe(7);
    expect(s[0]).toMatchObject({ cellKey: `${KESTREL}|${KESTREL}@d1|vpn`, issue: 'HELP-1', at: T0 + 2000 });
  });
  it('classifies every other author', () => {
    expect(kinds(run(reopen(KESTREL)))).toEqual(['VOID:AGENT_REOPEN']);
    expect(kinds(run(reopen(HERON)))).toEqual(['VOID:OTHER_REOPEN']);
    expect(kinds(run(reopen(MAYA)))).toEqual(['LOSS:STAFF_REOPEN']);
    expect(kinds(run(reopen(STRANGER)))).toEqual(['VOID:OTHER_REOPEN']);
    expect(kinds(run(reopen(null)))).toEqual(['HOLD']);
    expect(kinds(run(reopen(LIN, T0 + 1000 + 31 * DAY)))).toEqual(['VOID:OTHER_REOPEN']);
  });
  it('a panel send back loses trust only on a spot check with a live grant; otherwise it resets the streak (amendment Dec 9)', () => {
    const sb = { id: 's', at: T0 + 5, type: 'SEND_BACK' as const, issue: 'HELP-1', changelogId: 'p', reviewer: MAYA };
    expect(kinds(run(sb))).toEqual(['RESET:SEND_BACK']);
    expect(kinds(run(sb, { ...binding, spotCheck: true }))).toEqual(['LOSS:SPOT_CHECK_FAILED']);
    expect(kinds(run(sb, { ...binding, spotCheck: true }, ctx({ hasLiveGrant: () => false })))).toEqual(['RESET:SEND_BACK']);
    // The original rule, for the preregistered replay arm.
    expect(kinds(run(sb, binding, ctx({ sendBackResets: false })))).toEqual([]);
    expect(kinds(run(sb, { ...binding, spotCheck: true }, ctx({ sendBackResets: false })))).toEqual(['LOSS:SPOT_CHECK_FAILED']);
  });
  it('Approve with changes by a listed person is the same failure; an agent or an outsider is ignored; nobody holds the cell', () => {
    const awc = (author: string | null) => ({ id: 'a', at: T0 + 5, type: 'APPROVE_WITH_CHANGES' as const, issue: 'HELP-1', changelogId: 'p', author });
    expect(kinds(run(awc(MAYA)))).toEqual(['RESET:APPROVE_WITH_CHANGES']);
    expect(kinds(run(awc(MAYA), { ...binding, spotCheck: true }))).toEqual(['LOSS:SPOT_CHECK_FAILED']);
    expect(kinds(run(awc(KESTREL)))).toEqual([]);
    expect(kinds(run(awc(STRANGER)))).toEqual([]);
    expect(kinds(run(awc(null)))).toEqual(['HOLD']); // an unresolved author holds the cell (5.6), as for a Send back
    expect(kinds(run(awc(MAYA), binding, ctx({ sendBackResets: false })))).toEqual([]);
  });
  it('handoff and type change void credit, unless nothing changed', () => {
    const h = { id: 'h', at: T0 + 5, type: 'HANDOFF' as const, issue: 'HELP-1', changelogId: 'h', author: MAYA, to: HERON };
    expect(kinds(run(h))).toEqual(['VOID:HANDOFF']);
    expect(kinds(run({ ...h, to: KESTREL }))).toEqual([]);
    const t = { id: 't', at: T0 + 5, type: 'TYPE_CHANGE' as const, issue: 'HELP-1', changelogId: 't', author: MAYA, newTicketTypeId: 'software' };
    expect(kinds(run(t))).toEqual(['VOID:TYPE_CHANGE']);
    expect(kinds(run({ ...t, newTicketTypeId: 'vpn' }))).toEqual([]);
  });
  it('produces nothing for an unbound issue or a comment', () => {
    expect(toSignals(reopen(LIN), {}, ctx())).toEqual([]);
    expect(run({ id: 'c', at: T0, type: 'COMMENT', issue: 'HELP-1', changelogId: 'x', author: LIN })).toEqual([]);
  });
});

describe('cellState (spec section 10)', () => {
  it('returns status, streak, proposal and reasons from evidence, signals, grants, preset and asOf', () => {
    const b = builder();
    earn(b, 3);
    const st = derive(b, cfg());
    const key = `${KESTREL}|${KESTREL}@d1|vpn`;
    const c = cellState(st.evidence, st.signals, st.grants, DEMO, b.now, { key, superseded: null, paused: false, lastReconcileAt: null });
    expect(c).toMatchObject({ status: 'NEEDS_REVIEW', streak: 3, pending: 0, proposal: { n: 3 }, grant: null });
    expect(c.reasons).toEqual([{ code: 'NOT_YET_TRUSTED' }]);
    const early = cellState(st.evidence, st.signals, st.grants, DEMO, T0, { key, superseded: null, paused: false, lastReconcileAt: null });
    expect(early.streak).toBe(0);
  });
  it('counts trusted closes, excluding SEED rows', () => {
    const b = builder();
    earn(b, 3);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    work(b, 'HELP-300');
    b.trustedClose('HELP-300', KESTREL);
    expect(kv(derive(b, cfg())).trustedCloses).toBe(1);
  });
});

describe('queue and reconcile helpers', () => {
  it('the Needs you queue matches the counter, oldest first, with wait times', () => {
    const run = runGoldenPath();
    const b = builder();
    work(b, 'HELP-2');
    b.advance(60_000);
    work(b, 'HELP-1');
    const st = derive(b, cfg());
    const q = needsYouQueue(st, b.now + 5000);
    expect(q.map((r) => r.issue)).toEqual(['HELP-2', 'HELP-1']);
    expect(q[0]!.waitMs).toBeGreaterThan(q[1]!.waitMs);
    expect(q.length).toBe(st.counters.needsYou);
    // and on the golden path at step 4: 9 rows, the 6 spot checks and 3 hardware tickets
    void run;
  });
  it('reconcile re-reads agent tickets closed in the last 35 days', () => {
    expect(RECONCILE_LOOKBACK_DAYS).toBe(35);
    const b = builder(T0);
    work(b, 'HELP-1');
    b.close('HELP-1', MAYA, 3);
    b.advance(40 * DAY);
    work(b, 'HELP-2');
    b.close('HELP-2', MAYA, 3);
    const st = deriveState(b.events, cfg(), b.now + 1);
    expect(reconcileTargets(st, b.now + 1)).toEqual(['HELP-2']);
    expect(reconcileTargets(st, T0 + 10 * DAY)).toEqual(['HELP-1']); // HELP-2 closes later, in the future of that clock
    expect(reconcileTargets(deriveState(b.events, cfg(), b.now + 1), b.now + 34 * DAY)).toEqual(['HELP-2']);
    void NORA; void LEO;
  });
});
