// Fix round T1-FIX3 (spec 5.7, amendment A13.2): a close by a PERSON on a ticket the bound agent never submitted must not release the spot-check
// detail. Standard preset, real HMAC draws. Surfaces: panel payload, roster payload, who-can-close.
import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE } from '../../src/engine';
import { getPanel, getRoster } from '../../src/forge/resolvers';
import { runWhoCanClose, type ToolDeps } from '../../src/forge/tools';
import { KESTREL, MAYA } from './helpers';
import { standardTrusted } from './toolsFix2Setup';

const GENERIC = 'Needs review again: a reviewer sent work back.';
const ctx = { accountId: MAYA, accountType: 'licensed' };
type Scenario = (b: EventBuilder, k: string) => void;

// The agent is bound and never submits. A listed reviewer sends the drawn ticket back (the spot check fails), then a person closes it.
const personClose: Scenario = (b, k) => {
  b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
  b.sendBack(k, MAYA);
  b.approveAndClose(k, MAYA);
};
const thenReopen: Scenario = (b, k) => {
  personClose(b, k);
  b.reopen(k, PEOPLE.lin);
};
const afterHandoff: Scenario = (b, k) => {
  b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
  b.handoff(k, MAYA, PEOPLE.leo);
  b.sendBack(k, MAYA);
  b.approveAndClose(k, MAYA);
};
const SCENARIOS: Array<[string, Scenario]> = [
  ['(a) a person closes the drawn ticket the agent never submitted', personClose],
  ['(b) the same, then the requester reopens', thenReopen],
  ['(c) the same after a handoff', afterHandoff],
];

async function surfaces(scenario: Scenario, pick: 'drawn' | 'plain') {
  const { env, drawn, plain } = await standardTrusted((b, d, p) => scenario(b, (pick === 'drawn' ? d : p)[0] as string));
  const k = (pick === 'drawn' ? drawn : plain)[0] as string;
  const panel = await getPanel(env.deps, ctx, { issueKey: k });
  const roster = await getRoster(env.deps, ctx, {});
  const deps: ToolDeps = { kv: env.kv, browse: { myself: async () => MAYA, project: async () => true, issue: async (x) => x }, now: () => env.clock.t };
  const who = await runWhoCanClose(deps, { context: { accountId: MAYA }, requestType: 'VPN' }, { principal: { accountId: MAYA } });
  const kestrel = roster.cells.filter((c) => c.agentId === KESTREL && c.ticketTypeId === 'vpn');
  const panelDetail = {
    stageText: panel.stageText,
    label: panel.label,
    loss: panel.loss,
    cellLine: panel.cellLine,
    binding: panel.binding,
    lastDecision: panel.lastDecision,
    decisionHistory: panel.decisionHistory,
    timelineLoss: (panel.timeline?.nodes ?? []).filter((n) => n.kind === 'loss'),
  };
  return { k, panel, panelDetail, rosterDetail: { cells: kestrel, queue: roster.queue.filter((q) => q.issue === k).map(({ issue: _i, ...rest }) => rest), payload: JSON.stringify({ ...roster, queue: [] }) }, who };
}
// The general rule line ("Spot check about 1 in 5.") is the same on every ticket and is not what is withheld; a draw, a failure or a spot-check state is.
const SPOT = /failed a spot check|SPOT_CHECK|"spotCheck":true|"spotCheckLabel":"|spot check: a/i;
const noLeak = (v: unknown, k: string) => {
  const text = typeof v === 'string' ? v : JSON.stringify(v);
  expect(text).not.toContain(k);
  expect(text).not.toMatch(SPOT);
};

describe.each(SCENARIOS)('T1-FIX3 %s', (_name, scenario) => {
  it('panel: banner, cell line, timeline and binding fields name no ticket and no spot check', async () => {
    const s = await surfaces(scenario, 'drawn');
    expect(s.panel.loss, 'the cell lost trust').not.toBeNull();
    expect(s.panel.loss?.detail).toBe(GENERIC);
    expect(s.panel.cellLine).toBe(`Kestrel, VPN: ${GENERIC}`);
    expect(s.panel.binding?.spotCheck).toBe(false);
    expect(s.panel.binding?.spotCheckLabel).toBeNull();
    noLeak({ ...s.panelDetail, stageText: undefined }, s.k);
    expect(s.panelDetail.stageText).not.toMatch(SPOT);
    expect(s.panelDetail.timelineLoss.length).toBeGreaterThan(0);
    for (const n of s.panelDetail.timelineLoss) expect(n).toMatchObject({ issue: null, caption: 'Trust lost' });
  });

  it('roster: the cell loss, its line and the queue reason name no ticket and no spot check', async () => {
    const s = await surfaces(scenario, 'drawn');
    expect(s.rosterDetail.cells[0]?.status, 'the true status word stays').toBe('NEEDS_REVIEW');
    noLeak({ cells: s.rosterDetail.cells, queue: s.rosterDetail.queue }, s.k);
    // the rest of the roster payload (snapshot lines, series, explain lines) too
    expect(s.rosterDetail.payload).not.toContain(s.k);
    expect(s.rosterDetail.payload).not.toMatch(SPOT);
  });

  it('who-can-close: no ticket key and no spot wording', async () => {
    const s = await surfaces(scenario, 'drawn');
    expect(s.who).toContain(`Kestrel, VPN: ${GENERIC}`);
    noLeak(s.who, s.k);
  });

  it('a drawn and an undrawn ticket give no ticket key and no spot wording on any surface', async () => {
    const p = await surfaces(scenario, 'plain');
    noLeak(p.panelDetail, p.k);
    noLeak(p.rosterDetail, p.k);
    noLeak(p.who, p.k);
  });
});

describe('T1-FIX3: the detail still shows after an actual agent submission', () => {
  it("the agent closes the drawn ticket itself, then the requester reopens: the specific reason shows in the panel, the roster and who-can-close", async () => {
    const s = await surfaces((b, k) => {
      b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
      b.ready(k, KESTREL);
      b.trustedClose(k, KESTREL);
      b.reopen(k, PEOPLE.lin);
    }, 'drawn');
    expect(s.panel.loss?.detail).toContain(`${s.k} reopened by requester`);
    expect(s.panel.cellLine).toContain(`${s.k} was reopened by its requester`);
    expect(s.rosterDetail.cells[0]?.loss?.issue).toBe(s.k);
    expect(s.rosterDetail.cells[0]?.line).toContain(`${s.k} was reopened by its requester`);
    expect(s.who).toContain(`Kestrel, VPN: Needs review again: ${s.k} was reopened by its requester`);
  });

  it('the agent has submitted the drawn ticket and it still waits: the spot flag shows (unchanged)', async () => {
    const { env, drawn } = await standardTrusted((b, d) => {
      b.bind(d[0] as string, KESTREL, 'vpn', PEOPLE.lin);
      b.ready(d[0] as string, KESTREL);
    });
    const p = await getPanel(env.deps, ctx, { issueKey: drawn[0] as string });
    expect(p.binding?.spotCheck).toBe(true);
  });
});
