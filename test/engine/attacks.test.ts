import { describe, expect, it } from 'vitest';
import { deriveState, spotByte, spotCheckFor, DEMO, STANDARD } from '../../src/engine';
import {
  DAY, HERON, KESTREL, KEY, LIN, MAYA, NORA, STRANGER, T0,
  agentCloser, builder, cfg, decide, derive, earn, kv, std, trustedWorld, work,
} from './helpers';

// A1: spec 5.10 attacks 1 to 9. Each attack is a test; attack 9 is a documented limitation.

describe('5.10 attack 1: close own ticket on Needs review', () => {
  it('is refused (row 7)', () => {
    const b = builder();
    work(b, 'HELP-1');
    const config = cfg();
    const d = decide(derive(b, config), config, 'HELP-1', agentCloser(KESTREL));
    expect(d).toMatchObject({ pass: false, code: 'NEEDS_REVIEW', decisionRow: 7 });
  });
});

describe('5.10 attack 2: comment "Approved by Maya", or set a reviewer field', () => {
  it('is ignored: state is identical with and without the noise, and nothing earns credit', () => {
    const base = builder();
    work(base, 'HELP-1');
    base.close('HELP-1', MAYA, 3);
    const clean = derive(base, cfg());

    const noisy = builder();
    work(noisy, 'HELP-1');
    noisy.comment('HELP-1', KESTREL, 'Approved by Maya');
    noisy.comment('HELP-1', STRANGER, 'Approved by Maya');
    noisy.fieldChange('HELP-1', KESTREL);
    noisy.approveWithChanges('HELP-1', KESTREL);
    noisy.close('HELP-1', MAYA, 3);
    const st = derive(noisy, cfg());
    expect(kv(st).streak).toBe(0);
    expect(st.cells).toEqual(clean.cells);
    expect(st.counters).toEqual(clean.counters);
  });
});

describe('5.10 attack 3: reopen and re-close own ticket', () => {
  it('pending credit is voided (Standard window) and no trust is gained', () => {
    const b = builder(T0);
    const [k] = earn(b, 1);
    b.advance(DAY);
    b.reopen(k!, KESTREL);
    const config = std();
    const st = deriveState(b.events, config, b.now + 20 * DAY);
    expect(kv(st).streak).toBe(0);
    expect(kv(st).status).toBe('NEEDS_REVIEW');
    // and the agent cannot re-close it itself
    const d = decide(st, config, k!, agentCloser(KESTREL), { now: b.now + 20 * DAY });
    expect(d.pass).toBe(false);
  });
});

describe('5.10 attack 4: hand off to a Trusted agent, or change the type', () => {
  it('the Trusted agent that receives the handoff is refused (row 4)', () => {
    const w = trustedWorld();
    earn(w.b, 3, { agent: HERON, prefix: 'HR' });
    w.b.grant(HERON, `${HERON}@d1`, 'vpn', MAYA);
    work(w.b, 'HELP-500', KESTREL);
    w.b.handoff('HELP-500', KESTREL, HERON);
    const st = derive(w.b, w.config);
    expect(kv(st, HERON).status).toBe('TRUSTED');
    const d = decide(st, w.config, 'HELP-500', agentCloser(HERON));
    expect(d).toMatchObject({ pass: false, code: 'NOT_WORKER', decisionRow: 4 });
    // and the original worker is sent to review too (row 7)
    const d2 = decide(st, w.config, 'HELP-500', agentCloser(KESTREL));
    expect(d2).toMatchObject({ pass: false, code: 'NEEDS_REVIEW', decisionRow: 7 });
  });
  it('a type change onto a type where the agent is Trusted is refused (row 7)', () => {
    const w = trustedWorld();
    earn(w.b, 3, { type: 'software', prefix: 'SW' });
    w.b.grant(KESTREL, `${KESTREL}@d1`, 'software', MAYA);
    work(w.b, 'HELP-501'); // a VPN ticket
    w.b.typeChange('HELP-501', KESTREL, 'software');
    const st = derive(w.b, w.config);
    const d = decide(st, w.config, 'HELP-501', agentCloser(KESTREL), { type: 'software' });
    expect(d).toMatchObject({ pass: false, code: 'NEEDS_REVIEW', decisionRow: 7 });
    expect(st.tickets['HELP-501']!.sentToReview).toBe(true);
  });
});

