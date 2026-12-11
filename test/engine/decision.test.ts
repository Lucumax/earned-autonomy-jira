import { describe, expect, it } from 'vitest';
import { STANDARD } from '../../src/engine';
import {
  HERON, KESTREL, KEY, LEO, LIN, MAYA, NORA, STRANGER, T0, DAY,
  agentCloser, builder, cfg, decide, derive, earn, flags, kv, person, std, trustedWorld, work,
} from './helpers';

// A1: the 5.3 close table, rows 0 to 9, in order.

describe('5.3 row 0: a roster account always goes through the agent rows', () => {
  it('Done to Done by a roster agent is not exempt: unbound ticket is refused NOT_WORKER', () => {
    const { b, config } = trustedWorld();
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-900', agentCloser(KESTREL), { doneToDone: true });
    expect(d.pass).toBe(false);
    expect(d.code).toBe('NOT_WORKER');
    expect(d.decisionRow).toBe(4);
  });

  it('a roster agent that someone put on the allowlist is still an agent', () => {
    const { b, config } = trustedWorld();
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-900', agentCloser(KESTREL), { flags: { allowlist: [KESTREL] } });
    expect(d.pass).toBe(false);
    expect(d.code).toBe('NOT_WORKER');
  });

  it('a roster agent whose lookup says "atlassian" or "customer" is still an agent', () => {
    const { b, config } = trustedWorld();
    const st = derive(b, config);
    for (const accountType of ['atlassian', 'customer'] as const) {
      const d = decide(st, config, 'HELP-900', { accountId: KESTREL, displayName: 'Kestrel', accountType });
      expect(d.pass).toBe(false);
      expect(d.code).toBe('NOT_WORKER');
    }
  });
});

describe('5.3 row 1: Done to Done', () => {
  it('passes, logged, for a person', () => {
    const b = builder();
    const config = cfg();
    const d = decide(derive(b, config), config, 'HELP-1', person(MAYA), { doneToDone: true });
    expect(d).toMatchObject({ pass: true, code: 'DONE_TO_DONE', decisionRow: 1 });
  });
  it('earns no credit even when the closer is a listed reviewer', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.approve('HELP-1', MAYA);
    b.close('HELP-1', MAYA, 1);
    const st = derive(b, cfg());
    expect(kv(st).streak).toBe(0);
    expect(st.tickets['HELP-1']!.stage).not.toBe('CLOSED');
  });
});

describe('5.3 row 2: the automation allowlist', () => {
  it('passes a named automation account, logged, no credit', () => {
    const b = builder();
    const config = cfg(undefined, { allowlist: ['acct-automation'] });
    work(b, 'HELP-1');
    const st0 = derive(b, config);
    const d = decide(st0, config, 'HELP-1', { accountId: 'acct-automation', accountType: 'app' });
    expect(d).toMatchObject({ pass: true, code: 'AUTOMATION', decisionRow: 2 });
    b.approve('HELP-1', 'acct-automation');
    b.close('HELP-1', 'acct-automation', 2);
    expect(kv(derive(b, config)).streak).toBe(0);
  });
  it('does not pass an account that is not on the allowlist as an app', () => {
    const config = cfg();
    const st = derive(builder(), config);
    const d = decide(st, config, 'HELP-1', { accountId: 'acct-other-app', accountType: 'app' });
    expect(d.pass).toBe(false);
  });
});

