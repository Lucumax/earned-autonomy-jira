import { describe, expect, it } from 'vitest';
import { DEMO, STANDARD, RECORD_CHANGED, append, countableClose, explain, grant, newLedger, type Preset } from '../../src/engine';
import { DAY, KESTREL, LEO, LIN, MAYA, NORA, STRANGER, agentCloser, builder, cfg, decide, derive, earn, kv, trustedWorld, work } from './helpers';

// Amendment Wed Dec 9 2026 (owner decision), spec 5.4 and 5.5: Send back and Approve with changes are
// failures. No credit, and the streak toward N resets to zero for that cell. On a Trusted cell they act
// like a failed spot check (a loss) only when the ticket was a spot check; otherwise nothing changes.

const WITH_CHANGES = 'approveWithChanges' as const;
const CASES = [
  ['Send back', 'sendBack'],
  ['Approve with changes', WITH_CHANGES],
] as const;

function act(b: ReturnType<typeof builder>, how: 'sendBack' | 'approveWithChanges', issue: string, who: string | null): void {
  if (how === 'sendBack') b.sendBack(issue, who);
  else b.approveWithChanges(issue, who);
}

describe.each(CASES)('%s on a cell that is not Trusted resets the streak', (_name, how) => {
  it('two credits, then one failure: back to 0 of 3', () => {
    const b = builder();
    earn(b, 2);
    expect(kv(derive(b, cfg())).streak).toBe(2);
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', MAYA);
    const c = kv(derive(b, cfg()));
    expect(c.streak).toBe(0);
    expect(c.pending).toBe(0);
    expect(c.status).toBe('NEEDS_REVIEW');
    expect(c.lastLoss).toBeNull(); // a reset is not a loss of trust
  });

  it('it takes N fresh credits afterwards to earn a proposal', () => {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', MAYA);
    earn(b, 2, { prefix: 'B' });
    expect(kv(derive(b, cfg())).proposal).toBeNull();
    earn(b, 1, { prefix: 'C' });
    const c = kv(derive(b, cfg()));
    expect(c.streak).toBe(3);
    expect(c.proposal).not.toBeNull();
  });

  it('a proposal that is waiting is withdrawn (3 of 3 becomes 0 of 3)', () => {
    const b = builder();
    earn(b, 3);
    expect(kv(derive(b, cfg())).proposal).not.toBeNull();
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', MAYA);
    const c = kv(derive(b, cfg()));
    expect(c.proposal).toBeNull();
    expect(c.streak).toBe(0);
  });

  it('only the cell of that ticket is reset', () => {
    const b = builder();
    earn(b, 2);
    earn(b, 2, { type: 'software', prefix: 'SW' });
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', MAYA);
    const st = derive(b, cfg());
    expect(kv(st, KESTREL, 'vpn').streak).toBe(0);
    expect(kv(st, KESTREL, 'software').streak).toBe(2);
  });

  it('a spot-checked ticket resets the same way while the cell is not Trusted, with no loss', () => {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-36');
    act(b, how, 'HELP-36', MAYA);
    const c = kv(derive(b, cfg()));
    expect(c.streak).toBe(0);
    expect(c.lastLoss).toBeNull();
  });

  it('someone who is not a listed reviewer, or an agent, resets nothing', () => {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', STRANGER);
    act(b, how, 'HELP-300', KESTREL);
    expect(kv(derive(b, cfg())).streak).toBe(2);
  });

  it('an unresolved author is ignored by this rule (no reset, no credit)', () => {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', null);
    const c = kv(derive(b, cfg()));
    expect(c.streak).toBe(2);
  });

  it('F1: a hand-off or type change does not erase the failure: the agent it was bound to still starts again', () => {
    for (const voidIt of [
      (b: ReturnType<typeof builder>) => b.handoff('HELP-300', MAYA, 'acct-heron'),
      (b: ReturnType<typeof builder>) => b.typeChange('HELP-300', MAYA, 'software'),
    ]) {
      const b = builder();
      earn(b, 2);
      work(b, 'HELP-300');
      voidIt(b);
      act(b, how, 'HELP-300', MAYA);
      const c = kv(derive(b, cfg()));
      expect(c.streak).toBe(0);
      expect(c.lastLoss).toBeNull();
    }
  });

  it('F1: on a Trusted cell a handed-off spot-checked ticket is still a failed spot check, an ordinary one changes nothing', () => {
    const a = trustedWorld();
    work(a.b, 'HELP-36');
    a.b.handoff('HELP-36', MAYA, 'acct-heron');
    act(a.b, how, 'HELP-36', MAYA);
    expect(kv(derive(a.b, a.config)).lastLoss).toMatchObject({ cause: 'SPOT_CHECK_FAILED' });
    const c = trustedWorld();
    work(c.b, 'HELP-300');
    c.b.handoff('HELP-300', MAYA, 'acct-heron');
    act(c.b, how, 'HELP-300', MAYA);
    expect(kv(derive(c.b, c.config)).status).toBe('TRUSTED');
  });

  it('on a Trusted cell, an ordinary ticket changes nothing', () => {
    const { b, config } = trustedWorld();
    const before = kv(derive(b, config));
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', MAYA);
    const after = kv(derive(b, config));
    expect(after.status).toBe('TRUSTED');
    expect(after.streak).toBe(before.streak);
    expect(after.grant).toEqual(before.grant);
  });

  it('on a Trusted cell, a spot-checked ticket is a failed spot check (loss)', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-36');
    act(b, how, 'HELP-36', MAYA);
    const c = kv(derive(b, config));
    expect(c.status).toBe('NEEDS_REVIEW');
    expect(c.lastLoss).toMatchObject({ cause: 'SPOT_CHECK_FAILED', issue: 'HELP-36' });
    expect(c.streak).toBe(0);
  });

  it('a credit earned after the failure counts normally', () => {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', MAYA);
    earn(b, 1, { prefix: 'D' });
    expect(kv(derive(b, cfg())).streak).toBe(1);
  });

  it('Standard: credits still inside the 14-day window are reset too', () => {
    const config = cfg(STANDARD);
    const b = builder();
    earn(b, 4);
    const before = kv(derive(b, config));
    expect(before.pending).toBe(4);
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', MAYA);
    const c = kv(derive(b, config));
    expect(c.pending).toBe(0);
    expect(c.streak).toBe(0);
  });
});

