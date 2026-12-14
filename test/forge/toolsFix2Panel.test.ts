// Fix round T1-FIX2, fix 1, panel half: the loss banner, the cell line and the timeline name no ticket and no spot check before a bound-agent decision.
import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE } from '../../src/engine';
import { getPanel } from '../../src/forge/resolvers';
import { KESTREL, MAYA, T0 } from './helpers';
import { standardTrusted } from './toolsFix2Setup';

const ctx = (accountId: string) => ({ accountId, accountType: 'licensed' });
const GENERIC = 'Needs review again: a reviewer sent work back.';
const scenario = (b: EventBuilder, drawn: string[], plain: string[]) => {
  for (const k of [drawn[0] as string, plain[0] as string]) {
    b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
    b.handoff(k, MAYA, PEOPLE.leo);
    b.sendBack(k, MAYA);
  }
};

describe('T1-FIX2 fix 1: panel', () => {
  it('panel: the loss banner for the same scenario carries no ticket key or spot wording until the bound agent has a saved decision', async () => {
    const { env, drawn } = await standardTrusted(scenario);
    const k = drawn[0] as string;
    const p = await getPanel(env.deps, ctx(MAYA), { issueKey: k });
    expect(p.loss, 'the cell lost trust').not.toBeNull();
    expect(JSON.stringify(p.loss)).not.toMatch(/HELP-\d|spot/i);
    expect(p.loss?.detail).toBe(GENERIC);
    await env.store.putDecision({ issue: k, closer: KESTREL, pass: false, code: 'SPOT_CHECK', text: 'Spot check: a person looks at this one.', decisionRow: 6, at: T0 + 90_000 });
    const after = await getPanel(env.deps, ctx(MAYA), { issueKey: k });
    expect(after.loss?.detail).toContain(`${k} failed a spot check`);
  });

  it('the cell line and the timeline for the drawn ticket carry no key or spot wording until a saved decision, and do after it', async () => {
    const { env, drawn } = await standardTrusted((b, d) => {
      b.bind(d[0] as string, KESTREL, 'vpn', PEOPLE.lin);
      b.handoff(d[0] as string, MAYA, PEOPLE.leo);
      b.sendBack(d[0] as string, MAYA);
    });
    const k = drawn[0] as string;
    const p = await getPanel(env.deps, ctx(MAYA), { issueKey: k });
    expect(p.cellLine).toBe(`Kestrel, VPN: ${GENERIC}`);
    const lossNodes = (p.timeline?.nodes ?? []).filter((n) => n.kind === 'loss');
    expect(lossNodes).toHaveLength(1);
    expect(JSON.stringify(lossNodes)).not.toMatch(/HELP-\d|spot/i);
    await env.store.putDecision({ issue: k, closer: KESTREL, pass: false, code: 'SPOT_CHECK', text: 'Spot check: a person looks at this one.', decisionRow: 6, at: T0 + 90_000 });
    const after = await getPanel(env.deps, ctx(MAYA), { issueKey: k });
    expect(after.cellLine).toContain(`${k} failed a spot check`);
    expect(JSON.stringify((after.timeline?.nodes ?? []).filter((n) => n.kind === 'loss'))).toContain(`${k} failed a spot check`);
  });
});