describe('5.3 row 3: a person passes; credit only for a listed reviewer\'s matching Approve', () => {
  it('passes a person', () => {
    const b = builder();
    work(b, 'HELP-1');
    const config = cfg();
    const d = decide(derive(b, config), config, 'HELP-1', person(MAYA));
    expect(d).toMatchObject({ pass: true, code: 'PERSON', decisionRow: 3 });
  });
  it('credit: a listed reviewer approves then closes', () => {
    const b = builder();
    earn(b, 1);
    expect(kv(derive(b, cfg())).streak).toBe(1);
  });
  it('no credit: other staff close without an Approve', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.close('HELP-1', STRANGER, 3);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('no credit: a requester self-resolve', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.close('HELP-1', LIN, 3);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
  it('no credit: an Approve by someone who is not a listed reviewer', () => {
    const b = builder();
    work(b, 'HELP-1');
    b.approveAndClose('HELP-1', STRANGER);
    expect(kv(derive(b, cfg())).streak).toBe(0);
  });
});

describe('5.3 row 4: an agent on a ticket unbound or bound to another worker', () => {
  it('refuses an unbound ticket with the exact text', () => {
    const config = cfg();
    const st = derive(builder(), config);
    const d = decide(st, config, 'HELP-77', agentCloser(KESTREL));
    expect(d).toMatchObject({
      pass: false,
      code: 'NOT_WORKER',
      decisionRow: 4,
      text: "Kestrel is not this ticket's worker. A person must close it.",
    });
  });
  it('refuses a ticket bound to another worker', () => {
    const b = builder();
    work(b, 'HELP-1', HERON);
    const config = cfg();
    const d = decide(derive(b, config), config, 'HELP-1', agentCloser(KESTREL));
    expect(d.code).toBe('NOT_WORKER');
  });
  it('an unknown app account is refused and named for the roster at Needs review', () => {
    const config = cfg();
    const d = decide(derive(builder(), config), config, 'HELP-1', { accountId: 'acct-new-app', displayName: 'Newbie', accountType: 'app' });
    expect(d.code).toBe('NOT_WORKER');
    expect(d.rosterAdd).toBe('acct-new-app');
  });
});

describe('5.3 rows 5 and 6: the bound worker with a live grant', () => {
  it('row 5 passes as a Trusted close', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    const d = decide(derive(b, config), config, 'HELP-300', agentCloser(KESTREL));
    expect(d).toMatchObject({ pass: true, code: 'TRUSTED_CLOSE', decisionRow: 5, text: 'Trusted close' });
    expect(d.row).toMatchObject({ worker: KESTREL, ticketTypeId: 'vpn', decisionRow: 5, requesterId: LIN, cycle: 0 });
  });
  it('row 6 refuses a spot check with the exact text', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-36'); // Demo fixture
    const st = derive(b, config);
    expect(st.bindings['HELP-36']!.spotCheckLabel).toBe('DEMO FIXTURE');
    const d = decide(st, config, 'HELP-36', agentCloser(KESTREL));
    expect(d).toMatchObject({ pass: false, code: 'SPOT_CHECK', decisionRow: 6, text: 'Spot check: a reviewer checks this one.' });
  });
  it('the panel label is Trusted close or Spot check only once the agent submits', () => {
    const { b, config } = trustedWorld();
    b.bind('HELP-301', KESTREL, 'vpn', LIN);
    b.bind('HELP-36', KESTREL, 'vpn', LIN);
    const st1 = derive(b, config);
    expect(st1.tickets['HELP-301']!.submitted).toBe(false);
    b.ready('HELP-301', KESTREL);
    b.ready('HELP-36', KESTREL);
    const st2 = derive(b, config);
    expect(st2.tickets['HELP-301']).toMatchObject({ submitted: true, label: 'Trusted close' });
    expect(st2.tickets['HELP-36']).toMatchObject({ submitted: true, label: 'Spot check' });
  });
});

