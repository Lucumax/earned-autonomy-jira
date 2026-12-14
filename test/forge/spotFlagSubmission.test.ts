import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE, type EngineEvent } from '../../src/engine';
import { getPanel, getRoster } from '../../src/forge/resolvers';
import { KESTREL, MAYA, T0, earnedEvents, loadEvents, makeEnv, type Env } from './helpers';

// A13.2: the spot flag, its label, its styling inputs and spot-specific history reach the browser only after an actual submission by the bound agent.
// A person's close and reopen, a handoff, or a send-back without a new agent submission do not count.
const VIEWERS = [KESTREL, MAYA, PEOPLE.lin, 'stranger'];
const ctx = (accountId: string) => ({ accountId, accountType: 'licensed' });
const spotWords = (v: unknown) => /spot check|spot_check|fixture/i.test(JSON.stringify(v, (k, x) => (k === 'cellLine' || k === 'timeline' || k === 'spotCheck' ? undefined : x)));

/** HELP-35 is a Demo fixed spot check; Kestrel is Trusted for VPN. `more` is written on a ticket the agent has never submitted. */
async function withHelp35(more: (b: EventBuilder) => void, submit = false): Promise<Env> {
  const env = await makeEnv();
  const b = new EventBuilder(T0 + 1_000, 'DEMO', 'sf');
  const base: EngineEvent[] = earnedEvents().filter((e) => !('issue' in e && e.issue === 'HELP-35'));
  b.bind('HELP-35', KESTREL, 'vpn', PEOPLE.lin);
  if (submit) b.ready('HELP-35', KESTREL);
  more(b);
  await loadEvents(env, [...base, ...b.events]);
  return env;
}

async function expectHidden(env: Env, stage: string) {
  for (const who of VIEWERS) {
    const p = await getPanel(env.deps, ctx(who), { issueKey: 'HELP-35' });
    expect(p.stage, who).toBe(stage);
    expect(p.binding?.spotCheck, who).toBe(false);
    expect(p.binding?.spotCheckLabel, who).toBeNull();
    expect(p.label === 'Spot check', who).toBe(false);
    expect(spotWords(p), who).toBe(false);
    const r = await getRoster(env.deps, ctx(who), {});
    const q = r.queue.find((x) => x.issue === 'HELP-35');
    if (q) {
      expect(q.spotCheck, who).toBe(false);
      expect(q.spotCheckLabel, who).toBeNull();
      expect(q.label, who).toBe('Needs review');
      expect(spotWords(q), who).toBe(false);
    }
  }
}

describe('A13.2: spot flag only after the bound agent submitted', () => {
  it('a person closes and reopens a ticket the agent never submitted: panel and roster queue carry no flag', async () => {
    const closed = await withHelp35((b) => b.close('HELP-35', MAYA, 3));
    await expectHidden(closed, 'CLOSED');
    const reopened = await withHelp35((b) => {
      b.close('HELP-35', MAYA, 3);
      b.reopen('HELP-35', PEOPLE.lin);
    });
    await expectHidden(reopened, 'REOPENED');
    const r = await getRoster(reopened.deps, ctx(MAYA), {});
    expect(r.queue.find((x) => x.issue === 'HELP-35'), 'the reopened ticket is in the queue, without the flag').toBeDefined();
  });

  it('a handoff sets submitted without an agent submission: no flag', async () => {
    const env = await withHelp35((b) => b.handoff('HELP-35', MAYA, PEOPLE.leo));
    await expectHidden(env, 'READY_FOR_REVIEW');
    const r = await getRoster(env.deps, ctx(MAYA), {});
    expect(r.queue.find((x) => x.issue === 'HELP-35')).toBeDefined();
  });

  it('a send-back without a new submission: no flag, and it returns only when the agent submits again', async () => {
    const sent = await withHelp35((b) => b.sendBack('HELP-35', MAYA), true);
    await expectHidden(sent, 'IN_PROGRESS');
    const again = await withHelp35((b) => {
      b.sendBack('HELP-35', MAYA);
      b.ready('HELP-35', KESTREL);
    }, true);
    const p = await getPanel(again.deps, ctx(MAYA), { issueKey: 'HELP-35' });
    // (A reviewer's send-back also costs the agent its trust, so the label word is "Needs review"; the flag itself is what returns.)
    expect(p.binding?.spotCheck).toBe(true);
    expect(p.binding?.spotCheckLabel).toBe('DEMO FIXTURE');
    const q = (await getRoster(again.deps, ctx(MAYA), {})).queue.find((x) => x.issue === 'HELP-35');
    expect(q?.spotCheck).toBe(true);
    expect(q?.spotCheckLabel).toBe('DEMO FIXTURE');
  });

  it('a close and reopen after a real agent submission: hidden again until the agent submits anew', async () => {
    const env = await withHelp35((b) => {
      b.close('HELP-35', MAYA, 3);
      b.reopen('HELP-35', PEOPLE.lin);
    }, true);
    await expectHidden(env, 'REOPENED');
  });

  it('spot-specific history for the ticket is withheld before an agent submission and shown after', async () => {
    const row = { issue: 'HELP-35', closer: KESTREL, pass: false, code: 'SPOT_CHECK', text: 'Spot check: a person looks at this one.', decisionRow: 6, at: T0 + 2_000 };
    const unsub = await withHelp35(() => undefined);
    await unsub.store.putDecision(row);
    const hidden = await getPanel(unsub.deps, ctx(MAYA), { issueKey: 'HELP-35' });
    expect(hidden.lastDecision).toBeNull();
    expect(hidden.decisionHistory).toEqual([]);
    const sub = await withHelp35(() => undefined, true);
    await sub.store.putDecision(row);
    const shown = await getPanel(sub.deps, ctx(MAYA), { issueKey: 'HELP-35' });
    expect(shown.lastDecision?.code).toBe('SPOT_CHECK');
    expect(shown.decisionHistory).toHaveLength(1);
  });
});