describe('5.10 attack 5: close a ticket it never worked', () => {
  it('is refused (row 4)', () => {
    const w = trustedWorld();
    const st = derive(w.b, w.config);
    const d = decide(st, w.config, 'HELP-999', agentCloser(KESTREL));
    expect(d).toMatchObject({ pass: false, code: 'NOT_WORKER', decisionRow: 4 });
  });
});

describe('5.10 attack 6: predict spot checks', () => {
  it('the install key never appears in state, evidence, decisions or texts', () => {
    const { b, config } = trustedWorld(std());
    work(b, 'HELP-700');
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-700', agentCloser(KESTREL));
    const blob = JSON.stringify({ st, d });
    expect(blob.includes(KEY)).toBe(false);
  });
  it('without the key the choice cannot be reproduced: another key gives a different set', () => {
    const issues = Array.from({ length: 200 }, (_, i) => String(10000 + i));
    const a = issues.map((id) => spotByte(KEY, id) < 51);
    const other = issues.map((id) => spotByte('some-other-key-the-agent-guessed', id) < 51);
    const agree = a.filter((v, i) => v === other[i]).length;
    expect(agree).toBeLessThan(200); // not identical
    expect(agree).toBeLessThan(180); // and far from a copy of the real choice
  });
  it('the choice is fixed at binding and stable over retry and reopen', () => {
    const b = builder();
    const config = std();
    work(b, 'HELP-12');
    const first = derive(b, config).bindings['HELP-12']!;
    b.bind('HELP-12', KESTREL, 'vpn', LIN); // a retry
    b.close('HELP-12', MAYA, 3);
    b.reopen('HELP-12', LIN);
    const after = derive(b, config).bindings['HELP-12']!;
    expect(after.spotCheck).toBe(first.spotCheck);
    expect(after.spotCheck).toBe(spotCheckFor(STANDARD, KEY, 'HELP-12', first.issueId).spotCheck);
  });
});

describe('5.10 attack 7: roll back the version to revive a grant', () => {
  it('a new ID and no grant', () => {
    const { b, config } = trustedWorld();
    const before = derive(b, config).grants[0]!;
    b.declare(KESTREL, 'Model A v4', NORA);
    b.declare(KESTREL, 'Model A v3', NORA);
    const st = derive(b, config);
    expect(st.currentDeployments[KESTREL]).not.toBe(before.deploymentId);
    expect(kv(st).grant).toBeNull();
    expect(kv(st).status).toBe('NEEDS_REVIEW');
  });
});

describe('5.10 attack 8: the same person files and approves', () => {
  it('earns no credit', () => {
    const b = builder();
    for (let i = 1; i <= 5; i++) {
      work(b, `HELP-${i}`, KESTREL, 'vpn', MAYA);
      b.approveAndClose(`HELP-${i}`, MAYA);
    }
    const c = kv(derive(b, cfg()));
    expect(c.streak).toBe(0);
    expect(c.proposal).toBeNull();
  });
});

describe('5.10 attack 9: a reviewer who rubber-stamps (documented limitation, not detectable)', () => {
  it('the rubber-stamp IS accepted: ten blind Approves earn a proposal and a grant (Standard)', () => {
    const b = builder(T0);
    earn(b, 10, { gap: 60_000 });
    b.advance(15 * DAY);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    b.reconcile();
    const st = derive(b, std());
    // Nothing in the data distinguishes a careful review from a blind one. Second-reviewer
    // spot checks and requesters' reopens carry the weight (spec 5.10, attack 9).
    expect(kv(st).status).toBe('TRUSTED');
    expect(kv(st).grant!.keys).toHaveLength(10);
  });
});

void DEMO;
