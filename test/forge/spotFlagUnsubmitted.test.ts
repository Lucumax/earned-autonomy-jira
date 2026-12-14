import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE } from '../../src/engine';
import { getPanel, getRoster } from '../../src/forge/resolvers';
import { KESTREL, MAYA, T0, earnedEvents, loadEvents, makeEnv } from './helpers';

// SPEC 5.7: "The label shows only once the agent submits." The spot-check flag must not reach the browser before that,
// for any viewer: not the agent, the requester, a listed reviewer, nor anyone else.
const VIEWERS = [KESTREL, MAYA, PEOPLE.lin, PEOPLE.leo, 'stranger'];
const ctx = (accountId: string) => ({ accountId, accountType: 'licensed' });
// cellLine and timeline carry the general rule ("Spot check: 6 fixed, labelled DEMO FIXTURE"), the same on every ticket, so they are left out.
const spotWords = (v: unknown) =>
  /spot check|spot_check|fixture/i.test(JSON.stringify(v, (k, x) => (k === 'cellLine' || k === 'timeline' || k === 'spotCheck' ? undefined : x)));

/** HELP-35 is a Demo fixed spot check. Here Kestrel (Trusted for VPN) is bound to it and has NOT submitted. */
async function unsubmitted() {
  const env = await makeEnv();
  const b = new EventBuilder(T0 + 1_000, 'DEMO', 'sf');
  const base = earnedEvents().filter((e) => !('issue' in e && e.issue === 'HELP-35'));
  b.bind('HELP-35', KESTREL, 'vpn', PEOPLE.lin);
  await loadEvents(env, [...base, ...b.events]);
  return { env, b };
}

describe('spot-check flag before the agent submits', () => {
  it('the panel payload carries no spot-check flag, label or text for any viewer while the ticket is unsubmitted', async () => {
    const { env } = await unsubmitted();
    for (const who of VIEWERS) {
      const p = await getPanel(env.deps, ctx(who), { issueKey: 'HELP-35' });
      expect(p.stage, who).toBe('IN_PROGRESS');
      expect(p.label, who).toBeNull();
      expect(p.binding?.spotCheck, who).toBe(false);
      expect(p.binding?.spotCheckLabel, who).toBeNull();
      expect(spotWords(p), who).toBe(false);
    }
  });

  it('the roster does not name the ticket as a spot check before it is submitted', async () => {
    const { env } = await unsubmitted();
    for (const who of VIEWERS) {
      const r = await getRoster(env.deps, ctx(who), {});
      expect(r.queue.find((q) => q.issue === 'HELP-35'), who).toBeUndefined();
    }
  });

  it('once the agent submits, the flag appears (the fix must not hide it for good)', async () => {
    const { env, b } = await unsubmitted();
    const b2 = new EventBuilder(T0 + 5_000, 'DEMO', 'sf2');
    b2.ready('HELP-35', KESTREL);
    await loadEvents(env, b2.events);
    void b;
    const p = await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-35' });
    expect(p.stage).toBe('READY_FOR_REVIEW');
    expect(p.label).toBe('Spot check');
    expect(p.binding?.spotCheck).toBe(true);
    expect(p.binding?.spotCheckLabel).toBe('DEMO FIXTURE');
  });

  it('a ticket that is not a spot check is unaffected', async () => {
    const { env } = await unsubmitted();
    const p = await getPanel(env.deps, ctx(MAYA), { issueKey: 'HELP-41' });
    expect(p.binding?.spotCheck).toBe(false);
  });
});