describe('5.3 row 7: the bound worker, any other row 5 condition failing', () => {
  it('NEEDS_REVIEW before any trust', () => {
    const b = builder();
    work(b, 'HELP-1');
    const config = cfg();
    const d = decide(derive(b, config), config, 'HELP-1', agentCloser(KESTREL));
    expect(d).toMatchObject({
      pass: false,
      code: 'NEEDS_REVIEW',
      decisionRow: 7,
      text: 'Needs review: Kestrel is not yet trusted for VPN.',
    });
  });

  it('LOST_TRUST:<KEY> names the reopened ticket and the time, labelled', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    b.trustedClose('HELP-41', KESTREL);
    b.at(Date.UTC(2026, 11, 2, 9, 2, 0));
    b.reopen('HELP-41', LEO);
    work(b, 'HELP-43');
    const d = decide(derive(b, config), config, 'HELP-43', agentCloser(KESTREL));
    expect(d).toMatchObject({
      pass: false,
      code: 'LOST_TRUST:HELP-41',
      text: 'Needs review again: HELP-41 was reopened by its requester at 9:02 AM UTC.',
    });
  });

  it('NEW_VERSION after an admin declares a version', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    b.declare(KESTREL, 'Model A v4', NORA);
    const d = decide(derive(b, config), config, 'HELP-300', agentCloser(KESTREL));
    expect(d.code).toBe('NEW_VERSION');
    expect(d.pass).toBe(false);
    expect(d.text).toContain('admin declared a new version');
  });

  it('NEW_VERSION also for a ticket newly bound to the new deployment right after a Trusted cell reset', () => {
    const { b, config } = trustedWorld();
    b.declare(KESTREL, 'Model A v4', NORA);
    work(b, 'HELP-301');
    const d = decide(derive(b, config), config, 'HELP-301', agentCloser(KESTREL));
    expect(d.code).toBe('NEW_VERSION');
  });

  it('PAUSED when a granter paused autonomy', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    b.pause(MAYA);
    const st = derive(b, config);
    expect(kv(st).status).toBe('PAUSED');
    const d = decide(st, config, 'HELP-300', agentCloser(KESTREL));
    expect(d).toMatchObject({ pass: false, code: 'PAUSED', decisionRow: 7 });
  });

  it('HOLD when an event author cannot be resolved', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    work(b, 'HELP-301');
    b.trustedClose('HELP-301', KESTREL);
    b.reopen('HELP-301', null); // author unresolved
    const st = derive(b, config);
    expect(kv(st).status).toBe('HOLD');
    const d = decide(st, config, 'HELP-300', agentCloser(KESTREL));
    expect(d).toMatchObject({ pass: false, code: 'HOLD', decisionRow: 7 });
  });

  it('NEEDS_REVIEW when the ticket changed type after binding', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-300', agentCloser(KESTREL), { type: 'hardware' });
    expect(d.code).toBe('NEEDS_REVIEW');
    expect(d.text).toContain('changed hands or type');
  });

  it('NEEDS_REVIEW when a grant has expired (Standard 90 days)', () => {
    const w = standardTrusted();
    work(w.b, 'HELP-900');
    w.b.at(w.grantAt + 91 * DAY);
    w.b.reconcile();
    const st = derive(w.b, w.config);
    expect(kv(st).status).toBe('NEEDS_REVIEW');
    const d = decide(st, w.config, 'HELP-900', agentCloser(KESTREL));
    expect(d.pass).toBe(false);
    expect(d.code).toBe('NEEDS_REVIEW');
    expect(d.text).toContain('expired');
  });

  it('refuses when the derived cell says Trusted but the grant itself is past its expiry at `now`', () => {
    const w = standardTrusted();
    work(w.b, 'HELP-900');
    const st = derive(w.b, w.config);
    expect(kv(st).status).toBe('TRUSTED');
    const late = w.grantAt + 91 * DAY;
    const d = decide(st, w.config, 'HELP-900', agentCloser(KESTREL), { now: late, flags: { lastReconcileAt: late } });
    expect(d.pass).toBe(false);
  });
});

describe('5.3 row 8: storage unreadable or record missing', () => {
  it('a closer on the cached roster is refused', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-300', agentCloser(KESTREL), { flags: { storageReadable: false } });
    expect(d).toMatchObject({ pass: false, code: 'STORAGE_UNREADABLE', decisionRow: 8 });
  });
  it('a closer not on the cached roster, looked up as app, is refused', () => {
    const config = cfg();
    const st = derive(builder(), config);
    const d = decide(st, config, 'HELP-1', { accountId: 'acct-new-app', accountType: 'app' }, { flags: { storageReadable: false } });
    expect(d).toMatchObject({ pass: false, decisionRow: 8 });
  });
  it('a person passes with a log row', () => {
    const config = cfg();
    const st = derive(builder(), config);
    const d = decide(st, config, 'HELP-1', person(MAYA), { flags: { storageReadable: false } });
    expect(d).toMatchObject({ pass: true, code: 'PERSON', decisionRow: 8 });
  });
  it('if the lookup itself fails the close is refused with the reason shown (the only case a person is refused)', () => {
    const config = cfg();
    const st = derive(builder(), config);
    const d = decide(st, config, 'HELP-1', { accountId: MAYA }, { flags: { storageReadable: false } });
    expect(d.pass).toBe(false);
    expect(d.code).toBe('STORAGE_UNREADABLE');
    expect(d.text).toContain('could not look up');
  });
  it('a missing record is treated the same way for an agent', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-300', agentCloser(KESTREL), { flags: { recordMissing: true } });
    expect(d).toMatchObject({ pass: false, decisionRow: 8 });
  });
  it('a roster ID that is missing from the cache but present in storage is still an agent when storage works', () => {
    const { b, config } = trustedWorld();
    const st = derive(b, config);
    const d = decide(st, config, 'HELP-77', agentCloser(KESTREL), { flags: { cachedRoster: [] } });
    expect(d.code).toBe('NOT_WORKER');
  });
  it('Done to Done by a non-roster account still passes while storage is down (payload only)', () => {
    const config = cfg();
    const d = decide(derive(builder(), config), config, 'HELP-1', person(MAYA), { doneToDone: true, flags: { storageReadable: false } });
    expect(d).toMatchObject({ pass: true, decisionRow: 1 });
  });
  it('a closer with no account ID is refused', () => {
    const config = cfg();
    const d = decide(derive(builder(), config), config, 'HELP-1', { accountId: null });
    expect(d.pass).toBe(false);
  });
  it('a storage-readable, non-roster closer whose type is unknown is refused (never an exemption)', () => {
    const config = cfg();
    const d = decide(derive(builder(), config), config, 'HELP-1', { accountId: 'acct-mystery' });
    expect(d.pass).toBe(false);
  });
});

