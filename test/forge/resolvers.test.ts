import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE } from '../../src/engine';
import { getPanel, getRoster, panelAction, scrub } from '../../src/forge/resolvers';
import { adminAction, adminView, COVERAGE_OK, VERSION_LINE } from '../../src/forge/admin';
import { K } from '../../src/forge/store';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv } from './helpers';

const ctx = (accountId?: string) => ({ accountId, accountType: 'licensed' });

/** Three Approves on HELP-1..3, no grant yet: a proposal exists. */
function proposalEvents() {
  return earnedEvents().filter((e) => e.type !== 'GRANT');
}

describe('resolver identity comes from the Forge context', () => {
  it('a payload that names a reviewer is ignored; the event carries the context account', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41', reviewer: 'acct-somebody-else', accountId: 'acct-somebody-else' });
    expect(r.ok).toBe(true);
    const approves = (await env.store.loadEvents()).filter((e) => e.type === 'APPROVE' && e.issue === 'HELP-41');
    expect(approves).toHaveLength(1);
    expect(approves[0]).toMatchObject({ reviewer: MAYA });
  });

  it('a person who is not a listed reviewer cannot approve, whatever the payload says', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const r = await panelAction(env.deps, ctx('acct-outsider'), { action: 'approve', issueKey: 'HELP-41', reviewer: MAYA });
    expect(r.ok).toBe(false);
    expect((await env.store.loadEvents()).some((e) => e.type === 'APPROVE' && e.issue === 'HELP-41')).toBe(false);
  });

  it('no account in the context means nothing is recorded', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const r = await panelAction(env.deps, ctx(undefined), { action: 'approve', issueKey: 'HELP-41', reviewer: MAYA });
    expect(r.ok).toBe(false);
    expect((await env.store.loadEvents()).some((e) => e.type === 'APPROVE' && e.issue === 'HELP-41')).toBe(false);
  });

  it('the requester cannot approve their own ticket', async () => {
    const env = await makeEnv(demoStoredConfig({ reviewers: { vpn: [MAYA, PEOPLE.leo], hardware: [MAYA], software: [MAYA] } }));
    await loadEvents(env, proposalEvents());
    const r = await panelAction(env.deps, ctx(PEOPLE.leo), { action: 'approve', issueKey: 'HELP-41' }); // Leo filed HELP-41
    expect(r.ok).toBe(false);
  });

  it('an agent account cannot approve or grant even if listed (the engine rejects it)', async () => {
    const env = await makeEnv(demoStoredConfig({ reviewers: { vpn: [KESTREL], hardware: [], software: [] }, granters: [KESTREL] }));
    await loadEvents(env, proposalEvents());
    const a = await panelAction(env.deps, ctx(KESTREL), { action: 'approve', issueKey: 'HELP-41' });
    // The approval is dropped by the engine (AGENT_WRITTEN), so no credit can follow from it.
    const st = await env.store.readState(env.clock.t);
    expect(st.state.rejected.some((x) => x.type === 'APPROVE' && x.reason === 'AGENT_WRITTEN') || !a.ok).toBe(true);
  });
});

describe('grant (5.5): atomic, version checked', () => {
  it('Maya grants with the version shown; the proposal turns Trusted', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const roster = await getRoster(env.deps, ctx(MAYA));
    const p = roster.proposals.find((x) => x.agentId === KESTREL && x.ticketTypeId === 'vpn');
    expect(p).toBeTruthy();
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'grant', agentId: KESTREL, ticketTypeId: 'vpn', ledgerVersion: p!.ledgerVersion });
    expect(r.ok).toBe(true);
    const after = await getRoster(env.deps, ctx(MAYA));
    expect(after.cells.find((c) => c.agentId === KESTREL && c.ticketTypeId === 'vpn')?.status).toBe('TRUSTED');
  });

  it('a reopen processed between the proposal and the grant fails it: "The record changed. Review again."', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const p = (await getRoster(env.deps, ctx(MAYA))).proposals.find((x) => x.ticketTypeId === 'vpn' && x.agentId === KESTREL)!;
    const b = new EventBuilder(T0 + 900_000, 'DEMO', 'r');
    b.reopen('HELP-41', PEOPLE.leo); // any trust-affecting event bumps the ledger version
    await loadEvents(env, b.events);
    const r = await panelAction(env.deps, ctx(MAYA), { action: 'grant', agentId: KESTREL, ticketTypeId: 'vpn', ledgerVersion: p.ledgerVersion });
    expect(r).toEqual({ ok: false, message: 'The record changed. Review again.' });
  });

  it('two grants racing on the same version: exactly one wins the claim', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const p = (await getRoster(env.deps, ctx(MAYA))).proposals.find((x) => x.ticketTypeId === 'vpn' && x.agentId === KESTREL)!;
    const body = { action: 'grant', agentId: KESTREL, ticketTypeId: 'vpn', ledgerVersion: p.ledgerVersion } as const;
    const [a, b] = await Promise.all([panelAction(env.deps, ctx(MAYA), body), panelAction(env.deps, ctx(MAYA), body)]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect((await env.store.loadEvents()).filter((e) => e.type === 'GRANT')).toHaveLength(1);
  });

  it('someone not on the may-grant list cannot grant', async () => {
    const env = await makeEnv();
    await loadEvents(env, proposalEvents());
    const p = (await getRoster(env.deps, ctx(MAYA))).proposals[0]!;
    const r = await panelAction(env.deps, ctx(PEOPLE.leo), { action: 'grant', agentId: p.agentId, ticketTypeId: p.ticketTypeId, ledgerVersion: p.ledgerVersion });
    expect(r.ok).toBe(false);
  });
});