describe('the legacy rule stays reachable (preset.sendBackResets = false), for the preregistered replay arm', () => {
  const legacy: Preset = { ...DEMO, sendBackResets: false };
  it.each(CASES)('%s leaves the streak alone', (_name, how) => {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', MAYA);
    expect(kv(derive(b, cfg(legacy))).streak).toBe(2);
  });
  it('a send back on a spot check with a live grant is still a loss under the legacy rule', () => {
    const b = builder();
    earn(b, 3);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    work(b, 'HELP-36');
    b.sendBack('HELP-36', MAYA);
    expect(kv(derive(b, cfg(legacy))).lastLoss).toMatchObject({ cause: 'SPOT_CHECK_FAILED' });
  });
  it('a send back on a handed-off ticket stays ignored under the legacy rule', () => {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-300');
    b.handoff('HELP-300', MAYA, 'acct-heron');
    b.sendBack('HELP-300', MAYA);
    expect(kv(derive(b, cfg(legacy))).streak).toBe(2);
  });
  it('the default (Standard and Demo presets) is the new rule', () => {
    expect(DEMO.sendBackResets).not.toBe(false);
    expect(STANDARD.sendBackResets).not.toBe(false);
  });
});

describe('what the panel says', () => {
  it('Send back: plain words and 0 of N', () => {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-300');
    b.sendBack('HELP-300', MAYA);
    const lines = explain(derive(b, cfg()));
    expect(lines).toContain("Kestrel, VPN: Needs review. Sent back: Kestrel's VPN streak starts again (0 of 3).");
  });
  it('Approve with changes says so', () => {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-300');
    b.approveWithChanges('HELP-300', MAYA);
    const lines = explain(derive(b, cfg()));
    expect(lines).toContain("Kestrel, VPN: Needs review. Approved with changes: Kestrel's VPN streak starts again (0 of 3).");
  });
  it('after a new credit the usual count line comes back', () => {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-300');
    b.sendBack('HELP-300', MAYA);
    earn(b, 1, { prefix: 'E' });
    const line = explain(derive(b, cfg())).find((l) => l.startsWith('Kestrel, VPN:')) as string;
    expect(line).not.toContain('Sent back');
    expect(line).toContain('1 of 3 held up');
  });
  it('a loss of trust after the send back is what the panel says', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-36');
    b.sendBack('HELP-36', MAYA);
    const line = explain(derive(b, config)).find((l) => l.startsWith('Kestrel, VPN:')) as string;
    expect(line).toContain('failed a spot check');
  });
});

describe('Codex G2 R1 #3: the panel shows the most recent reset or loss', () => {
  it.each(CASES)('%s after an earlier loss: the reset line, not the old loss', (_name, how) => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-36');
    b.sendBack('HELP-36', MAYA); // spot check failed on a Trusted cell: a loss
    earn(b, 2, { prefix: 'F' });
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', MAYA);
    const st = derive(b, config);
    expect(kv(st).streak).toBe(0);
    const line = explain(st).find((l) => l.startsWith('Kestrel, VPN:')) as string;
    expect(line).toContain("streak starts again (0 of 3)");
    expect(line).not.toContain('failed a spot check');
  });
  it('a loss after a reset is what the panel says (the newer event wins)', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-36');
    b.sendBack('HELP-36', MAYA);
    earn(b, 3, { prefix: 'G' });
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    work(b, 'HELP-37');
    b.sendBack('HELP-37', MAYA); // HELP-37 is not a spot check: nothing on a Trusted cell
    work(b, 'HELP-301', KESTREL, 'vpn', 'acct-leo');
    b.trustedClose('HELP-301', KESTREL);
    b.reopen('HELP-301', 'acct-leo');
    const line = explain(derive(b, config)).find((l) => l.startsWith('Kestrel, VPN:')) as string;
    expect(line).toContain('was reopened by its requester');
  });
});

