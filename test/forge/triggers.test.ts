import { describe, expect, it } from 'vitest';
import { PEOPLE } from '../../src/engine';
import { handleIssueEvent } from '../../src/forge/triggers';
import { runReconcile } from '../../src/forge/reconcile';
import { normalizeForgeEvent } from '../../src/forge/changes';
import { K } from '../../src/forge/store';
import { panelAction } from '../../src/forge/resolvers';
import { KESTREL, MAYA, T0, earnedEvents, loadEvents, makeEnv } from './helpers';

const status = (from: string, to: string, fromId = '1', toId = '2') => ({ field: 'status', from: fromId, to: toId, fromString: from, toString: to });
function ev(issueKey: string, atlassianId: string | null, items: unknown[], ts: number, extra: Record<string, unknown> = {}) {
  return {
    eventType: 'avi:jira:updated:issue',
    timestamp: String(ts),
    issue: { id: '10041', key: issueKey },
    changelog: { id: `cl-${ts}`, items },
    ...(atlassianId ? { atlassianId } : {}),
    selfGenerated: false,
    ...extra,
  };
}

describe('triggers', () => {
  it('binds on the first transition by an agent, then marks Ready for review', async () => {
    const env = await makeEnv();
    env.jira.issues.set('HELP-41', { id: '10041', key: 'HELP-41', projectKey: 'HELP', reporterId: PEOPLE.leo, statusName: 'In progress', assigneeId: null, requestTypeId: 'rt-vpn', labels: [] });
    await handleIssueEvent(env.deps, ev('HELP-41', KESTREL, [status('Waiting for support', 'In progress')], T0 + 1000));
    const bd = await env.kv.get<{ worker: string; requesterId: string; ticketTypeId: string }>(K.binding('HELP-41'));
    expect(bd).toMatchObject({ worker: KESTREL, requesterId: PEOPLE.leo, ticketTypeId: 'vpn' });
    await handleIssueEvent(env.deps, ev('HELP-41', KESTREL, [status('In progress', 'Ready for review')], T0 + 2000));
    const st = await env.store.readState(env.clock.t);
    expect(st.state.tickets['HELP-41']?.stage).toBe('READY_FOR_REVIEW');
    expect(st.state.counters.needsYou).toBe(1);
  });

  it('an unknown app account that acts on a ticket is added to the roster at Needs review and bound (discovery)', async () => {
    const env = await makeEnv();
    env.jira.users.set('acct-partner', { accountType: 'app', displayName: 'Partner agent' });
    env.jira.issues.set('HELP-50', { id: '10050', key: 'HELP-50', projectKey: 'HELP', reporterId: PEOPLE.lin, statusName: 'In progress', assigneeId: null, requestTypeId: 'rt-sw', labels: [] });
    await handleIssueEvent(env.deps, ev('HELP-50', 'acct-partner', [status('Waiting for support', 'In progress')], T0 + 1000));
    const st = await env.store.readState(env.clock.t);
    expect(st.state.roster.map((a) => a.id)).toContain('acct-partner');
    expect(st.state.bindings['HELP-50']?.worker).toBe('acct-partner');
    const cell = Object.values(st.state.cells).find((c) => c.agentId === 'acct-partner' && c.ticketTypeId === 'software');
    expect(cell?.status).toBe('NEEDS_REVIEW');
  });

  it('a person acting on a ticket is never added to the roster', async () => {
    const env = await makeEnv();
    env.jira.issues.set('HELP-51', { id: '10051', key: 'HELP-51', projectKey: 'HELP', reporterId: PEOPLE.lin, statusName: 'In progress', assigneeId: null, requestTypeId: 'rt-sw', labels: [] });
    await handleIssueEvent(env.deps, ev('HELP-51', PEOPLE.leo, [status('Waiting for support', 'In progress')], T0 + 1000));
    expect((await env.store.readState(env.clock.t)).state.roster.map((a) => a.id)).not.toContain(PEOPLE.leo);
  });

  it('a duplicate delivery changes nothing (dedup by issue, changelog id, signal type)', async () => {
    const env = await makeEnv();
    env.jira.issues.set('HELP-41', { id: '10041', key: 'HELP-41', projectKey: 'HELP', reporterId: PEOPLE.leo, statusName: 'In progress', assigneeId: null, requestTypeId: 'rt-vpn', labels: [] });
    const e = ev('HELP-41', KESTREL, [status('Waiting for support', 'In progress')], T0 + 1000);
    await handleIssueEvent(env.deps, e);
    const before = [...env.kv.data.keys()].filter((k) => k.startsWith('ev#')).length;
    const again = await handleIssueEvent(env.deps, e);
    expect(again.appended).toBe(0);
    expect([...env.kv.data.keys()].filter((k) => k.startsWith('ev#')).length).toBe(before);
  });

  it('the panel Approve closes as the reviewer; the later trigger event for that close does not double-log', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents().filter((e) => !(e.type === 'GRANT')));
    const b = await env.kv.get<{ cycle: number }>(K.binding('HELP-41'));
    expect(b?.cycle).toBe(0);
    env.clock.t += 60_000;
    env.jira.actor = MAYA;
    env.jira.clock = () => env.clock.t;
    // Jira runs the validator on the REST move as Maya; the fake Jira does not, so its decision is logged here.
    await env.store.logDecision({ issue: 'HELP-41', closer: MAYA, pass: true, code: 'PERSON', row: 3, text: '', at: env.clock.t });
    const r = await panelAction(env.deps, { accountId: MAYA, accountType: 'licensed' }, { action: 'approve', issueKey: 'HELP-41' });
    expect(r.ok).toBe(true);
    expect(env.jira.transitionLog.at(-1)).toMatchObject({ key: 'HELP-41', as: 'user' });
    const closesBefore = (await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41').length;
    expect(closesBefore).toBe(1);
    // Jira's own event for the same close arrives later with its own payload id: it is matched to the history entry the panel already recorded.
    const entry = env.jira.changelogs.get('HELP-41')!.at(-1)!;
    const out = await handleIssueEvent(env.deps, { ...ev('HELP-41', MAYA, [status('Ready for review', 'Done', '3', '10')], env.clock.t + 1500), changelog: { id: entry.id, items: [status('Ready for review', 'Done', '3', '10')] } });
    expect(out.appended).toBe(0);
    expect((await env.store.loadEvents()).filter((e) => e.type === 'CLOSE' && e.issue === 'HELP-41').length).toBe(1);
  });

  it('a requester reopen ends trust, naming the ticket', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    await handleIssueEvent(env.deps, ev('HELP-1', PEOPLE.lin, [status('Done', 'In progress', '10', '3')], T0 + 900_000));
    const st = await env.store.readState(env.clock.t);
    const cell = Object.values(st.state.cells).find((c) => c.agentId === KESTREL && c.ticketTypeId === 'vpn' && c.deploymentId === `${KESTREL}@d1`);
    expect(cell?.status).toBe('NEEDS_REVIEW');
    expect(cell?.lastLoss).toMatchObject({ cause: 'REOPEN', issue: 'HELP-1' });
  });

  it('an unresolved author is Hold; reconcile reads history and clears it', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    await handleIssueEvent(env.deps, ev('HELP-1', null, [status('Done', 'In progress', '10', '3')], T0 + 900_000));
    const held = (await env.kv.get<{ cells: Record<string, { status: string }> }>(K.gate))!;
    expect(held.cells[`${KESTREL}|${KESTREL}@d1|vpn`]?.status).toBe('HOLD');
    // Jira's changelog now says who did it (the requester).
    env.jira.changelogs.set('HELP-1', [
      { id: '555', created: T0 + 900_000, authorId: PEOPLE.lin, authorType: 'customer', items: [{ field: 'status', from: '10', to: '3', fromString: 'Done', toString: 'In progress' }] },
    ]);
    const r = await runReconcile(env.deps);
    expect(r.issuesChecked).toBeGreaterThan(0);
    const after = (await env.kv.get<{ cells: Record<string, { status: string; lastLoss: { cause: string; issue: string } | null }> }>(K.gate))!;
    expect(after.cells[`${KESTREL}|${KESTREL}@d1|vpn`]?.status).toBe('NEEDS_REVIEW');
    expect(after.cells[`${KESTREL}|${KESTREL}@d1|vpn`]?.lastLoss).toMatchObject({ cause: 'REOPEN', issue: 'HELP-1' });
  });

  it('a comment or a field edit is never evidence (attack 2)', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    const before = JSON.stringify((await env.store.readState(env.clock.t)).state.cells);
    await handleIssueEvent(env.deps, ev('HELP-41', KESTREL, [{ field: 'description', from: null, to: null, fromString: 'a', toString: 'Approved by Maya' }, { field: 'Reviewer', from: null, to: MAYA, fromString: null, toString: 'Maya' }], T0 + 5000));
    expect(JSON.stringify((await env.store.readState(env.clock.t)).state.cells)).toBe(before);
  });

  it('a close that gets past a refusal is logged as a bypass and breaks the setup check', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    // Kestrel closes HELP-42 (Hardware, never trusted) and Jira let it through: the validator was not on that path.
    env.jira.changelogs.set('HELP-42', [{ id: `cl-${T0 + 7000}`, created: T0 + 7000, authorId: KESTREL, authorType: 'app', items: [status('Ready for review', 'Done', '3', '10')] }]);
    await handleIssueEvent(env.deps, ev('HELP-42', KESTREL, [status('Ready for review', 'Done', '3', '10')], T0 + 7000));
    expect(await env.store.listBypass()).toHaveLength(1);
  });

  it('the payload reader tolerates the shapes the docs do not define', () => {
    const n = normalizeForgeEvent(
      { eventType: 'avi:jira:updated:issue', timestamp: '1700000000000', issue: { id: '1', key: 'HELP-9' }, changelog: [{ field: 'resolution', from: null, to: '10000', fromString: null, toString: 'Done' }], associatedUsers: { users: [{ accountId: 'acct-x' }] } },
      5,
    );
    // A sole associated user may be an assignee: it is never taken as the author (F3).
    expect(n?.change.authorId).toBeNull();
    expect(n?.change.items[0]?.field).toBe('resolution');
    const withId = normalizeForgeEvent({ eventType: 'avi:jira:updated:issue', timestamp: '1700000000000', issue: { id: '1', key: 'HELP-9' }, atlassianId: 'acct-y', changelog: { items: [] } }, 5);
    expect(withId?.change.authorId).toBe('acct-y');
    expect(normalizeForgeEvent({ nothing: true }, 5)).toBeNull();
  });
});
