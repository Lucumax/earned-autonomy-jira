import { describe, expect, it } from 'vitest';
import {
  DEMO, STANDARD, RECORD_CHANGED, append, demote, deriveState, grant, newLedger, resetDemo, explain, DEMO_COUNT_LABEL,
  demoConfig, EventBuilder,
} from '../../src/engine';
import { DAY, KESTREL, LEO, LIN, MAYA, NORA, STRANGER, T0, builder, cfg, derive, earn, kv, std, work } from './helpers';

describe('5.5 grants and demotions go through the ledger with a version check', () => {
  function proposal() {
    const b = builder();
    earn(b, 3);
    const ledger = append(newLedger([], 'Demo'), ...b.events);
    return { b, ledger, at: b.now + 10 };
  }
  const req = (at: number, by = MAYA) => ({ id: 'g1', at, by, agentId: KESTREL, deploymentId: `${KESTREL}@d1`, ticketTypeId: 'vpn' });

  it('grants when the version still matches', () => {
    const { ledger, at } = proposal();
    const r = grant(ledger, ledger.version, req(at), cfg());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.ledger.version).toBe(ledger.version + 1);
      expect(r.grant.grantedBy).toBe(MAYA);
    }
  });
  it('fails with "The record changed. Review again." if a reopen was processed in between', () => {
    const { b, ledger, at } = proposal();
    const shown = ledger.version;
    const reopen = { ...b.reopen('HELP-101', LIN) };
    const later = append(ledger, reopen);
    const r = grant(later, shown, req(at + 10), cfg());
    expect(r).toEqual({ ok: false, code: 'RECORD_CHANGED', message: 'The record changed. Review again.' });
    expect(RECORD_CHANGED).toBe('The record changed. Review again.');
  });
  it('approvals and closes do not change the version, so an ordinary grant is not blocked', () => {
    const { b, ledger, at } = proposal();
    const shown = ledger.version;
    work(b, 'HELP-120');
    b.approveAndClose('HELP-120', MAYA);
    const later = append(ledger, ...b.events.slice(ledger.events.length));
    expect(later.version).toBe(shown);
    expect(grant(later, shown, req(b.now + 5), cfg()).ok).toBe(true);
    void at;
  });
  it('refuses a non-granter, an agent and a grant with no proposal, with a reason', () => {
    const { ledger, at } = proposal();
    expect(grant(ledger, ledger.version, req(at, STRANGER), cfg())).toMatchObject({ ok: false, code: 'NOT_GRANTER' });
    expect(grant(ledger, ledger.version, req(at, KESTREL), cfg())).toMatchObject({ ok: false, code: 'AGENT_WRITTEN' });
    const empty = newLedger([], 'Demo');
    expect(grant(empty, empty.version, req(at), cfg())).toMatchObject({ ok: false, code: 'NO_PROPOSAL' });
  });
  it('a second grant on a Trusted cell fails', () => {
    const { ledger, at } = proposal();
    const r1 = grant(ledger, ledger.version, req(at), cfg());
    if (!r1.ok) throw new Error('setup');
    const r2 = grant(r1.ledger, r1.ledger.version, { ...req(at + 5), id: 'g2' }, cfg());
    expect(r2).toMatchObject({ ok: false, code: 'ALREADY_TRUSTED' });
  });
  it('demotion never fails a version check, bumps the version, and only accepts trust-lowering events', () => {
    const { b, ledger } = proposal();
    const e = b.reopen('HELP-101', LIN);
    const next = demote(ledger, e);
    expect(next.version).toBe(ledger.version + 1);
    expect(() => demote(ledger, b.reconcile())).toThrow();
    expect(() => demote(ledger, b.grant(KESTREL, 'x', 'vpn', MAYA))).toThrow();
  });
  it('a grant in flight fails after a demotion', () => {
    const { b, ledger, at } = proposal();
    const shown = ledger.version;
    const after = demote(ledger, b.declare(KESTREL, 'Model A v4', NORA));
    expect(grant(after, shown, req(at + 5), cfg())).toMatchObject({ ok: false, code: 'RECORD_CHANGED' });
  });
});

describe('5.11 presets', () => {
  it('Standard: N 10, W 14 days, expiry 90 days, HMAC spot check about 1 in 5, any mapped project, reviewer not requester', () => {
    expect(STANDARD).toMatchObject({ name: 'Standard', n: 10, wDays: 14, expiryDays: 90, scope: 'any', reviewerMayBeRequester: false, reconcileStaleHours: 26 });
    expect(STANDARD.spotCheck).toEqual({ kind: 'hmac', belowOf256: 51 });
  });
  it('Demo: N 3, W 0, no expiry, six fixed spot checks labelled DEMO FIXTURE, sample project only', () => {
    expect(DEMO).toMatchObject({ name: 'Demo', n: 3, wDays: 0, expiryDays: null, scope: 'sample', reviewerMayBeRequester: false });
    expect(DEMO.spotCheck).toMatchObject({ kind: 'fixed', label: 'DEMO FIXTURE' });
    if (DEMO.spotCheck.kind === 'fixed') {
      expect(DEMO.spotCheck.issues).toEqual(['HELP-35', 'HELP-36', 'HELP-37', 'HELP-38', 'HELP-39', 'HELP-40']);
    }
  });
  it('every Demo count carries the Standard comparison', () => {
    expect(DEMO_COUNT_LABEL).toBe('Demo ladder: 3 (Standard: 10 over 14 days)');
    const b = builder();
    work(b, 'HELP-1');
    const lines = explain(derive(b, cfg()));
    expect(lines.find((l) => l.startsWith('Kestrel, VPN'))).toContain(DEMO_COUNT_LABEL);
  });
  it('Reset demo deletes only SAMPLE (SEED and DEMO) items; live items stay', () => {
    const live = builder();
    earn(live, 1, { prefix: 'LV' });
    const demo = new EventBuilder(T0 + DAY, 'DEMO', 'd');
    work(demo, 'HELP-2');
    demo.approveAndClose('HELP-2', MAYA);
    const seed = new EventBuilder(T0 - DAY, 'SEED', 's');
    work(seed, 'HELP-3');
    const ledger = newLedger([...live.events, ...demo.events, ...seed.events], 'Demo');
    const before = deriveState(ledger.events, cfg(), T0 + 2 * DAY);
    expect(before.bindings['HELP-2']).toBeDefined();
    expect(before.bindings['HELP-3']).toBeDefined();
    const cleared = resetDemo(ledger);
    expect(cleared.events).toHaveLength(live.events.length);
    const after = deriveState(cleared.events, cfg(), T0 + 2 * DAY);
    expect(after.bindings['HELP-2']).toBeUndefined();
    expect(after.bindings['HELP-3']).toBeUndefined();
    expect(after.bindings['HELP-LV1']).toBeDefined();
    expect(kv(after).streak).toBe(1);
  });
});

void demoConfig; void LEO; void kv; void std;
