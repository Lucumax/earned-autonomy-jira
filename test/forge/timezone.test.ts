import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE } from '../../src/engine';
import { decideTransition, runValidator } from '../../src/forge/validator';
import { buildGate } from '../../src/forge/gate';
import { adminView } from '../../src/forge/admin';
import { getPanel, getRoster, pageTimeZone } from '../../src/forge/resolvers';
import { defaultConfig } from '../../src/forge/config';
import { K } from '../../src/forge/store';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv, payload } from './helpers';

// Reopen at T0 + 10 min = 2026-12-07 09:00 UTC = 4:00 AM EST (the golden-path clock is 08:50 UTC).
async function reopened(zone: string | null | undefined) {
  const env = await makeEnv(demoStoredConfig(zone === undefined ? {} : { timeZone: zone }));
  await loadEvents(env, earnedEvents());
  const b = new EventBuilder(T0 + 600_000, 'DEMO', 'u');
  b.reopen('HELP-1', PEOPLE.lin);
  await loadEvents(env, b.events);
  return env;
}

describe('the workflow validator prints times in the site zone', () => {
  it('uses the zone saved in the config, from the gate record it already reads', async () => {
    const env = await reopened('America/New_York');
    const r = await runValidator(env.deps, payload('HELP-41', KESTREL));
    expect(r.result).toBe(false);
    expect(r.errorMessage).toBe('Needs review again: HELP-1 was reopened by its requester at 4:00 AM EST.');
  });

  it('prints UTC, labelled, when no zone is known', async () => {
    for (const z of [undefined, null]) {
      const env = await reopened(z);
      const r = await runValidator(env.deps, payload('HELP-41', KESTREL));
      expect(r.errorMessage).toBe('Needs review again: HELP-1 was reopened by its requester at 9:00 AM UTC.');
    }
  });

  it('a bad zone in storage never throws; it prints UTC', async () => {
    const env = await reopened('Mars/Olympus');
    const r = await runValidator(env.deps, payload('HELP-41', KESTREL));
    expect(r.errorMessage).toBe('Needs review again: HELP-1 was reopened by its requester at 9:00 AM UTC.');
  });

  it('adds no storage or Jira call: the zone rides in the gate record', async () => {
    const calls = async (zone: string | null) => {
      const env = await reopened(zone);
      let reads = 0;
      const get = env.kv.get.bind(env.kv);
      (env.kv as unknown as { get: unknown }).get = (...a: unknown[]) => { reads++; return (get as (...x: unknown[]) => unknown)(...a); };
      const getMany = (env.kv as unknown as { getMany?: (...x: unknown[]) => unknown }).getMany;
      if (getMany) (env.kv as unknown as { getMany: unknown }).getMany = (...a: unknown[]) => { reads++; return getMany.apply(env.kv, a); };
      await runValidator(env.deps, payload('HELP-41', KESTREL));
      return reads;
    };
    expect(await calls('America/New_York')).toBe(await calls(null));
  });

  it('the decision is identical with and without a zone (pass, code, row, evidence); only the words differ', async () => {
    const withZone = await decideTransition((await reopened('America/New_York')).deps, payload('HELP-41', KESTREL));
    const without = await decideTransition((await reopened(null)).deps, payload('HELP-41', KESTREL));
    const { text: a, ...x } = withZone;
    const { text: b, ...y } = without;
    expect(x).toEqual(y);
    expect(a).not.toBe(b);
    // a pass says no time at all
    const env = await reopened('America/New_York');
    expect((await decideTransition(env.deps, payload('HELP-1', MAYA, '10', '11'))).pass).toBe(true);
  });

  it('the gate record carries the zone (null by default) and a rebuild keeps it', async () => {
    const env = await reopened('Asia/Kolkata');
    const gate = (await env.kv.get(K.gate)) as { timeZone?: string | null };
    expect(gate.timeZone).toBe('Asia/Kolkata');
    const built = buildGate((await env.store.readState(env.clock.t)).state, defaultConfig(), 1, 1);
    expect(built.timeZone).toBeNull();
  });
});

