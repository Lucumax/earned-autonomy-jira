import { describe, expect, it } from 'vitest';
import * as engine from '../../src/engine';
import {
  DEMO, SEED_TICKETS, STANDARD, EventBuilder, append, closeDecision, deriveState, grant, newLedger, normalizeEvents, resetDemo,
  switchPreset, type Config, type EngineEvent, type Preset,
} from '../../src/engine';
import {
  DAY, HERON, KESTREL, LEO, LIN, MAYA, NORA, T0,
  agentCloser, builder, cfg, decide, derive, earn, flags, kv, std, trustedWorld, work,
} from './helpers';

// Regression tests for the Codex engine review R2 (docs/reviews/CODEX_ENGINE_R2.md).
// Each test is the reviewer's scenario (or a variant), written before the fix and seen to fail (H21).
// The item is in the describe title. "R2-n" for the R1 follow-ups is the R1 finding number.

/** Run `fn` with the builder's clock stopped: every event it writes shares one millisecond. */
function tied(b: EventBuilder, fn: () => void): void {
  const step = b.step;
  b.step = 0;
  fn();
  b.step = step;
  b.advance(1000);
}
const reversed = (events: readonly EngineEvent[]): EngineEvent[] => [...events].reverse();
const dep = (n: number, agent = KESTREL) => `${agent}@d${n}`;
const grantsOf = (events: readonly EngineEvent[], config: Config, asOf: number) => deriveState(events, config, asOf).grants;