describe('Codex G2 R1 #2: a failure bumps the ledger version, so a stale grant fails', () => {
  const req = (at: number) => ({ id: 'g1', at, by: MAYA, agentId: KESTREL, deploymentId: `${KESTREL}@d1`, ticketTypeId: 'vpn' });
  it.each(CASES)('%s: a grant made from a proposal shown before it fails with "The record changed. Review again."', (_name, how) => {
    const b = builder();
    earn(b, 3);
    work(b, 'HELP-300');
    const shown = append(newLedger([], 'Demo'), ...b.events);
    act(b, how, 'HELP-300', MAYA);
    earn(b, 3, { prefix: 'H' }); // three fresh credits: a new proposal exists
    const later = append(shown, ...b.events.slice(shown.events.length));
    expect(later.version).toBe(shown.version + 1);
    expect(grant(later, shown.version, req(b.now + 10), cfg())).toEqual({ ok: false, code: 'RECORD_CHANGED', message: RECORD_CHANGED });
    expect(RECORD_CHANGED).toBe('The record changed. Review again.');
    expect(grant(later, later.version, req(b.now + 10), cfg()).ok).toBe(true);
  });
});

describe('Codex G2 R1 #1: a Send back can delay a grant; it never brings one forward', () => {
  // Standard thresholds shrunk to 2 credits so the test is short; expiry stays 90 days.
  const small: Preset = { ...STANDARD, n: 2, wDays: 0, spotCheck: { kind: 'fixed', issues: [], label: 'x' }, reconcileStaleHours: null };
  const legacy: Preset = { ...small, sendBackResets: false };
  function log() {
    const b = builder();
    earn(b, 2);
    work(b, 'HELP-300');
    b.sendBack('HELP-300', MAYA);
    b.advance(DAY);
    const t1 = b.now;
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA); // the granter presses Grant on the first proposal
    b.advance(DAY);
    earn(b, 2, { prefix: 'K' });
    b.advance(DAY);
    const t2 = b.now;
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA); // and again on the second
    return { b, t1, t2 };
  }
  it('the same events: the amended rule has no authority at the moment the old rule grants, and its grant (and its 90-day expiry) starts when it is actually made', () => {
    const { b, t1, t2 } = log();
    const v = derive(b, cfg(small), t2 + 10);
    const l = derive(b, cfg(legacy), t2 + 10);
    expect(kv(derive(b, cfg(small), t1 + 10)).status).toBe('NEEDS_REVIEW'); // delayed, not brought forward
    expect(kv(derive(b, cfg(legacy), t1 + 10)).status).toBe('TRUSTED');
    expect(v.grants).toHaveLength(1);
    expect(v.grants[0]!.at).toBe(t2);
    expect(v.grants[0]!.expiresAt).toBe(t2 + 90 * DAY);
    expect(l.grants).toHaveLength(1);
    expect(l.grants[0]!.at).toBe(t1);
    expect(l.grants[0]!.expiresAt).toBe(t1 + 90 * DAY);
  });
});

// ---------------------------------------------------------------- Codex G2 R2 (final round)

describe('Codex G2 R2 #1: reviewer eligibility reads the grant as it stood at the event time', () => {
  // Codex's sequence: a Send back blocks the first grant only under the amended rule; a requester reopen then
  // revokes the old grant under the old rule; the next reviews include a spot check by the original granter.
  const two: Preset = { ...STANDARD, n: 2, wDays: 0, spotCheck: { kind: 'fixed', issues: ['HELP-36'], label: 'x' }, reconcileStaleHours: null };
  const reviewers = { vpn: [MAYA, NORA], hardware: [MAYA], software: [MAYA] };
  function log() {
    const b = builder();
    earn(b, 2); // HELP-101, HELP-102
    work(b, 'HELP-300');
    b.sendBack('HELP-300', MAYA);
    b.advance(DAY);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA); // old rule: granted; amended rule: refused, the streak was reset
    b.advance(DAY);
    b.reopen('HELP-101', LIN); // a counted reopen: revokes the old rule's grant, ends the streak in both
    b.advance(DAY);
    earn(b, 1, { prefix: 'Q', reviewer: NORA });
    work(b, 'HELP-36'); // a spot check, approved by the granter
    b.approveAndClose('HELP-36', MAYA);
    return b;
  }
  it('both rules count the same credits (never more authority under the amended rule)', () => {
    const b = log();
    const legacy = kv(derive(b, cfg({ ...two, sendBackResets: false }, { reviewers })));
    const amended = kv(derive(b, cfg(two, { reviewers })));
    expect(legacy.streak).toBe(2);
    expect(amended.streak).toBe(legacy.streak);
  });
});