describe('the admin page saves the site zone from the admin profile', () => {
  it('saves it, rebuilds the gate, and the next refusal uses it; unknown zones are ignored', async () => {
    const env = await reopened(undefined);
    env.jira.users.set(PEOPLE.nora, { accountType: 'atlassian', displayName: 'Nora', timeZone: 'America/Chicago' });
    const v = await adminView(env.deps, { accountId: PEOPLE.nora });
    expect(v.isAdmin).toBe(true);
    expect(v.timeZone).toBe('America/Chicago');
    expect(v.timeZoneKnown).toBe(true);
    expect((await env.store.getConfig()).timeZone).toBe('America/Chicago');
    expect(((await env.kv.get(K.gate)) as { timeZone?: string | null }).timeZone).toBe('America/Chicago');
    const r = await runValidator(env.deps, payload('HELP-41', KESTREL));
    expect(r.errorMessage).toBe('Needs review again: HELP-1 was reopened by its requester at 3:00 AM CST.');

    env.jira.users.set(PEOPLE.nora, { accountType: 'atlassian', displayName: 'Nora', timeZone: 'Not/AZone' });
    expect((await adminView(env.deps, { accountId: PEOPLE.nora })).timeZone).toBe('America/Chicago');
  });

  it('a person who is not an admin never sets the site zone; UTC is the fallback and is labelled as unknown', async () => {
    const env = await makeEnv();
    env.jira.users.set(MAYA, { accountType: 'atlassian', displayName: 'Maya', timeZone: 'Asia/Tokyo' });
    const v = await adminView(env.deps, { accountId: MAYA });
    expect(v.isAdmin).toBe(false);
    expect(v.timeZone).toBe('UTC');
    expect(v.timeZoneKnown).toBe(false);
    expect((await env.store.getConfig()).timeZone ?? null).toBeNull();
  });
});

describe('the Agents page and the panel use the viewer zone, then the site zone, then UTC', () => {
  it('pageTimeZone order', () => {
    const cfg = { ...defaultConfig(), timeZone: 'America/Chicago' };
    expect(pageTimeZone(cfg, 'Asia/Tokyo')).toBe('Asia/Tokyo');
    expect(pageTimeZone(cfg, 'UTC')).toBe('UTC');
    expect(pageTimeZone(cfg, 'Bad/Zone')).toBe('America/Chicago');
    expect(pageTimeZone(cfg, undefined)).toBe('America/Chicago');
    expect(pageTimeZone(cfg, 42)).toBe('America/Chicago');
    expect(pageTimeZone({ ...cfg, timeZone: 'nope' }, undefined)).toBe('UTC');
    expect(pageTimeZone(defaultConfig(), undefined)).toBe('UTC');
  });

  it('the roster and panel payloads say which zone their text uses, and the loss text follows it', async () => {
    const env = await reopened('America/Chicago');
    const ctx = { accountId: MAYA, accountType: 'licensed' };
    const tokyo = await getRoster(env.deps, ctx, { timeZone: 'Asia/Tokyo' });
    expect(tokyo.timeZone).toBe('Asia/Tokyo');
    expect(JSON.stringify(tokyo)).toContain('reopened by its requester at 6:00 PM GMT+9');
    const site = await getRoster(env.deps, ctx);
    expect(site.timeZone).toBe('America/Chicago');
    expect(JSON.stringify(site)).toContain('3:00 AM CST');
    const panel = await getPanel(env.deps, ctx, { issueKey: 'HELP-41', timeZone: 'America/New_York' });
    expect(panel.timeZone).toBe('America/New_York');
    expect(JSON.stringify(panel)).toContain('4:00 AM EST');
  });

  it('nothing the engine counts depends on the zone: the same counters and chart for any zone', async () => {
    const env = await reopened(null);
    const ctx = { accountId: MAYA, accountType: 'licensed' };
    const a = await getRoster(env.deps, ctx, { timeZone: 'Asia/Tokyo' });
    const b = await getRoster(env.deps, ctx, { timeZone: 'America/New_York' });
    expect(a.counters).toEqual(b.counters);
    expect(a.series).toEqual(b.series);
    // the queue is the same rows in the same order; only the words of the reason carry a time
    const bare = (q: typeof a.queue) => q.map(({ reason: _r, ...rest }) => rest);
    expect(bare(a.queue)).toEqual(bare(b.queue));
    expect(a.queue.map((q) => q.reason)).not.toEqual(b.queue.map((q) => q.reason));
    expect(a.cells.map((c) => [c.agentId, c.ticketTypeId, c.status, c.streak])).toEqual(b.cells.map((c) => [c.agentId, c.ticketTypeId, c.status, c.streak]));
  });
});

describe('the Agents page decision log', () => {
  it('formatWhen prints weekday, clock and label in the payload zone, and UTC when unknown', async () => {
    const { formatWhen } = await import('../../static/agents-ui/src/format');
    const at = Date.UTC(2026, 11, 10, 4, 14);
    expect(formatWhen(at, null)).toBe('Thu 4:14 AM UTC');
    expect(formatWhen(at, '3', 'America/New_York')).toBe('Wed 11:14 PM EST · step 3');
    expect(formatWhen(at, 'payoff', 'Bad/Zone')).toBe('Thu 4:14 AM UTC · payoff step');
    expect(formatWhen(null, null, 'America/New_York')).toBe('');
  });
});