describe('R2-N1: a native close without the Approve link earns no credit, whatever ties with it', () => {
  it('three native closes followed by unrelated Approves in the same millisecond: no credit, no grant', () => {
    const b = builder();
    const keys = ['HELP-101', 'HELP-102', 'HELP-103'];
    for (const k of keys) work(b, k);
    tied(b, () => {
      for (const k of keys) b.close(k, MAYA, 3);
      for (const k of keys) b.approve(k, MAYA);
    });
    b.grant(KESTREL, dep(1), 'vpn', MAYA);
    for (const events of [b.events, reversed(b.events)]) {
      const st = derive(events, cfg());
      expect(kv(st).streak).toBe(0);
      expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(false);
      expect(st.grants).toHaveLength(0);
    }
  });
  it('three type changes and three linked closes in the same millisecond: the type change wins, no credit', () => {
    const b = builder();
    const keys = ['HELP-101', 'HELP-102', 'HELP-103'];
    const approves = keys.map((k) => {
      work(b, k);
      return b.approve(k, MAYA);
    });
    tied(b, () => {
      keys.forEach((k, i) => b.close(k, MAYA, 3, { approvalId: approves[i]!.changelogId }));
      for (const k of keys) b.typeChange(k, NORA, 'hardware');
    });
    b.grant(KESTREL, dep(1), 'vpn', MAYA);
    for (const events of [b.events, reversed(b.events)]) {
      const st = derive(events, cfg());
      expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(false);
      expect(st.grants).toHaveLength(0);
    }
  });
  it('a handoff beats a close in the same millisecond', () => {
    const b = builder();
    work(b, 'HELP-101');
    const a = b.approve('HELP-101', MAYA);
    tied(b, () => {
      b.close('HELP-101', MAYA, 3, { approvalId: a.changelogId });
      b.handoff('HELP-101', NORA, HERON);
    });
    expect(derive(b, cfg()).signals.some((s) => s.kind === 'CREDIT')).toBe(false);
  });
  it('R1-4 follow-up: a failed Approve (recorded, the app could not close), then the same reviewer closes natively later: no credit', () => {
    const b = builder();
    const keys = ['HELP-101', 'HELP-102', 'HELP-103'];
    for (const k of keys) {
      work(b, k);
      b.approve(k, MAYA); // the Approve was recorded but Jira refused the app's close
      b.close(k, MAYA, 3, { native: true }); // Maya then closes it in Jira herself: a native close, no link
    }
    b.grant(KESTREL, dep(1), 'vpn', MAYA);
    const st = derive(b, cfg());
    expect(kv(st).streak).toBe(0);
    expect(st.grants).toHaveLength(0);
  });
  it('control: the Approve and the close it caused share a millisecond and are linked by ID: credit, in any delivery order', () => {
    const b = builder();
    work(b, 'HELP-101');
    tied(b, () => {
      const a = b.approve('HELP-101', MAYA);
      b.close('HELP-101', MAYA, 3, { approvalId: a.changelogId });
    });
    for (const events of [b.events, reversed(b.events)]) {
      const st = derive(events, cfg());
      expect(kv(st).streak).toBe(1);
      const c = st.signals.find((s) => s.kind === 'CREDIT');
      expect(c && c.kind === 'CREDIT' ? c.panelActionId : null).toMatch(/^pa-/);
    }
  });
  it('a link to an Approve by someone else, or to one from an earlier cycle, earns nothing', () => {
    const config = cfg(undefined, { reviewers: { vpn: [MAYA, NORA], hardware: [MAYA], software: [MAYA] } });
    const b = builder();
    work(b, 'HELP-101');
    const nora = b.approve('HELP-101', NORA);
    b.close('HELP-101', MAYA, 3, { approvalId: nora.changelogId });
    expect(kv(derive(b, config)).streak).toBe(0);
    const c = builder();
    work(c, 'HELP-102');
    const old = c.approve('HELP-102', MAYA);
    c.close('HELP-102', MAYA, 3, { approvalId: old.changelogId }); // cycle 0: credit
    c.reopen('HELP-102', KESTREL); // the agent reopens its own ticket: new cycle, voids pending credit
    c.close('HELP-102', MAYA, 3, { approvalId: old.changelogId }); // cycle 1 reusing the cycle 0 Approve
    expect(derive(c, cfg()).signals.filter((s) => s.kind === 'CREDIT')).toHaveLength(1);
  });
  it('a close that names an Approve that does not exist earns nothing', () => {
    const b = builder();
    work(b, 'HELP-101');
    b.close('HELP-101', MAYA, 3, { approvalId: 'pa-nope' });
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
});

describe('R2-N1b: "Count this as an approval?" creates the link a native close lacks (spec 5.4)', () => {
  it('a native close earns nothing; the reviewer\'s one-click confirmation then earns the credit', () => {
    const b = builder();
    work(b, 'HELP-101');
    const close = b.close('HELP-101', MAYA, 3);
    const before = derive(b, cfg());
    expect(kv(before).streak).toBe(0);
    expect(engine.countableClose(before, 'HELP-101', MAYA)).toMatchObject({ changelogId: close.changelogId, closer: MAYA });
    b.countAsApproval('HELP-101', MAYA, close.changelogId);
    const after = derive(b, cfg());
    expect(kv(after).streak).toBe(1);
    expect(engine.countableClose(after, 'HELP-101', MAYA)).toBeNull();
    expect(after.signals.filter((s) => s.kind === 'CREDIT')).toHaveLength(1);
  });
  it('the confirmation must come from the person who closed it, and a closed-by-agent ticket is never countable', () => {
    const config = cfg(undefined, { reviewers: { vpn: [MAYA, NORA], hardware: [MAYA], software: [MAYA] } });
    const b = builder();
    work(b, 'HELP-101');
    const close = b.close('HELP-101', MAYA, 3);
    b.countAsApproval('HELP-101', NORA, close.changelogId);
    const st = derive(b, config);
    expect(kv(st).streak).toBe(0);
    expect(st.rejected.some((r) => r.type === 'APPROVE' && r.reason === 'NOT_THE_CLOSER')).toBe(true);
    expect(engine.countableClose(st, 'HELP-101', NORA)).toBeNull();
    const w = trustedWorld();
    work(w.b, 'HELP-300');
    w.b.trustedClose('HELP-300', KESTREL);
    expect(engine.countableClose(derive(w.b, w.config), 'HELP-300', MAYA)).toBeNull();
  });
  it('a confirmation of a close from an earlier cycle, a row-2 allowlist close or an unknown close earns nothing', () => {
    const b = builder();
    work(b, 'HELP-101');
    const c0 = b.close('HELP-101', MAYA, 3);
    b.reopen('HELP-101', KESTREL);
    b.countAsApproval('HELP-101', MAYA, c0.changelogId);
    work(b, 'HELP-102');
    const c2 = b.close('HELP-102', MAYA, 2);
    b.countAsApproval('HELP-102', MAYA, c2.changelogId);
    b.countAsApproval('HELP-102', MAYA, 'cl-unknown');
    const st = derive(b, cfg());
    expect(kv(st).streak).toBe(0);
    expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(false);
  });
  it('a confirmation redelivered, or confirmed twice, gives one credit', () => {
    const b = builder();
    work(b, 'HELP-101');
    const close = b.close('HELP-101', MAYA, 3);
    const c1 = b.countAsApproval('HELP-101', MAYA, close.changelogId);
    b.countAsApproval('HELP-101', MAYA, close.changelogId);
    const st = deriveState([...b.events, { ...c1, id: 'again' }], cfg(), b.now);
    expect(st.signals.filter((s) => s.kind === 'CREDIT')).toHaveLength(1);
  });
});

describe('R2-N2: a bind in the same millisecond as a rollout belongs to the OLD deployment', () => {
  it('three binds, a rollout in the same millisecond, then approved closes: nothing is credited to the new deployment', () => {
    const b = builder();
    const keys = ['HELP-101', 'HELP-102', 'HELP-103'];
    tied(b, () => {
      for (const k of keys) b.bind(k, KESTREL, 'vpn', LIN);
      b.declare(KESTREL, 'Model A v4', NORA);
    });
    for (const k of keys) {
      b.ready(k, KESTREL);
      b.approveAndClose(k, MAYA);
    }
    b.grant(KESTREL, dep(2), 'vpn', MAYA);
    for (const events of [b.events, reversed(b.events)]) {
      const st = derive(events, cfg());
      expect(st.currentDeployments[KESTREL]).toBe(dep(2));
      expect(st.bindings['HELP-101']!.deploymentId).toBe(dep(1));
      expect(st.cells[`${KESTREL}|${dep(2)}|vpn`]!.streak).toBe(0);
      expect(st.grants).toHaveLength(0);
    }
  });
  it('Standard, ten binds in the rollout millisecond, a grant 15 days later: refused, never Trusted', () => {
    const b = builder();
    const keys = Array.from({ length: 10 }, (_, i) => `HELP-${101 + i}`);
    tied(b, () => {
      for (const k of keys) b.bind(k, KESTREL, 'vpn', LIN);
      b.declare(KESTREL, 'Model A v4', NORA);
    });
    for (const k of keys) {
      b.ready(k, KESTREL);
      b.approveAndClose(k, MAYA);
    }
    b.advance(15 * DAY);
    b.grant(KESTREL, dep(2), 'vpn', MAYA);
    const config = std();
    const st = derive(b, config);
    expect(st.grants).toHaveLength(0);
    expect(st.cells[`${KESTREL}|${dep(2)}|vpn`]!.status).toBe('NEEDS_REVIEW');
    expect(decide(st, config, 'HELP-101', agentCloser(KESTREL)).pass).toBe(false);
  });
  it('a grant for the old deployment in the rollout millisecond is refused', () => {
    const b = builder();
    earn(b, 3);
    tied(b, () => {
      b.declare(KESTREL, 'Model A v4', NORA);
      b.grant(KESTREL, dep(1), 'vpn', MAYA);
    });
    expect(grantsOf(b.events, cfg(), b.now).filter((g) => g.revokedAt === null)).toHaveLength(0);
  });
});

describe('R2-N3: Pause wins over Resume in the same millisecond', () => {
  it('Pause and Resume share a millisecond, in either envelope order: autonomy is paused', () => {
    for (const pauseFirst of [true, false]) {
      const w = trustedWorld();
      tied(w.b, () => {
        if (pauseFirst) {
          w.b.pause(MAYA);
          w.b.resume(MAYA);
        } else {
          w.b.resume(MAYA);
          w.b.pause(MAYA);
        }
      });
      for (const events of [w.b.events, reversed(w.b.events)]) {
        const st = derive(events, w.config);
        expect(st.paused).toBe(true);
        expect(kv(st).status).toBe('PAUSED');
      }
    }
  });
  it('a Resume strictly after the Pause still resumes (control)', () => {
    const w = trustedWorld();
    w.b.pause(MAYA);
    w.b.resume(MAYA);
    expect(derive(w.b, w.config).paused).toBe(false);
  });
  it('a Pause in the millisecond of a Grant refuses the grant', () => {
    const b = builder();
    earn(b, 3);
    tied(b, () => {
      b.grant(KESTREL, dep(1), 'vpn', MAYA);
      b.pause(MAYA);
    });
    expect(grantsOf(b.events, cfg(), b.now)).toHaveLength(0);
  });
});

/** A Standard-named preset with the Demo ladder numbers, so a Kestrel cell can be Trusted in a few events. */
const stdLite: Preset = { ...STANDARD, n: 3, wDays: 0, expiryDays: null, spotCheck: { kind: 'fixed', issues: [], label: '' }, reconcileStaleHours: null };

describe('R2-N4: Demo provenance is part of an event\'s identity, so a Demo twin cannot displace a live event', () => {
  it('a Demo twin of a live requester reopen, with an envelope ID that sorts first: the live reopen still costs the grant', () => {
    const config = cfg(stdLite);
    const b = builder();
    earn(b, 3);
    b.grant(KESTREL, dep(1), 'vpn', MAYA);
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    b.trustedClose('HELP-41', KESTREL);
    expect(kv(derive(b, config)).status).toBe('TRUSTED'); // control
    const live = b.reopen('HELP-41', LEO);
    const twin = { ...live, id: '0-demo-twin', source: 'DEMO' as const, author: 'acct-a-twin' } as EngineEvent;
    for (const events of [[...b.events, twin], [twin, ...b.events], reversed([...b.events, twin])]) {
      const c = kv(derive(events, config));
      expect(c.status).toBe('NEEDS_REVIEW');
      expect(c.reasons[0]).toMatchObject({ code: 'LOST_TRUST', cause: 'REOPEN' });
    }
  });
  it('the dedup key carries provenance: a live event and a Demo twin both survive normalisation', () => {
    const b = builder();
    work(b, 'HELP-41');
    const live = b.reopen('HELP-41', LEO);
    const twin = { ...live, id: 'a-twin', source: 'DEMO' as const };
    const { events } = normalizeEvents([live, twin]);
    expect(events.filter((e) => e.type === 'REOPEN')).toHaveLength(2);
    // true duplicates of the same provenance still fold to one
    expect(normalizeEvents([live, { ...live, id: 'again' }]).events).toHaveLength(1);
  });
  it('a ledger without a preset name is refused: nothing can be stamped, so nothing is trusted', () => {
    const untagged = newLedger([], undefined as never);
    expect(() => append(untagged, ...builder().events)).toThrow();
    const r = grant(untagged, untagged.version, { id: 'g', at: T0, by: MAYA, agentId: KESTREL, deploymentId: dep(1), ticketTypeId: 'vpn' }, std());
    expect(r).toMatchObject({ ok: false, code: 'PRESET_MISMATCH' });
    expect(() => switchPreset(untagged, 'Standard')).toThrow();
    expect(() => resetDemo(untagged)).toThrow();
  });
  it('R1-9 follow-up: ten matured Demo credits appended to a Demo ledger, then a switch to Standard: no credit, no grant', () => {
    const b = builder();
    earn(b, 10);
    let ledger = append(newLedger([], 'Demo'), ...b.events);
    ledger = switchPreset(ledger, 'Standard');
    expect(ledger.events).toHaveLength(0);
    expect(ledger.presetName).toBe('Standard');
    const r = grant(ledger, ledger.version, { id: 'g', at: b.now + 15 * DAY, by: MAYA, agentId: KESTREL, deploymentId: dep(1), ticketTypeId: 'vpn' }, std());
    expect(r.ok).toBe(false);
  });
  it('Standard ignores SEED and DEMO evidence whether or not the ledger is tagged', () => {
    const demo = new EventBuilder(T0, 'DEMO', 'd');
    earn(demo, 10);
    const seed = new EventBuilder(T0, 'SEED', 's');
    earn(seed, 10, { prefix: 'S' });
    const st = deriveState([...demo.events, ...seed.events], std(), T0 + 30 * DAY);
    expect(st.evidence).toHaveLength(0);
    expect(st.signals).toHaveLength(0);
    expect(kv(st).streak).toBe(0);
  });
});

describe('R2-N5: a failed user lookup with healthy storage passes with a log row (spec 5.3 row 8, EA-03)', () => {
  const ticket = { issue: 'HELP-9', ticketTypeId: 'vpn', ticketTypeName: 'VPN', doneToDone: false };
  it('healthy storage, not on a roster, the lookup failed: the close passes, logged, no credit, queued for verification', () => {
    const b = builder();
    work(b, 'HELP-9');
    const config = cfg();
    const st = derive(b, config);
    const d = closeDecision(ticket, st.bindings['HELP-9']!, { accountId: 'acct-maya-2', displayName: 'Maya 2', lookupFailed: true }, st.cells, st.grants, flags(st, config), st.asOf);
    expect(d).toMatchObject({ pass: true, code: 'LOOKUP_FAILED_PASSED', verify: 'acct-maya-2' });
    expect(d.row.reason).toBe('LOOKUP_FAILED_PASSED');
    expect(d.row.closer).toBe('acct-maya-2');
    expect(d.needsLookup).toBeUndefined();
  });
  it('closeDecisionResolved: a lookup that throws, or returns nothing, passes the same way', async () => {
    const b = builder();
    work(b, 'HELP-9');
    const config = cfg();
    const st = derive(b, config);
    for (const lookup of [async () => { throw new Error('jira down'); }, async () => undefined]) {
      const d = await engine.closeDecisionResolved(ticket, st.bindings['HELP-9']!, { accountId: 'acct-maya-2' }, st.cells, st.grants, flags(st, config), st.asOf, lookup);
      expect(d).toMatchObject({ pass: true, code: 'LOOKUP_FAILED_PASSED' });
    }
  });
  it('a failed lookup DURING a storage outage still refuses with the reason (row 8)', async () => {
    const b = builder();
    work(b, 'HELP-9');
    const config = cfg();
    const st = derive(b, config);
    const d = await engine.closeDecisionResolved(ticket, st.bindings['HELP-9']!, { accountId: 'acct-maya-2' }, st.cells, st.grants, flags(st, config, { storageReadable: false }), st.asOf, async () => undefined);
    expect(d).toMatchObject({ pass: false, code: 'STORAGE_UNREADABLE', decisionRow: 8 });
  });
  it('a roster account and a missing account ID are never passed by this rule', () => {
    const w = trustedWorld();
    work(w.b, 'HELP-9');
    const st = derive(w.b, w.config);
    const k = closeDecision(ticket, st.bindings['HELP-9']!, { accountId: KESTREL, lookupFailed: true }, st.cells, st.grants, flags(st, w.config), st.asOf);
    expect(k.code).toBe('TRUSTED_CLOSE'); // the roster rule (row 0) decides, not the lookup
    const n = closeDecision(ticket, st.bindings['HELP-9']!, { accountId: null, lookupFailed: true }, st.cells, st.grants, flags(st, w.config), st.asOf);
    expect(n.pass).toBe(false);
  });
  it('the logged close earns no credit even with an Approve link; the account is listed for reconcile verification', () => {
    const config = cfg(undefined, { reviewers: { vpn: [MAYA, 'acct-maya-2'], hardware: [MAYA], software: [MAYA] } });
    const b = builder();
    work(b, 'HELP-9');
    const a = b.approve('HELP-9', 'acct-maya-2');
    b.close('HELP-9', 'acct-maya-2', 3, { approvalId: a.changelogId, reason: 'LOOKUP_FAILED_PASSED' });
    const st = derive(b, config);
    expect(kv(st).streak).toBe(0);
    expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(false);
    expect(st.evidence.find((r) => r.issue === 'HELP-9')!.reason).toBe('LOOKUP_FAILED_PASSED');
    expect(engine.unverifiedClosers(st, b.now)).toEqual(['acct-maya-2']);
  });
  it('reconcile finds it is an app: it joins the roster at Needs review, the close is flagged, and the requester\'s reopen rules still apply', () => {
    const w = trustedWorld();
    work(w.b, 'HELP-41', KESTREL, 'vpn', LEO);
    w.b.close('HELP-41', 'acct-newbie', 3, { reason: 'LOOKUP_FAILED_PASSED' }); // passed: the lookup failed
    expect(engine.unverifiedClosers(derive(w.b, w.config), w.b.now)).toEqual(['acct-newbie']);
    w.b.rosterDiscovered('acct-newbie', 'Newbie', 'unknown', 'app'); // reconcile's verification
    const st = derive(w.b, w.config);
    expect(st.roster.map((a) => a.id)).toContain('acct-newbie');
    expect(st.evidence.find((r) => r.closer === 'acct-newbie')!.flag).toBe('CLOSER_IS_AGENT');
    expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(true); // the three earned credits only
    expect(st.signals.filter((s) => s.kind === 'CREDIT')).toHaveLength(3);
    expect(engine.unverifiedClosers(st, w.b.now)).toEqual([]); // verified: it is on the roster now
    const cell = st.cells[`acct-newbie|${dep(1, 'acct-newbie')}|vpn`]!;
    expect(cell.status).toBe('NEEDS_REVIEW');
    // the requester reopens the closed ticket inside 30 days: the bound worker's cell pays, as for any close
    w.b.reopen('HELP-41', LEO);
    expect(kv(derive(w.b, w.config)).status).toBe('NEEDS_REVIEW');
  });
});

describe('R2-13: the default HELP spot-check list comes from the seed, with no separate constant', () => {
  it('there is no separate fixture constant, and the default preset equals the seed\'s group D by key', () => {
    expect('DEMO_SPOT_CHECK_ISSUES' in engine).toBe(false);
    const fixtures = SEED_TICKETS.filter((t) => t.group === 'D').map((t) => t.key);
    expect(DEMO.spotCheck.kind === 'fixed' ? [...DEMO.spotCheck.issues] : []).toEqual(fixtures);
    expect(engine.demoConfig().preset).toEqual(DEMO);
    expect(engine.demoConfig('HELP').preset).toEqual(DEMO);
  });
});
