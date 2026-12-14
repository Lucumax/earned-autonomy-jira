// Fix round T1-FIX4 (spec 5.7, amendment A13.2): the Agents page CHART must not read a loss on a ticket the bound agent never submitted.
// Standard preset, real HMAC draws, a saved Trusted point, and events stored as 'event' (the chart skips 'load' points).
import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE, issueIdOf, spotCheckFor } from '../../src/engine';
import { presetFor } from '../../src/forge/config';
import { getRoster } from '../../src/forge/resolvers';
import { KESTREL, MAYA, T0, demoStoredConfig, makeEnv } from './helpers';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const ctx = { accountId: MAYA, accountType: 'licensed' };

/** Kestrel Trusted for VPN (a Trusted point is saved), then each batch from `later` is stored on its own, one point per batch. */
async function chartAfter(later: (d: string, at: number) => EventBuilder[]) {
  const cfg = demoStoredConfig({ presetName: 'Standard' });
  const env = await makeEnv(cfg);
  const key = (await env.store.installKey()) as string;
  const preset = presetFor(cfg);
  const drawn: string[] = [];
  const plain: string[] = [];
  for (let n = 200; drawn.length < 1 || plain.length < 10; n++) {
    const k = `HELP-${n}`;
    (spotCheckFor(preset, key, k, issueIdOf(k)).spotCheck ? drawn : plain).push(k);
  }
  const store = async (b: EventBuilder, at: number) => {
    env.clock.t = at;
    await env.store.appendEvents(b.events, at, b.events.some((e) => e.type === 'REOPEN') ? 'reopen' : 'event'); // as live: Jira's reopen event is stored as 'reopen'
  };
  const b = new EventBuilder(T0, 'LIVE', 'f4');
  for (const k of plain.slice(0, 10)) {
    b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
    b.ready(k, KESTREL);
    b.approveAndClose(k, MAYA);
  }
  await store(b, T0 + HOUR);
  const g = new EventBuilder(T0 + 15 * DAY, 'LIVE', 'g4');
  g.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
  g.reconcile();
  await store(g, T0 + 15 * DAY + 60_000);
  const k = drawn[0] as string;
  let at = T0 + 15 * DAY + HOUR;
  for (const x of later(k, at)) {
    await store(x, at);
    at += HOUR;
  }
  env.clock.t = at;
  const roster = await getRoster(env.deps, ctx, {});
  return { k, series: roster.series, payload: JSON.stringify(roster.series) };
}

const personClose = (k: string, at: number) => {
  const x = new EventBuilder(at, 'LIVE', 'x4');
  x.bind(k, KESTREL, 'vpn', PEOPLE.lin);
  x.sendBack(k, MAYA);
  x.approveAndClose(k, MAYA);
  return x;
};
const reopen = (k: string, at: number) => {
  const r = new EventBuilder(at - 60_000, 'LIVE', 'r4');
  r.reopen(k, PEOPLE.lin);
  return r;
};
const SPOT = /spot check/i;

describe('T1-FIX4: the chart names no ticket and no spot check for a loss on a ticket the agent never submitted', () => {
  it('(a) a person closes the drawn ticket the agent never submitted', async () => {
    const s = await chartAfter((k, at) => [personClose(k, at)]);
    const lossMarks = s.series.filter((p) => p.tone === 'loss');
    expect(lossMarks.length, 'the chart marks the loss').toBeGreaterThan(0);
    expect(s.payload).not.toContain(s.k);
    expect(s.payload).not.toMatch(SPOT);
    expect(lossMarks.map((p) => p.caption)).toContain('Trust ended');
  });

  it('(b) the same, then the requester reopens', async () => {
    const s = await chartAfter((k, at) => [personClose(k, at), reopen(k, at + HOUR)]);
    expect(s.series.filter((p) => p.tone === 'loss').length, 'the chart marks the loss').toBeGreaterThan(0);
    expect(s.payload).not.toContain(s.k);
    expect(s.payload).not.toMatch(SPOT);
  });

  it('positive: a ticket the agent closed itself still shows its real cause and key after a requester reopen', async () => {
    const s = await chartAfter((k, at) => {
      const x = new EventBuilder(at, 'LIVE', 'x4');
      x.bind(k, KESTREL, 'vpn', PEOPLE.lin);
      x.ready(k, KESTREL);
      x.trustedClose(k, KESTREL);
      return [x, reopen(k, at + HOUR)];
    });
    const captions = s.series.map((p) => p.caption);
    expect(captions.some((c) => c.includes(s.k) && /reopen/i.test(c)), `captions: ${captions.join(' | ')}`).toBe(true);
  });
});