describe('Codex G2 R2 #2: a ticket that carries a failure never earns credit through "Count this as an approval?"', () => {
  it.each(CASES)('%s, then a native close, then the confirmation: no credit, and the panel does not offer it', (_name, how) => {
    const b = builder();
    work(b, 'HELP-101');
    act(b, how, 'HELP-101', MAYA);
    const close = b.close('HELP-101', MAYA, 3, { native: true });
    const before = derive(b, cfg());
    expect(countableClose(before, 'HELP-101', MAYA)).toBeNull();
    b.countAsApproval('HELP-101', MAYA, close.changelogId);
    const after = derive(b, cfg());
    expect(after.signals.filter((s) => s.kind === 'CREDIT')).toHaveLength(0);
    expect(kv(after).streak).toBe(0);
  });
  it.each(CASES)('%s: under the original rule (flag off) the engine behaves as before and the confirmation earns the credit', (_name, how) => {
    const legacy = cfg({ ...DEMO, sendBackResets: false });
    const b = builder();
    work(b, 'HELP-101');
    act(b, how, 'HELP-101', MAYA);
    const close = b.close('HELP-101', MAYA, 3, { native: true });
    expect(countableClose(derive(b, legacy), 'HELP-101', MAYA)).not.toBeNull();
    b.countAsApproval('HELP-101', MAYA, close.changelogId);
    expect(kv(derive(b, legacy)).streak).toBe(1);
  });
  it('a plain native close with no failure on it is still countable', () => {
    const b = builder();
    work(b, 'HELP-101');
    b.close('HELP-101', MAYA, 3, { native: true });
    expect(countableClose(derive(b, cfg()), 'HELP-101', MAYA)).not.toBeNull();
  });
});

describe('Codex G2 R2 #3: a Paused cell is not Trusted, so a failure resets its streak too', () => {
  it.each(CASES)('%s on a Paused cell: streak 0', (_name, how) => {
    const { b, config } = trustedWorld();
    b.pause(MAYA);
    expect(kv(derive(b, config)).status).toBe('PAUSED');
    expect(kv(derive(b, config)).streak).toBe(3);
    work(b, 'HELP-300');
    act(b, how, 'HELP-300', MAYA);
    const c = kv(derive(b, config));
    expect(c.status).toBe('PAUSED');
    expect(c.streak).toBe(0);
  });
});

describe('Codex G2 R2 #4: an Approve with changes whose author is unresolved holds the cell', () => {
  it('on a spot check of a Trusted cell, the next ordinary agent close does not pass', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-36');
    b.approveWithChanges('HELP-36', null);
    work(b, 'HELP-300');
    const st = derive(b, config);
    expect(kv(st).status).toBe('HOLD');
    expect(decide(st, config, 'HELP-300', agentCloser(KESTREL)).pass).toBe(false);
  });
  it('on an ordinary ticket too (the same as an unresolved Send back)', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    b.approveWithChanges('HELP-300', null);
    work(b, 'HELP-301');
    const st = derive(b, config);
    expect(decide(st, config, 'HELP-301', agentCloser(KESTREL)).pass).toBe(false);
  });
});

describe('Codex G2 R2 #5: with the flag off the ledger behaves exactly as the old one', () => {
  const req = (at: number) => ({ id: 'g1', at, by: MAYA, agentId: KESTREL, deploymentId: `${KESTREL}@d1`, ticketTypeId: 'vpn' });
  it('Approve with changes does not bump the version, so a grant from the proposal shown still succeeds', () => {
    const legacy = cfg({ ...DEMO, sendBackResets: false });
    const b = builder();
    earn(b, 3);
    work(b, 'HELP-300');
    const shown = append(newLedger([], 'Demo', false), ...b.events);
    b.approveWithChanges('HELP-300', MAYA);
    const later = append(shown, ...b.events.slice(shown.events.length));
    expect(later.version).toBe(shown.version);
    expect(grant(later, shown.version, req(b.now + 10), legacy).ok).toBe(true);
  });
  it('the default ledger bumps (the amended rule)', () => {
    const b = builder();
    earn(b, 3);
    work(b, 'HELP-300');
    const shown = append(newLedger([], 'Demo'), ...b.events);
    b.approveWithChanges('HELP-300', MAYA);
    expect(append(shown, ...b.events.slice(shown.events.length)).version).toBe(shown.version + 1);
  });
});
