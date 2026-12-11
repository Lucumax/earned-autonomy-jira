import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE } from '../../src/engine';
import { runValidator, decideTransition } from '../../src/forge/validator';
import { KESTREL, MAYA, T0, earnedEvents, loadEvents, makeEnv, payload, demoStoredConfig } from './helpers';
import { K } from '../../src/forge/store';

// Every row of the 5.3 table through the real handler, with mocked storage and payload.

describe('validator handler: 5.3 rows 0 to 9', () => {
  it('row 0 and 4: a roster agent is never an exemption; an unbound ticket is refused NOT_WORKER with the spec text', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    // Jira reports Kestrel as a person (atlassian): the roster still wins.
    env.jira.users.set(KESTREL, { accountType: 'atlassian', displayName: 'Kestrel' });
    const r = await runValidator(env.deps, payload('HELP-99', KESTREL));
    expect(r.result).toBe(false);
    expect(r.errorMessage).toBe("Kestrel is not this ticket's worker. A person must close it.");
    expect((await decideTransition(env.deps, payload('HELP-99', KESTREL))).decisionRow).toBe(4);
  });

  it('row 0: an agent put on the allowlist by hand is still refused', async () => {
    const env = await makeEnv(demoStoredConfig({ allowlist: [KESTREL] }));
    await loadEvents(env, earnedEvents());
    const d = await decideTransition(env.deps, payload('HELP-99', KESTREL));
    expect(d.pass).toBe(false);
    expect(d.code).toBe('NOT_WORKER');
  });

  it('row 1: Done to Done passes, logged', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const d = await decideTransition(env.deps, payload('HELP-1', MAYA, '10', '11'));
    expect(d.pass).toBe(true);
    expect(d.code).toBe('DONE_TO_DONE');
    expect(d.decisionRow).toBe(1);
  });

  it('row 2: a named automation account passes with no credit', async () => {
    const env = await makeEnv(demoStoredConfig({ allowlist: ['acct-bot'] }));
    await loadEvents(env, earnedEvents());
    const d = await decideTransition(env.deps, payload('HELP-41', 'acct-bot'));
    expect(d.pass).toBe(true);
    expect(d.code).toBe('AUTOMATION');
  });

  it('row 3: a person passes (cached type, then one lookup is not repeated)', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const d = await decideTransition(env.deps, payload('HELP-41', PEOPLE.leo));
    expect(d.pass).toBe(true);
    expect(d.code).toBe('PERSON');
    expect(await env.kv.get(K.user(PEOPLE.leo))).toMatchObject({ accountType: 'atlassian' });
    env.jira.failUserLookup = true; // a second close needs no lookup: the type is cached
    expect((await decideTransition(env.deps, payload('HELP-41', PEOPLE.leo))).pass).toBe(true);
  });

  it('row 5: the bound worker with a live grant passes as Trusted close', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    env.jira.issues.set('HELP-41', { id: '10041', key: 'HELP-41', projectKey: 'HELP', reporterId: PEOPLE.leo, statusName: 'Ready for review', assigneeId: KESTREL, requestTypeId: 'rt-vpn', labels: [] });
    const r = await runValidator(env.deps, payload('HELP-41', KESTREL));
    expect(r).toEqual({ result: true });
    expect((await decideTransition(env.deps, payload('HELP-41', KESTREL))).code).toBe('TRUSTED_CLOSE');
  });

  it('row 6: a spot check is refused with its own text', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const r = await runValidator(env.deps, payload('HELP-35', KESTREL));
    expect(r).toEqual({ result: false, errorMessage: 'Spot check: a reviewer checks this one.' });
  });

  it('row 7: NEEDS_REVIEW before a grant, LOST_TRUST naming the ticket, NEW_VERSION, PAUSED, HOLD', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    // Hardware was never trusted.
    expect((await decideTransition(env.deps, payload('HELP-42', KESTREL))).code).toBe('NEEDS_REVIEW');

    // A requester's reopen of an earlier close ends VPN trust and names that ticket.
    const b = new EventBuilder(T0 + 600_000, 'DEMO', 'u');
    b.reopen('HELP-1', PEOPLE.lin);
    await loadEvents(env, b.events);
    const lost = await decideTransition(env.deps, payload('HELP-41', KESTREL));
    expect(lost.code).toBe('LOST_TRUST:HELP-1');
    expect(lost.text).toMatch(/^Needs review again: HELP-1 was reopened by its requester at /);

    // Pause (granters only): a fresh grant first, then pause.
    const env2 = await makeEnv();
    await loadEvents(env2, earnedEvents());
    const p = new EventBuilder(T0 + 700_000, 'DEMO', 'p');
    p.pause(MAYA);
    await loadEvents(env2, p.events);
    expect((await decideTransition(env2.deps, payload('HELP-41', KESTREL))).code).toBe('PAUSED');

    // A declared version ends the grant in one update.
    const env3 = await makeEnv();
    await loadEvents(env3, earnedEvents());
    const v = new EventBuilder(T0 + 800_000, 'DEMO', 'v');
    v.declare(KESTREL, 'Model A v4', PEOPLE.nora);
    await loadEvents(env3, v.events);
    const nv = await decideTransition(env3.deps, payload('HELP-41', KESTREL));
    expect(nv.code).toBe('NEW_VERSION');
    expect(nv.text).toContain('an admin declared a new version');

    // An unresolved author (null) holds the cell.
    const env4 = await makeEnv();
    await loadEvents(env4, earnedEvents());
    const h = new EventBuilder(T0 + 900_000, 'DEMO', 'h');
    h.reopen('HELP-1', null);
    await loadEvents(env4, h.events);
    expect((await decideTransition(env4.deps, payload('HELP-41', KESTREL))).code).toBe('HOLD');
  });

  it('row 8: storage unreadable. Cached roster closer refused; app refused; person passes; failed lookup refused with the reason', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    await runValidator(env.deps, payload('HELP-41', MAYA)); // a successful read warms the cached roster
    env.kv.failReads = true;

    const agent = await decideTransition(env.deps, payload('HELP-41', KESTREL));
    expect(agent.pass).toBe(false);
    expect(agent.code).toBe('STORAGE_UNREADABLE');
    expect(agent.text).toBe("Kestrel's record cannot be read right now. A person must close this ticket.");

    env.jira.users.set('acct-newapp', { accountType: 'app', displayName: 'New app' });
    const app = await decideTransition(env.deps, payload('HELP-41', 'acct-newapp'));
    expect(app.pass).toBe(false);
    expect(app.code).toBe('STORAGE_UNREADABLE');

    const person = await decideTransition(env.deps, payload('HELP-41', PEOPLE.nora));
    expect(person.pass).toBe(true);
    expect(person.decisionRow).toBe(8);

    env.jira.failUserLookup = true;
    const failed = await decideTransition(env.deps, payload('HELP-41', 'acct-someone-else'));
    expect(failed.pass).toBe(false);
    expect(failed.text).toContain('Jira could not look up this account');
  });

  it('row 8: no gate record at all (never set up) is treated as storage unreadable', async () => {
    const env = await makeEnv();
    const d = await decideTransition(env.deps, payload('HELP-41', MAYA));
    // Maya is a person: lookup works, so she passes with the row 8 log text.
    expect(d.pass).toBe(true);
    expect(d.decisionRow).toBe(8);
  });

  it('row 9: reconcile older than the preset window turns Trusted cells into Hold', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const gate = (await env.kv.get<Record<string, unknown>>(K.gate)) as { preset: Record<string, unknown> } & Record<string, unknown>;
    await env.kv.set(K.gate, { ...gate, preset: { ...gate.preset, reconcileStaleHours: 26 }, lastReconcileAt: env.clock.t - 30 * 3_600_000 });
    const d = await decideTransition(env.deps, payload('HELP-41', KESTREL));
    expect(d.pass).toBe(false);
    expect(d.code).toBe('HOLD');
    expect(d.text).toBe('Needs review for now: the last check was more than 26 hours ago.');
  });

  it('a refusal is logged for the panel; a pass by a person is not', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    await runValidator(env.deps, payload('HELP-42', KESTREL));
    expect(await env.store.getDecision('HELP-42')).toMatchObject({ pass: false, code: 'NEEDS_REVIEW' });
    await runValidator(env.deps, payload('HELP-41', MAYA));
    expect(await env.store.getDecision('HELP-41')).toBeNull();
  });

  it('the validator reads storage once (one batched request) on the happy path', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    let batches = 0;
    let gets = 0;
    const kv = env.kv;
    const ob = kv.batchGet.bind(kv);
    const og = kv.get.bind(kv);
    kv.batchGet = async (k) => { batches += 1; return ob(k); };
    kv.get = (async (k: string) => { gets += 1; return og(k); }) as typeof kv.get;
    await runValidator(env.deps, payload('HELP-41', KESTREL));
    expect(batches).toBe(1);
    expect(gets).toBe(0);
  });
});
