import { describe, expect, it } from 'vitest';
import { credit, deriveState, type EngineEvent, type Signal } from '../../src/engine';
import { DEMO, STANDARD } from '../../src/engine';
import { DAY, HERON, KESTREL, LIN, MAYA, NORA, STRANGER, T0, builder, cfg, derive, earn, kv, std, work } from './helpers';

// A1: 5.4 credit conditions 1 to 5 and every "no credit" case.

describe('5.4 credit: the happy path', () => {
  it('one credit when the bound worker worked it, a listed reviewer approved and closed, and nothing reopened', () => {
    const b = builder();
    earn(b, 2);
    const st = derive(b, cfg());
    expect(kv(st).streak).toBe(2);
    expect(kv(st).proposal).toBeNull();
    expect(st.evidence.filter((r) => r.decisionRow === 3)).toHaveLength(2);
  });
  it('N credits make a proposal that lists the earning keys', () => {
    const b = builder();
    const keys = earn(b, 3);
    const c = kv(derive(b, cfg()));
    expect(c.status).toBe('NEEDS_REVIEW');
    expect(c.proposal).toEqual({ n: 3, keys });
  });
});

describe('5.4 condition 1: the bound worker worked it from binding to close', () => {
  it('a handoff to another account voids credit', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.handoff('HELP-1', MAYA, HERON);
    b.approveAndClose('HELP-1', MAYA);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('a type change voids credit', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.typeChange('HELP-1', MAYA, 'software');
    b.approveAndClose('HELP-1', MAYA);
    expect(kv(derive(b, cfg())).streak).toBe(0);
    expect(kv(derive(b, cfg()), KESTREL, 'software').streak).toBe(0);
  });
  it('a ticket with no binding earns nothing', () => {
    const b = builder();
    b.approveAndClose('HELP-1', MAYA);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('credit() reports condition 1 for a voided binding and for a wrong worker', () => {
    const b = builder();
    work(b, 'HELP-1');
    const st = derive(b, cfg());
    const binding = { ...st.bindings['HELP-1']! };
    const ctx = { reviewers: [MAYA], roster: [KESTREL, HERON], grants: [] };
    const close = { issue: 'HELP-1', closer: MAYA, at: T0 + 10, cycle: 0, worker: KESTREL, deploymentId: binding.deploymentId, ticketTypeId: 'vpn' };
    const approval = { reviewer: MAYA, at: T0 + 5, panelActionId: 'p', cycle: 0 };
    expect(credit(binding, approval, close, [], DEMO, T0 + 20, ctx).credited).toBe(true);
    expect(credit({ ...binding, voided: { reason: 'HANDOFF', at: T0 } }, approval, close, [], DEMO, T0 + 20, ctx).failed).toBe(1);
    expect(credit(binding, approval, { ...close, worker: HERON }, [], DEMO, T0 + 20, ctx).failed).toBe(1);
    expect(credit(null, approval, close, [], DEMO, T0 + 20, ctx).failed).toBe(1);
  });
});

describe('5.4 condition 2: a listed reviewer\'s panel Approve matches the close in the same cycle', () => {
  it('no Approve, no credit (a native close)', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.close('HELP-1', MAYA, 3);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('Approve with changes earns nothing', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.approveWithChanges('HELP-1', MAYA);
    b.close('HELP-1', MAYA, 3);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('Send back earns nothing and wipes a pending Approve', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.approve('HELP-1', MAYA);
    b.sendBack('HELP-1', MAYA);
    b.close('HELP-1', MAYA, 3);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('a comment, even "Approved by Maya", earns nothing', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.comment('HELP-1', MAYA, 'Approved by Maya');
    b.close('HELP-1', MAYA, 3);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('an agent-written Approve and an agent close earn nothing', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.approve('HELP-1', KESTREL);
    b.close('HELP-1', KESTREL, 5);
    const st = derive(b, cfg());
    expect(kv(st).streak).toBe(0);
    expect(st.rejected.some((r) => r.reason === 'AGENT_WRITTEN')).toBe(true);
  });
  it('an Approve by a person who is not a listed reviewer earns nothing', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.approveAndClose('HELP-1', STRANGER);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('the Approve must be by the person who closed it', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.approve('HELP-1', MAYA);
    b.close('HELP-1', NORA, 3);
    expect(kv(derive(b, cfg({ ...DEMO }, { reviewers: { vpn: [MAYA, NORA] } }))).streak).toBe(0);
  });
  it('an Approve from an earlier closure cycle does not match a later close', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.approve('HELP-1', MAYA, 0);
    b.close('HELP-1', STRANGER, 3); // closed without credit
    b.reopen('HELP-1', KESTREL); // the agent reopens its own ticket: cycle 1, not a loss
    b.close('HELP-1', MAYA, 3); // a later native close by a reviewer, no new Approve
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('an Approve that carries a stale cycle does not match', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.approve('HELP-1', MAYA, 7);
    b.close('HELP-1', MAYA, 3);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('an Approve after the close does not match', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.close('HELP-1', MAYA, 3);
    b.approve('HELP-1', MAYA);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('credit() reports condition 2 failures', () => {
    const b = builder();
    work(b, 'HELP-1');
    const st = derive(b, cfg());
    const binding = st.bindings['HELP-1']!;
    const ctx = { reviewers: [MAYA], roster: [KESTREL], grants: [] };
    const close = { issue: 'HELP-1', closer: MAYA, at: T0 + 10, cycle: 0, worker: KESTREL, deploymentId: binding.deploymentId, ticketTypeId: 'vpn' };
    const ok = { reviewer: MAYA, at: T0 + 5, panelActionId: 'p', cycle: 0 };
    expect(credit(binding, null, close, [], DEMO, T0 + 20, ctx).failed).toBe(2);
    expect(credit(binding, { ...ok, reviewer: STRANGER }, close, [], DEMO, T0 + 20, ctx).failed).toBe(2);
    expect(credit(binding, { ...ok, cycle: 1 }, close, [], DEMO, T0 + 20, ctx).failed).toBe(2);
    expect(credit(binding, { ...ok, at: T0 + 11 }, close, [], DEMO, T0 + 20, ctx).failed).toBe(2);
    expect(credit(binding, ok, { ...close, closer: KESTREL }, [], DEMO, T0 + 20, ctx).failed).toBe(2);
  });
});

describe('5.4 condition 3: the reviewer is not the captured requester', () => {
  it('no credit when the same person filed the ticket and approves it', () => {
    const b = builder();
    work(b, 'HELP-1', KESTREL, 'vpn', MAYA);
    b.approveAndClose('HELP-1', MAYA);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('credit() reports condition 3', () => {
    const b = builder();
    work(b, 'HELP-1', KESTREL, 'vpn', MAYA);
    const st = derive(b, cfg());
    const binding = st.bindings['HELP-1']!;
    const close = { issue: 'HELP-1', closer: MAYA, at: T0 + 10, cycle: 0, worker: KESTREL, deploymentId: binding.deploymentId, ticketTypeId: 'vpn' };
    const v = credit(binding, { reviewer: MAYA, at: T0 + 5, panelActionId: 'p', cycle: 0 }, close, [], DEMO, T0 + 20, { reviewers: [MAYA], roster: [KESTREL], grants: [] });
    expect(v.failed).toBe(3);
  });
});

describe('5.4 condition 4: no counted reopen or resolution change by a person within W days', () => {
  it('Standard: credit is pending for 14 days, then counts', () => {
    const b = builder(T0);
    earn(b, 1);
    const closeAt = b.now;
    const config = std();
    const day13 = deriveStateAt(b, config, closeAt + 13 * DAY);
    expect(kv(day13)).toMatchObject({ streak: 0, pending: 1 });
    const day15 = deriveStateAt(b, config, closeAt + 15 * DAY);
    expect(kv(day15)).toMatchObject({ streak: 1, pending: 0 });
  });
  it('a counted reopen inside the window means no credit, and a loss', () => {
    const b = builder(T0);
    const [k] = earn(b, 1);
    b.advance(2 * DAY);
    b.reopen(k!, LIN);
    const st = deriveStateAt(b, std(), b.now + 30 * DAY);
    expect(kv(st)).toMatchObject({ streak: 0, pending: 0, status: 'NEEDS_REVIEW' });
    expect(kv(st).lastLoss).toMatchObject({ cause: 'REOPEN', issue: k });
  });
  it('a person changing the resolution inside the window means no credit', () => {
    const b = builder(T0);
    const [k] = earn(b, 1);
    b.advance(3 * DAY);
    b.resolutionChange(k!, STRANGER);
    const st = deriveStateAt(b, std(), b.now + 30 * DAY);
    expect(kv(st).streak).toBe(0);
    expect(kv(st).lastLoss).toMatchObject({ cause: 'RESOLUTION_CHANGE' });
  });
  it('credit() reports condition 4 when a loss signal for the issue landed inside the window', () => {
    const b = builder();
    work(b, 'HELP-1');
    const st = derive(b, cfg(STANDARD));
    const binding = st.bindings['HELP-1']!;
    const key = `${KESTREL}|${binding.deploymentId}|vpn`;
    const close = { issue: 'HELP-1', closer: MAYA, at: T0, cycle: 0, worker: KESTREL, deploymentId: binding.deploymentId, ticketTypeId: 'vpn' };
    const approval = { reviewer: MAYA, at: T0 - 1, panelActionId: 'p', cycle: 0 };
    const loss: Signal = { kind: 'LOSS', seq: 1, at: T0 + 2 * DAY, cellKey: key, issue: 'HELP-1', cause: 'REOPEN' };
    const ctx = { reviewers: [MAYA], roster: [KESTREL], grants: [] };
    expect(credit(binding, approval, close, [loss], STANDARD, T0 + 3 * DAY, ctx).failed).toBe(4);
    expect(credit(binding, approval, close, [], STANDARD, T0 + 3 * DAY, ctx)).toMatchObject({ credited: true, pending: true });
  });
  it('Demo has W = 0: the credit counts at the close', () => {
    const b = builder();
    earn(b, 1);
    expect(kv(derive(b, cfg())).streak).toBe(1);
  });
});

describe('5.4 condition 5: one credit per issue per review period', () => {
  it('a ticket that already gave credit does not give a second one after the agent reopens and it is approved again', () => {
    const b = builder();
    const [k] = earn(b, 1);
    b.reopen(k!, KESTREL); // the agent reopens its own ticket: not a loss
    b.approveAndClose(k!, MAYA); // approved and closed again in the same review period
    const st = derive(b, cfg());
    expect(kv(st).streak).toBe(1);
    expect(kv(st).status).toBe('NEEDS_REVIEW');
  });
  it('credit() reports condition 5 when a credit signal for the issue is already in the period', () => {
    const b = builder();
    const [k] = earn(b, 1);
    const st = derive(b, cfg());
    const binding = st.bindings[k!]!;
    const key = `${KESTREL}|${binding.deploymentId}|vpn`;
    const prior = st.signals.filter((s) => s.kind === 'CREDIT');
    expect(prior).toHaveLength(1);
    const later = b.now + 100;
    const close = { issue: k!, closer: MAYA, at: later, cycle: 1, worker: KESTREL, deploymentId: binding.deploymentId, ticketTypeId: 'vpn' };
    const v = credit({ ...binding, cycle: 1 }, { reviewer: MAYA, at: later - 10, panelActionId: 'p2', cycle: 1 }, close, st.signals, DEMO, later + 100, { reviewers: [MAYA], roster: [KESTREL], grants: [] });
    expect(key).toBeTruthy();
    expect(v.failed).toBe(5);
  });
  it('after a loss the same ticket may give credit again (a new review period)', () => {
    const b = builder();
    const [k] = earn(b, 1);
    b.reopen(k!, LIN); // counted reopen: loss, streak reset
    b.approveAndClose(k!, MAYA);
    const st = derive(b, cfg());
    expect(kv(st).streak).toBe(1);
  });
});

function deriveStateAt(b: { events: EngineEvent[] }, config: ReturnType<typeof cfg>, asOf: number) {
  return deriveState(b.events, config, asOf);
}
void NORA;