describe('the install key', () => {
  it('is generated once, kept in the secret store, and never appears in any resolver output or stored value', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const key = await env.store.installKey();
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(await env.store.installKey()).toBe(key); // stable
    const outputs = [
      await getRoster(env.deps, ctx(MAYA)),
      await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-41' }),
      await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-35' }),
      await adminView(env.deps, ctx(PEOPLE.nora)),
      await panelAction(env.deps, ctx(MAYA), { action: 'approve', issueKey: 'HELP-41' }),
    ];
    for (const o of outputs) expect(JSON.stringify(o)).not.toContain(key);
    // And nothing the app wrote to ordinary storage holds it (Kestrel could not read it anyway).
    expect(env.kv.dump()).not.toContain(key);
  });

  it('scrub removes the key from any output even if some bug put it there', async () => {
    const env = await makeEnv();
    const key = await env.store.installKey();
    const out = await scrub(env.deps, { a: `x${key}y`, b: [key] });
    expect(JSON.stringify(out)).not.toContain(key);
  });
});

describe('admin page backend', () => {
  it('only an app admin can change settings; identity from context', async () => {
    const env = await makeEnv();
    const no = await adminAction(env.deps, { accountId: 'acct-outsider' }, { op: 'addGranter', accountId: 'acct-x1' });
    expect(no.ok).toBe(false);
    const yes = await adminAction(env.deps, { accountId: PEOPLE.nora }, { op: 'addGranter', accountId: 'acct-x1' });
    expect(yes.ok).toBe(true);
  });

  it('refuses a roster ID on the automation allowlist (A12b), and adding an agent removes it from the list', async () => {
    const env = await makeEnv(demoStoredConfig({ allowlist: ['acct-bot'] }));
    const nora = { accountId: PEOPLE.nora };
    const refused = await adminAction(env.deps, nora, { op: 'addAllowlist', accountId: KESTREL });
    expect(refused.ok).toBe(false);
    expect(refused.message).toContain('Agents are never exempt');
    await adminAction(env.deps, nora, { op: 'addAgent', accountId: 'acct-bot', displayName: 'Bot agent', version: 'v1' });
    expect((await env.store.getConfig()).allowlist).not.toContain('acct-bot');
  });

  it('the setup check names what is missing and shows the green line only when verified', async () => {
    const env = await makeEnv();
    const nora = { accountId: PEOPLE.nora };
    let v = await adminView(env.deps, nora);
    expect(v.setup.coverageVerified).toBe(false);
    expect(v.setup.headline).not.toContain(COVERAGE_OK);
    expect(v.setup.items.some((i) => !i.ok && /not started/.test(i.text))).toBe(true);
    expect(v.versionLine).toBe(VERSION_LINE);

    await loadEvents(env, earnedEvents());
    // Green needs recorded per-path probe results and a passed self-test, not a typed attestation (F11).
    expect((await adminAction(env.deps, nora, { op: 'storageSelfTest' })).ok).toBe(true);
    const paths = ['Native Jira transition', 'REST transition as the actor', 'Bulk transition'];
    for (const [i, p] of paths.entries()) {
      expect((await adminAction(env.deps, nora, { op: 'armPathProbe', path: p, issue: `HELP-9${i}` })).ok).toBe(true);
      env.clock.t += 1000;
      // The decision the probe expects: its own closer, outcome and table row, on its own ticket.
      const want = (await env.store.getConfig()).pathProbes[p]!.expect;
      await env.store.logDecision({ issue: `HELP-9${i}`, closer: want.closer, pass: want.pass, code: want.pass ? 'PERSON' : 'NOT_WORKER', row: want.row, text: '', at: env.clock.t });
    }
    v = await adminView(env.deps, nora);
    // Rule actors must be listed and allowlisted before rules run (R2 #13).
    expect(v.setup.coverageVerified).toBe(false);
    expect((await adminAction(env.deps, nora, { op: 'declareRuleActors', accountIds: [] })).ok).toBe(true);
    v = await adminView(env.deps, nora);
    expect(v.setup.coverageVerified).toBe(true);
    expect(v.setup.headline).toBe(COVERAGE_OK);
    // A close that gets past a refusal turns it off again.
    await env.store.logBypass({ issue: 'HELP-42', closer: KESTREL, row: 7, at: 1, changelogId: 'x' });
    v = await adminView(env.deps, nora);
    expect(v.setup.coverageVerified).toBe(false);
  });

  it('declare a version: every old grant ends in one update (J4)', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const r = await adminAction(env.deps, { accountId: PEOPLE.nora }, { op: 'declareVersion', agentId: KESTREL, version: 'Model A v4' });
    expect(r.ok).toBe(true);
    expect(r.message).toContain('Admin declared a new version');
    const g = (await env.kv.get<{ cells: Record<string, { status: string }>; currentDeployments: Record<string, string> }>(K.gate))!;
    expect(g.currentDeployments[KESTREL]).toBe(`${KESTREL}@d2`);
    for (const c of Object.values(g.cells)) if (c.status === 'TRUSTED') throw new Error('a grant survived');
  });

  it('the first person to open the admin page becomes admin when none is set', async () => {
    const env = await makeEnv(demoStoredConfig({ admins: [] }));
    env.jira.actor = 'acct-first-admin';
    env.jira.admins.add('acct-first-admin'); // Jira says this account holds ADMINISTER (F10)
    const v = await adminView(env.deps, { accountId: 'acct-first-admin', extension: { type: 'jira:adminPage' } });
    expect(v.isAdmin).toBe(true);
  });
});
