import { describe, expect, it } from 'vitest';
import * as engine from '../../src/engine';
import {
  DEMO, SEED_TICKETS, STANDARD, append, closeDecision, deriveState, grant, issueIdOf, newLedger, reconcileTargets, resetDemo, runGoldenPath,
  spotByte, EventBuilder, type EngineEvent,
} from '../../src/engine';
import {
  DAY, HERON, KESTREL, KEY, LEO, LIN, MAYA, NORA, STRANGER, T0,
  agentCloser, builder, cfg, decide, derive, earn, flags, kv, person, std, trustedWorld, work,
} from './helpers';

// Regression tests for the Codex engine review R1 (docs/reviews/CODEX_ENGINE_R1.md).
// Each test is the reviewer's scenario, written before the fix and seen to fail (H21).
// The finding number is in the describe title.

const trustedKestrel = (config = cfg()) => trustedWorld(config);

describe('R1-1: closeDecision binds the decision to THIS issue and an explicitly current deployment', () => {
  it('a valid binding for HELP-300 does not release an unbound HELP-999', () => {
    const { b, config } = trustedKestrel();
    work(b, 'HELP-300');
    const st = derive(b, config);
    expect(decide(st, config, 'HELP-300', agentCloser(KESTREL)).code).toBe('TRUSTED_CLOSE'); // control
    const d = closeDecision(
      { issue: 'HELP-999', ticketTypeId: 'vpn', ticketTypeName: 'VPN', doneToDone: false },
      st.bindings['HELP-300']!, agentCloser(KESTREL), st.cells, st.grants, flags(st, config), st.asOf,
    );
    expect(d.pass).toBe(false);
    expect(d.code).toBe('NOT_WORKER');
    expect(d.row.issue).toBe('HELP-999');
    expect(d.row.worker).toBeNull(); // the evidence row never borrows another ticket's binding
  });
  it('a missing current-deployment map refuses; it never passes', () => {
    const { b, config } = trustedKestrel();
    work(b, 'HELP-300');
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-300', agentCloser(KESTREL), { flags: { currentDeployments: {} } });
    expect(d.pass).toBe(false);
    expect(d.decisionRow).toBe(7);
  });
  it('a stale deployment in the map still refuses as a new version', () => {
    const { b, config } = trustedKestrel();
    work(b, 'HELP-300');
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-300', agentCloser(KESTREL), { flags: { currentDeployments: { [KESTREL]: `${KESTREL}@d9` } } });
    expect(d).toMatchObject({ pass: false, code: 'NEW_VERSION' });
  });
});

describe('R1-2: Standard binding needs the stable Jira issue ID; never hash a fallback', () => {
  // an issue whose real Jira ID makes it a spot check but whose key, hashed as a fallback, would not
  const fixture = (() => {
    for (let n = 200; n < 5000; n++) {
      const key = `HELP-${n}`;
      if (spotByte(KEY, issueIdOf(key)) < 51 && spotByte(KEY, key) >= 51) return key;
    }
    throw new Error('no fixture');
  })();
  function standardTrusted() {
    const config = std();
    const b = builder();
    earn(b, 10);
    b.advance(15 * DAY);
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    b.reconcile();
    return { b, config };
  }
  it('an agent action without an issue ID does not bind, so no Trusted close', () => {
    const { b, config } = standardTrusted();
    const raw = { id: 'raw-1', at: b.now, type: 'AGENT_ACTION', issue: fixture, changelogId: 'raw-cl', actor: KESTREL, ticketTypeId: 'vpn', requesterId: LIN };
    b.advance(10_000);
    b.ready(fixture, KESTREL);
    const st = deriveState([...b.events, raw], config, b.now);
    expect(kv(st).status).toBe('TRUSTED'); // control: the cell is Trusted
    expect(st.bindings[fixture]).toBeUndefined();
    const d = decide(st, config, fixture, agentCloser(KESTREL));
    expect(d.pass).toBe(false);
    expect(d.code).toBe('NOT_WORKER');
  });
  it('with the real issue ID the same ticket binds and is a spot check', () => {
    const { b, config } = standardTrusted();
    b.bind(fixture, KESTREL, 'vpn', LIN);
    b.ready(fixture, KESTREL);
    const st = derive(b, config);
    expect(st.bindings[fixture]!.spotCheck).toBe(true);
    expect(decide(st, config, fixture, agentCloser(KESTREL)).code).toBe('SPOT_CHECK');
  });
});