describe('5.3 row 9: reconcile older than 26 hours (Standard)', () => {
  it('Trusted cells act as Needs review until it runs', () => {
    const w = standardTrusted();
    work(w.b, 'HELP-900');
    // 27 hours after the last reconcile
    w.b.at(w.grantAt + 27 * 3_600_000);
    const st = derive(w.b, w.config, w.b.now);
    expect(kv(st).status).toBe('HOLD');
    const d = decide(st, w.config, 'HELP-900', agentCloser(KESTREL), { now: w.b.now });
    expect(d).toMatchObject({ pass: false, code: 'HOLD' });
    expect(d.text).toContain('26 hours');
  });
  it('passes again once reconcile has run', () => {
    const w = standardTrusted();
    work(w.b, 'HELP-900');
    w.b.at(w.grantAt + 27 * 3_600_000);
    w.b.reconcile();
    const st = derive(w.b, w.config, w.b.now + 1);
    expect(kv(st).status).toBe('TRUSTED');
    const d = decide(st, w.config, 'HELP-900', agentCloser(KESTREL), { now: w.b.now + 1 });
    expect(d.pass).toBe(true);
  });
  it('the closeDecision itself checks the reconcile age, not only the cell', () => {
    const w = standardTrusted();
    work(w.b, 'HELP-900');
    const st = derive(w.b, w.config);
    const d = decide(st, w.config, 'HELP-900', agentCloser(KESTREL), { flags: { lastReconcileAt: null } });
    expect(d.code).toBe('HOLD');
  });
  it('the Demo preset has no stale rule', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-300');
    const st = derive(b, config);
    expect(st.lastReconcileAt).toBeNull();
    expect(decide(st, config, 'HELP-300', agentCloser(KESTREL)).pass).toBe(true);
  });
});

describe('allowlist hygiene (A12b)', () => {
  it('the admin page refuses to add a roster ID to the allowlist', async () => {
    const { addToAllowlist, addToRoster, effectiveAllowlist } = await import('../../src/engine');
    const config = cfg();
    const r = addToAllowlist(['acct-automation'], config.roster, KESTREL);
    expect(r.ok).toBe(false);
    expect(r.allowlist).toEqual(['acct-automation']);
    expect(addToAllowlist(['acct-automation'], config.roster, 'acct-other').ok).toBe(true);
    // adding an agent to the roster removes it from the allowlist
    const added = addToRoster(config.roster, ['acct-automation', 'acct-new'], { id: 'acct-new', displayName: 'New', version: 'v1' });
    expect(added.allowlist).toEqual(['acct-automation']);
    expect(added.roster.map((a) => a.id)).toContain('acct-new');
    // a stale allowlist that still holds a roster ID is filtered
    expect(effectiveAllowlist([KESTREL, 'acct-automation'], config.roster)).toEqual(['acct-automation']);
  });
});

// ---- helpers local to this file

function standardTrusted() {
  const config = std();
  const b = builder(T0);
  earn(b, 10, { gap: DAY });
  b.advance(15 * DAY);
  const grantAt = b.now;
  b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
  b.reconcile();
  const st = derive(b, config);
  if (kv(st).status !== 'TRUSTED') throw new Error('standardTrusted: expected Trusted, got ' + kv(st).status);
  return { b, config, grantAt };
}
void KEY; void flags;