describe('R1-3: a row-2 (allowlist) close never gives credit, even from a listed reviewer', () => {
  it('Maya on the reviewer list and the allowlist: three Approves and row-2 closes earn nothing', () => {
    const config = cfg(undefined, { allowlist: [MAYA] });
    const b = builder();
    for (const k of ['HELP-101', 'HELP-102', 'HELP-103']) {
      work(b, k);
      b.approve(k, MAYA);
      b.close(k, MAYA, 2);
    }
    const st = derive(b, config);
    expect(kv(st).streak).toBe(0);
    expect(kv(st).proposal).toBeNull();
    expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(false);
  });
  it('control: the same three as row-3 person closes earn the proposal', () => {
    const b = builder();
    earn(b, 3);
    expect(kv(derive(b, cfg())).proposal).not.toBeNull();
  });
});

describe('R1-4: credit is linked to the Approve that caused the close', () => {
  it('an Approve that closed nothing, then Approve with changes, then a close: no credit', () => {
    const b = builder();
    for (const k of ['HELP-101', 'HELP-102', 'HELP-103']) {
      work(b, k);
      b.approve(k, MAYA);
      b.approveWithChanges(k, MAYA);
      b.close(k, MAYA, 3);
    }
    const st = derive(b, cfg());
    expect(kv(st).streak).toBe(0);
    expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(false);
  });
  it('an Approve then a Send back then a close: no credit', () => {
    const b = builder();
    work(b, 'HELP-101');
    b.approve('HELP-101', MAYA);
    b.sendBack('HELP-101', MAYA);
    work(b, 'HELP-101'); // the agent resubmits
    b.close('HELP-101', MAYA, 3);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('an Approve then an agent write (resubmit) then a close: no credit', () => {
    const b = builder();
    work(b, 'HELP-101');
    b.approve('HELP-101', MAYA);
    b.ready('HELP-101', KESTREL);
    b.close('HELP-101', MAYA, 3);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('an Approve by another reviewer last, then Maya closes: no credit', () => {
    const b = builder();
    const config = cfg(undefined, { reviewers: { vpn: [MAYA, NORA], hardware: [MAYA], software: [MAYA] } });
    work(b, 'HELP-101');
    b.approve('HELP-101', MAYA);
    b.approve('HELP-101', NORA);
    b.close('HELP-101', MAYA, 3);
    expect(kv(derive(b, config)).streak).toBe(0);
  });
  it('control: the immediately preceding Approve by the closer earns credit, and the credit names that Approve', () => {
    const b = builder();
    work(b, 'HELP-101');
    b.approve('HELP-101', MAYA);
    b.close('HELP-101', MAYA, 3);
    const st = derive(b, cfg());
    expect(kv(st).streak).toBe(1);
    const c = st.signals.find((s) => s.kind === 'CREDIT');
    const approve = b.events.find((e) => e.type === 'APPROVE') as { changelogId: string };
    expect(c && c.kind === 'CREDIT' ? c.panelActionId : null).toBe(approve.changelogId);
  });
});

describe('R1-5: a counted reopen is judged against the recorded close', () => {
  function closedByKestrel(config = cfg()) {
    const w = trustedWorld(config);
    work(w.b, 'HELP-41', KESTREL, 'vpn', LEO);
    w.b.trustedClose('HELP-41', KESTREL);
    return w;
  }
  it('the request type changes after the close, then the requester reopens: Trusted is lost', () => {
    const { b, config } = closedByKestrel();
    b.typeChange('HELP-41', NORA, 'hardware');
    b.reopen('HELP-41', LEO);
    const c = kv(derive(b, config));
    expect(c.status).toBe('NEEDS_REVIEW');
    expect(c.reasons[0]).toMatchObject({ code: 'LOST_TRUST', cause: 'REOPEN', issue: 'HELP-41' });
  });
  it('a handoff after the close, then the requester reopens: the original deployment still pays', () => {
    const { b, config } = closedByKestrel();
    b.handoff('HELP-41', NORA, HERON);
    b.reopen('HELP-41', LEO);
    expect(kv(derive(b, config)).status).toBe('NEEDS_REVIEW');
  });
  it('a resolution loss, a new grant, then the requester reopens within 30 days: the new grant is lost', () => {
    const { b, config } = closedByKestrel();
    b.resolutionChange('HELP-41', NORA); // separate changelog entry: loss
    expect(kv(derive(b, config)).status).toBe('NEEDS_REVIEW');
    earn(b, 3, { prefix: 'B' });
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    expect(kv(derive(b, config)).status).toBe('TRUSTED'); // control: a new grant exists
    b.reopen('HELP-41', LEO);
    const c = kv(derive(b, config));
    expect(c.status).toBe('NEEDS_REVIEW');
    expect(c.reasons[0]).toMatchObject({ code: 'LOST_TRUST', cause: 'REOPEN' });
  });
  it('the same reopen delivered twice is one loss; a reopen after 30 days is still not counted', () => {
    const { b, config } = closedByKestrel();
    const e = b.reopen('HELP-41', LEO);
    const st1 = deriveState(b.events, config, b.now);
    const st2 = deriveState([...b.events, { ...e, id: 'redelivered' }], config, b.now);
    expect(st2.signals.filter((s) => s.kind === 'LOSS')).toHaveLength(st1.signals.filter((s) => s.kind === 'LOSS').length);
    const late = closedByKestrel();
    late.b.advance(31 * DAY);
    late.b.reopen('HELP-41', LEO);
    expect(kv(derive(late.b, late.config)).status).toBe('TRUSTED');
  });
});

describe('R1-6: a resolution change is identified by changelog ID, not timestamp', () => {
  function world() {
    const w = trustedWorld();
    work(w.b, 'HELP-41', KESTREL, 'vpn', LEO);
    const close = w.b.trustedClose('HELP-41', KESTREL);
    return { ...w, close };
  }
  it('a person edits the resolution in a separate changelog entry with the same timestamp: loss', () => {
    const { b, config, close } = world();
    const edit = { ...b.resolutionChange('HELP-41', NORA), at: close.at, changelogId: 'cl-separate-edit' };
    b.events[b.events.length - 1] = edit;
    const c = kv(derive(b, config));
    expect(c.status).toBe('NEEDS_REVIEW');
    expect(c.reasons[0]).toMatchObject({ cause: 'RESOLUTION_CHANGE' });
  });
  it('the resolution item inside the close\'s own changelog entry is part of the close, whatever its timestamp or order', () => {
    for (const offset of [0, -500, 500]) {
      const { b, config, close } = world();
      const part = { ...b.resolutionChange('HELP-41', NORA), at: close.at + offset, changelogId: close.changelogId };
      b.events[b.events.length - 1] = part;
      expect(kv(derive(b, config)).status).toBe('TRUSTED');
    }
  });
});

describe('R1-7: a bound close with an unresolved closer puts the cell in Hold until reconcile resolves it', () => {
  it('Hold blocks another ticket in the cell, and clears when the author is resolved', () => {
    const { b, config } = trustedKestrel();
    work(b, 'HELP-300');
    work(b, 'HELP-301');
    const unresolved = b.close('HELP-300', null, 5);
    const st = derive(b, config);
    expect(kv(st).status).toBe('HOLD');
    const d = decide(st, config, 'HELP-301', agentCloser(KESTREL));
    expect(d).toMatchObject({ pass: false, code: 'HOLD' });
    // reconcile re-reads the changelog and delivers the same entry with the author resolved
    const resolved = { ...unresolved, id: 'reconciled', closer: KESTREL } as EngineEvent;
    const st2 = deriveState([...b.events, resolved], config, b.now);
    expect(kv(st2).status).toBe('TRUSTED');
    expect(decide(st2, config, 'HELP-301', agentCloser(KESTREL)).code).toBe('TRUSTED_CLOSE');
  });
});

describe('R1-8: roster writes come only from verified discovery or an admin, never an agent or a person', () => {
  function reopenAfterRosterWrite(add: (b: EventBuilder) => void) {
    const { b, config } = trustedKestrel();
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    b.trustedClose('HELP-41', KESTREL);
    add(b);
    b.reopen('HELP-41', LEO);
    return { st: derive(b, config) };
  }
  it('a ROSTER_ADD for Leo by a discovered app, by a stranger, by an unresolved author or by Leo himself is refused', () => {
    for (const by of ['acct-newbie', STRANGER, null, LEO, KESTREL]) {
      const { st } = reopenAfterRosterWrite((b) => {
        b.rosterAdd('acct-newbie', 'Newbie', 'v0.1');
        b.rosterAdd(LEO, 'Leo', 'v1', by);
      });
      expect(st.roster.map((a) => a.id)).not.toContain(LEO);
      expect(kv(st).status).toBe('NEEDS_REVIEW'); // Leo's reopen is a counted reopen
    }
  });
  it('a person who lacks admin rights cannot add anyone; an admin can; discovery accepts only an app', () => {
    const b = builder();
    b.rosterAdd('acct-by-maya', 'ByMaya', 'v1', MAYA); // a granter is not an admin
    b.rosterAdd('acct-by-nora', 'ByNora', 'v1', NORA); // an admin
    const st = derive(b, cfg());
    const ids = st.roster.map((a) => a.id);
    expect(ids).not.toContain('acct-by-maya');
    expect(ids).toContain('acct-by-nora');
  });
  it('verified discovery of an app account joins the roster; a discovered person account never does', () => {
    const b = builder();
    b.rosterDiscovered('acct-newbie', 'Newbie', 'v0.1', 'app');
    b.rosterDiscovered(LEO, 'Leo', 'v0.1', 'atlassian');
    b.rosterDiscovered(MAYA, 'Maya', 'v0.1', 'app'); // even a lying lookup cannot enrol a configured person
    const st = derive(b, cfg());
    expect(st.roster.map((a) => a.id)).toContain('acct-newbie');
    expect(st.roster.map((a) => a.id)).not.toContain(LEO);
    expect(st.roster.map((a) => a.id)).not.toContain(MAYA);
  });
});

describe('R1-9: Demo provenance is stamped at ingestion; Reset removes every Demo grant and evidence', () => {
  const grantReq = (at: number) => ({ id: 'g-demo', at, by: MAYA, agentId: KESTREL, deploymentId: `${KESTREL}@d1`, ticketTypeId: 'vpn' });
  it('ten Demo approvals with the default source, a grant 15 days later with no source: Reset deletes it, Standard never sees it', () => {
    const b = builder();
    earn(b, 10);
    let ledger = newLedger([], 'Demo');
    ledger = append(ledger, ...b.events);
    const r = grant(ledger, ledger.version, grantReq(b.now + 15 * DAY), cfg());
    if (!r.ok) throw new Error(r.message);
    expect(r.grant.source).toBe('DEMO');
    expect(r.ledger.events.every((e) => e.source === 'DEMO')).toBe(true);
    const reset = resetDemo(r.ledger);
    expect(reset.events).toHaveLength(0);
    const st = deriveState(reset.events, std(), b.now + 16 * DAY);
    expect(st.grants).toHaveLength(0);
    expect(st.evidence).toHaveLength(0);
    expect(kv(st).status).toBe('NEEDS_REVIEW');
  });
  it('even when the events were written as LIVE, the grant itself is stamped from the active preset', () => {
    const b = builder();
    earn(b, 10);
    const ledger = append(newLedger([], 'Demo'), ...b.events);
    const r = grant(ledger, ledger.version, grantReq(b.now + 15 * DAY), cfg());
    if (!r.ok) throw new Error(r.message);
    expect(r.grant.source).toBe('DEMO');
    const st = deriveState(resetDemo(r.ledger).events, std(), b.now + 16 * DAY);
    expect(st.grants).toHaveLength(0);
    expect(kv(st).status).not.toBe('TRUSTED');
  });
  it('a Demo-sourced event under Standard is ignored, so a switch never revives a Demo grant', () => {
    const demo = new EventBuilder(T0, 'DEMO', 'd');
    earn(demo, 10);
    demo.advance(15 * DAY);
    demo.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
    const st = deriveState(demo.events, std(), demo.now + DAY);
    expect(st.grants).toHaveLength(0);
    expect(kv(st).status).not.toBe('TRUSTED');
    expect(st.rejected.length).toBeGreaterThan(0);
  });
  it('a Standard grant request that claims Demo provenance is refused', () => {
    const ledger = newLedger([], 'Standard');
    const r = grant(ledger, ledger.version, { ...grantReq(T0), source: 'DEMO' }, std());
    expect(r).toMatchObject({ ok: false, code: 'PRESET_MISMATCH' });
  });
});

describe('R1-10: row 8 honours cached roster membership when the record is missing', () => {
  it('Kestrel only on the cached roster, record missing, lookup says atlassian: refused', () => {
    const { b, config } = trustedKestrel();
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-77', { accountId: KESTREL, displayName: 'Kestrel', accountType: 'atlassian' }, {
      flags: { recordMissing: true, roster: [], cachedRoster: [KESTREL] },
    });
    expect(d.pass).toBe(false);
    expect(d.code).toBe('STORAGE_UNREADABLE');
  });
});

describe('R1-11: reconcile targets come from close evidence in the last 35 days, including tickets open now', () => {
  it('a ticket closed by Kestrel and reopened by Kestrel is still a target', () => {
    const { b, config } = trustedKestrel();
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    b.trustedClose('HELP-41', KESTREL);
    b.advance(DAY);
    b.reopen('HELP-41', KESTREL); // clears closedAt on the binding
    const st = derive(b, config);
    expect(st.bindings['HELP-41']!.closedAt).toBeNull();
    expect(reconcileTargets(st, b.now)).toContain('HELP-41');
  });
  it('closes older than 35 days are not targets; closes inside the window are, once each', () => {
    const { b, config } = trustedKestrel();
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    b.trustedClose('HELP-41', KESTREL);
    b.close('HELP-41', MAYA, 3); // a second close of the same ticket
    const st = derive(b, config);
    expect(reconcileTargets(st, b.now + 34 * DAY)).toEqual(expect.arrayContaining(['HELP-41']));
    expect(reconcileTargets(st, b.now + 40 * DAY)).not.toContain('HELP-41');
    expect(reconcileTargets(st, b.now + DAY).filter((k) => k === 'HELP-41')).toHaveLength(1);
  });
});

describe('R1-12: a cache miss on a person\'s account type is resolved by a lookup', () => {
  it('healthy storage, Maya\'s type missing from cache: the resolver looks her up and the close passes as a person', async () => {
    const b = builder();
    work(b, 'HELP-1');
    const config = cfg();
    const st = derive(b, config);
    const calls: string[] = [];
    const d = await engine.closeDecisionResolved(
      { issue: 'HELP-1', ticketTypeId: 'vpn', ticketTypeName: 'VPN', doneToDone: false },
      st.bindings['HELP-1']!, { accountId: MAYA, displayName: 'Maya' }, st.cells, st.grants, flags(st, config), st.asOf,
      async (id) => { calls.push(id); return 'atlassian' as const; },
    );
    expect(calls).toEqual([MAYA]);
    expect(d).toMatchObject({ pass: true, code: 'PERSON', decisionRow: 3 });
  });
  it('the synchronous gate flags an unresolved miss as needing a lookup', () => {
    const b = builder();
    work(b, 'HELP-1');
    const config = cfg();
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-1', { accountId: MAYA, displayName: 'Maya' });
    expect(d.pass).toBe(false);
    expect(d.needsLookup).toBe(true);
  });
  it('a failed lookup during a storage outage is the one case that refuses a person, with the reason', async () => {
    const b = builder();
    work(b, 'HELP-1');
    const config = cfg();
    const st = derive(b, config);
    const d = await engine.closeDecisionResolved(
      { issue: 'HELP-1', ticketTypeId: 'vpn', ticketTypeName: 'VPN', doneToDone: false },
      st.bindings['HELP-1']!, { accountId: MAYA, displayName: 'Maya' }, st.cells, st.grants,
      flags(st, config, { storageReadable: false }), st.asOf,
      async () => { throw new Error('jira down'); },
    );
    expect(d).toMatchObject({ pass: false, code: 'STORAGE_UNREADABLE', decisionRow: 8 });
    expect(d.needsLookup).toBeUndefined();
  });
  it('a roster account is never looked up', async () => {
    const { b, config } = trustedKestrel();
    work(b, 'HELP-300');
    const st = derive(b, config);
    let called = 0;
    const d = await engine.closeDecisionResolved(
      { issue: 'HELP-300', ticketTypeId: 'vpn', ticketTypeName: 'VPN', doneToDone: false },
      st.bindings['HELP-300']!, { accountId: KESTREL, displayName: 'Kestrel' }, st.cells, st.grants, flags(st, config), st.asOf,
      async () => { called += 1; return 'atlassian' as const; },
    );
    expect(called).toBe(0);
    expect(d.code).toBe('TRUSTED_CLOSE');
  });
});

describe('R1-13: Demo spot-check fixtures come from the seed by key; step labels render computed counts', () => {
  it('remapping the sample project to SUP keeps the six spot checks and the 32 closes', () => {
    const run = runGoldenPath('SUP');
    const s4 = run.steps.find((s) => s.step === '4')!;
    expect(s4.decisions.filter((d) => d.code === 'SPOT_CHECK').map((d) => d.issue)).toEqual(['SUP-35', 'SUP-36', 'SUP-37', 'SUP-38', 'SUP-39', 'SUP-40']);
    expect(s4.decisions.filter((d) => d.pass)).toHaveLength(32);
    expect(s4.counters).toEqual({ needsYou: 9, reviewsNoLongerDone: 32 });
  });
  it('the step 4 label is computed from the closes that passed', () => {
    const run = runGoldenPath();
    const s4 = run.steps.find((s) => s.step === '4')!;
    const passed = s4.decisions.filter((d) => d.pass).length;
    expect(s4.label).toBe(`Shrink: Kestrel retries and ${passed} closes pass.`);
    expect(run.steps.find((s) => s.step === '1')!.label).toContain('HELP-41');
  });
  it('the default demo config still carries the HELP fixtures from the seed', () => {
    const fixtures = SEED_TICKETS.filter((t) => t.group === 'D').map((t) => t.key);
    if (DEMO.spotCheck.kind === 'fixed') expect([...DEMO.spotCheck.issues]).toEqual(fixtures);
    expect(engine.demoConfig('SUP').sampleProjectKey).toBe('SUP');
    const sc = engine.demoConfig('SUP').preset.spotCheck;
    expect(sc.kind === 'fixed' ? sc.issues : []).toEqual(fixtures.map((k) => k.replace('HELP-', 'SUP-')));
  });
});

describe('R1-15: ordering uses stable logical event identity, so redelivered duplicates cannot change the result', () => {
  // three Approve and close pairs that share one timestamp
  function tied() {
    const b = builder();
    const events: EngineEvent[] = [];
    for (const k of ['HELP-101', 'HELP-102', 'HELP-103']) {
      work(b, k);
      const t = b.now + 5000;
      const close = { ...b.close(k, MAYA, 3), at: t, id: `a-close-${k}` }; // the close's envelope ID sorts first
      const approve = { ...b.approve(k, MAYA), at: t, id: `z-approve-${k}` };
      b.events.splice(b.events.length - 2, 2);
      events.push(close, approve);
    }
    return { events: [...b.events, ...events], b };
  }
  it('Approves redelivered with smaller or larger envelope IDs and the same changelog IDs leave the state unchanged', () => {
    const { events, b } = tied();
    const config = cfg();
    const asOf = b.now + 100 * DAY;
    const base = deriveState(events, config, asOf);
    const dupes = (f: (id: string) => string) => events.filter((e) => e.type === 'APPROVE').map((e) => ({ ...e, id: f(e.id) }) as EngineEvent);
    const smaller = deriveState([...events, ...dupes((id) => `0-${id}`)], config, asOf);
    const larger = deriveState([...events, ...dupes((id) => `~${id}`)], config, asOf);
    const strip = (s: typeof base) => ({ ...s, rejected: [] });
    expect(strip(smaller)).toEqual(strip(base));
    expect(strip(larger)).toEqual(strip(base));
  });
});

void DEMO; void STANDARD; void person; void LIN;
