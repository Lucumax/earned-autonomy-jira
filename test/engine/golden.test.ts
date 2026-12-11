import { describe, expect, it } from 'vitest';
import {
  goldenPath, runGoldenPath, runGoldenPathWithLedger, seedLedger, resetDemo, append, deriveState, demoConfig, seedHistoryEvents,
  SEED_TICKETS, DEMO_COUNT_LABEL, type Snapshot,
} from '../../src/engine';

// A7 offline: every number of the section 7 table, from engine state only.

const run = runGoldenPath();
const by = (step: string): Snapshot => run.steps.find((s) => s.step === step)!;

describe('section 7 seed table', () => {
  const count = (g: string) => SEED_TICKETS.filter((t) => t.group === g).length;
  it('groups A to G have the counts in the table; Kestrel works 45; 60 are seeded', () => {
    expect([count('A'), count('B'), count('C'), count('D'), count('E'), count('F'), count('G')]).toEqual([3, 1, 31, 6, 1, 3, 15]);
    expect(SEED_TICKETS.filter((t) => t.kestrelWorks)).toHaveLength(45);
    expect(SEED_TICKETS).toHaveLength(60);
  });
  it('keys, types and requesters match the table', () => {
    const keys = (g: string) => SEED_TICKETS.filter((t) => t.group === g).map((t) => t.key);
    expect(keys('A')).toEqual(['HELP-1', 'HELP-2', 'HELP-3']);
    expect(keys('B')).toEqual(['HELP-41']);
    expect(keys('C')[0]).toBe('HELP-4');
    expect(keys('C').at(-1)).toBe('HELP-34');
    expect(keys('D')).toEqual(['HELP-35', 'HELP-36', 'HELP-37', 'HELP-38', 'HELP-39', 'HELP-40']);
    expect(keys('E')).toEqual(['HELP-43']);
    expect(keys('F')).toEqual(['HELP-42', 'HELP-44', 'HELP-45']);
    expect(keys('G')[0]).toBe('HELP-46');
    expect(keys('G').at(-1)).toBe('HELP-60');
    expect(SEED_TICKETS.filter((t) => t.group === 'F').every((t) => t.ticketTypeId === 'hardware')).toBe(true);
    expect(SEED_TICKETS.find((t) => t.key === 'HELP-41')!.requesterId).toBe('acct-leo');
  });
});

describe('golden path, step by step (engine state only)', () => {
  it('Needs you: 44, 41, 41, 9, 10, 11, 10 after steps 1 to 6 and the payoff', () => {
    expect(['1', '2', '3', '4', '5', '6', 'payoff'].map((s) => by(s).counters.needsYou)).toEqual([44, 41, 41, 9, 10, 11, 10]);
  });
  it('Reviews you no longer do: 0, 0, 0, 32, 32, 32, 32', () => {
    expect(['1', '2', '3', '4', '5', '6', 'payoff'].map((s) => by(s).counters.reviewsNoLongerDone)).toEqual([0, 0, 0, 32, 32, 32, 32]);
  });
  it('before Kestrel starts nothing is waiting', () => {
    expect(by('load').counters).toEqual({ needsYou: 0, reviewsNoLongerDone: 0 });
  });
  it('Kestrel VPN status per step', () => {
    const v = (s: string) => by(s).kestrelVpn;
    expect(v('1')).toMatchObject({ status: 'NEEDS_REVIEW', streak: 0, n: 3, proposal: false });
    expect(v('2')).toMatchObject({ status: 'NEEDS_REVIEW', streak: 3, n: 3, proposal: true });
    expect(v('3').status).toBe('TRUSTED');
    expect(v('4').status).toBe('TRUSTED');
    expect(v('5').status).toBe('NEEDS_REVIEW');
    expect(v('6').status).toBe('NEEDS_REVIEW');
    expect(v('payoff').status).toBe('NEEDS_REVIEW');
  });
  it('step 1: HELP-41 is refused once with NEEDS_REVIEW and the spec text', () => {
    const s = by('1');
    const refused = s.decisions.filter((d) => d.issue === 'HELP-41');
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatchObject({
      pass: false,
      code: 'NEEDS_REVIEW',
      text: 'Needs review: Kestrel is not yet trusted for VPN.',
    });
    expect(s.focusDecision).toEqual(refused[0]);
  });
  it('step 2: the three Approves close as the judge, each passes as a person', () => {
    const s = by('2');
    expect(s.decisions.map((d) => [d.issue, d.pass, d.decisionRow])).toEqual([
      ['HELP-1', true, 3],
      ['HELP-2', true, 3],
      ['HELP-3', true, 3],
    ]);
    expect(s.kestrelVpn.line).toContain('3 of 3 held up');
  });
  it('step 4: HELP-41 passes as a Trusted close, 31 more pass, the 6 spot checks and 3 hardware are refused', () => {
    const s = by('4');
    const passes = s.decisions.filter((d) => d.pass);
    expect(passes).toHaveLength(32);
    expect(passes.every((d) => d.code === 'TRUSTED_CLOSE' && d.decisionRow === 5)).toBe(true);
    expect(passes[0]!.issue).toBe('HELP-41');
    const spot = s.decisions.filter((d) => d.code === 'SPOT_CHECK');
    expect(spot.map((d) => d.issue)).toEqual(['HELP-35', 'HELP-36', 'HELP-37', 'HELP-38', 'HELP-39', 'HELP-40']);
    const hw = s.decisions.filter((d) => !d.pass && d.code === 'NEEDS_REVIEW');
    expect(hw.map((d) => d.issue)).toEqual(['HELP-42', 'HELP-44', 'HELP-45']);
    expect(s.focusDecision).toMatchObject({ issue: 'HELP-41', pass: true });
  });
  it('step 5: Kestrel VPN is back on review naming HELP-41 at 9:02', () => {
    expect(by('5').kestrelVpn.line).toBe('Kestrel, VPN: Needs review again: HELP-41 was reopened by its requester at 9:02 AM UTC.');
  });
  it('step 6: HELP-43 is refused naming HELP-41', () => {
    const d = by('6').focusDecision!;
    expect(d).toMatchObject({ issue: 'HELP-43', pass: false, code: 'LOST_TRUST:HELP-41' });
    expect(d.text).toBe('Needs review again: HELP-41 was reopened by its requester at 9:02 AM UTC.');
  });
  it('payoff: Maya fixes HELP-41 by hand; a person close passes and the count falls to 10', () => {
    const s = by('payoff');
    expect(s.decisions[0]).toMatchObject({ issue: 'HELP-41', pass: true, code: 'PERSON', decisionRow: 3 });
    expect(s.counters.needsYou).toBe(10);
  });
  it('every Demo count carries the Standard comparison', () => {
    for (const s of run.steps) expect(s.countLabel).toBe(DEMO_COUNT_LABEL);
    expect(by('1').roster.find((r) => r.agentName === 'Kestrel' && r.typeName === 'VPN')!.line).toContain(DEMO_COUNT_LABEL);
  });
  it('the seeded rows: Kestrel Software and Heron VPN Trusted, Wren VPN back on review after a reopen, Kestrel Hardware not trusted', () => {
    const roster = by('1').roster;
    const cell = (a: string, t: string) => roster.find((r) => r.agentName === a && r.typeName === t)!;
    expect(cell('Kestrel', 'Software').status).toBe('TRUSTED');
    expect(cell('Heron', 'VPN').status).toBe('TRUSTED');
    expect(cell('Wren', 'VPN').status).toBe('NEEDS_REVIEW');
    expect(cell('Wren', 'VPN').line).toContain('HELP-58 was reopened by its requester');
    expect(cell('Kestrel', 'Hardware').status).toBe('NEEDS_REVIEW');
  });
  it('the timeline has one point per snapshot, in order, and ends at the snapshot', () => {
    const last = by('payoff');
    expect(last.timeline.map((p) => p.step)).toEqual(['load', '1', '2', '3', '4', '5', '6', 'payoff']);
    expect(last.timeline.map((p) => p.needsYou)).toEqual([0, 44, 41, 41, 9, 10, 11, 10]);
    expect(last.timeline.map((p) => p.reviewsNoLongerDone)).toEqual([0, 0, 0, 0, 32, 32, 32, 32]);
    for (let i = 1; i < last.timeline.length; i++) expect(last.timeline[i]!.at).toBeGreaterThan(last.timeline[i - 1]!.at);
  });
  it('snapshots carry the fixed-template lines from explain', () => {
    expect(by('4').lines[0]).toBe('Needs you: 9.');
    expect(by('4').lines[1]).toBe('Reviews you no longer do: 32.');
  });
});

describe('J4 cascade: an admin declares Kestrel v4', () => {
  const { before, after } = run.cascade;
  const cell = (s: Snapshot, a: string, t: string) => s.roster.find((r) => r.agentName === a && r.typeName === t)!;
  it('starts from step 4: VPN and Software are Trusted', () => {
    expect(before.step).toBe('4');
    expect(cell(before, 'Kestrel', 'VPN').status).toBe('TRUSTED');
    expect(cell(before, 'Kestrel', 'Software').status).toBe('TRUSTED');
  });
  it('turns Kestrel VPN and Software to Needs review in one update, naming the new version', () => {
    expect(after.step).toBe('j4');
    expect(cell(after, 'Kestrel', 'VPN').status).toBe('NEEDS_REVIEW');
    expect(cell(after, 'Kestrel', 'Software').status).toBe('NEEDS_REVIEW');
    expect(cell(after, 'Kestrel', 'VPN').line).toContain('admin declared a new version');
    expect(cell(after, 'Kestrel', 'VPN').version).toBe('Model A v4');
    expect(cell(after, 'Kestrel', 'Hardware').status).toBe('NEEDS_REVIEW');
  });
  it('leaves the Heron and Wren rows unchanged', () => {
    for (const agent of ['Heron', 'Wren']) {
      for (const t of ['VPN', 'Hardware', 'Software']) {
        expect(cell(after, agent, t)).toEqual(cell(before, agent, t));
      }
    }
  });
  it('does not change the counters', () => {
    expect(after.counters).toEqual(before.counters);
  });
});

describe('A7 "10 of 10": reset and run the golden path ten times', () => {
  it('every run is identical and matches the seed table at every step', () => {
    const expected = JSON.stringify(run);
    for (let i = 0; i < 10; i++) {
      const r = goldenPath.run();
      expect(JSON.stringify(r)).toBe(expected);
      expect(r.steps.map((s) => s.counters.needsYou)).toEqual([0, 44, 41, 41, 9, 10, 11, 10]);
      expect(r.steps.map((s) => s.counters.reviewsNoLongerDone)).toEqual([0, 0, 0, 0, 32, 32, 32, 32]);
      expect(r.steps.map((s) => s.kestrelVpn.status)).toEqual([
        'NEEDS_REVIEW', 'NEEDS_REVIEW', 'NEEDS_REVIEW', 'TRUSTED', 'TRUSTED', 'NEEDS_REVIEW', 'NEEDS_REVIEW', 'NEEDS_REVIEW',
      ]);
    }
  });
  it('steps() and cascade() expose the same snapshots', () => {
    expect(goldenPath.steps()).toEqual(run.steps);
    expect(goldenPath.cascade()).toEqual(run.cascade);
  });
});

describe('A7 "10 of 10" with a real reset between runs (Codex R1 finding 14)', () => {
  const expected = JSON.stringify(run);
  const steps = (r: ReturnType<typeof runGoldenPath>) => ({
    needsYou: r.steps.map((s) => s.counters.needsYou),
    reviewsNoLongerDone: r.steps.map((s) => s.counters.reviewsNoLongerDone),
    status: r.steps.map((s) => s.kestrelVpn.status),
    streak: r.steps.map((s) => s.kestrelVpn.streak),
    passes: r.steps.map((s) => s.decisions.filter((d) => d.pass).length),
    refused: r.steps.map((s) => s.decisions.filter((d) => !d.pass).map((d) => `${d.issue}:${d.code}`)),
    labels: r.steps.map((s) => s.label),
  });
  const first = steps(run);

  it('each run starts from the previous run\'s ledger after Reset demo and a reseed, and matches every step', () => {
    let ledger = seedLedger();
    for (let i = 0; i < 10; i++) {
      const r = runGoldenPathWithLedger('HELP', ledger);
      expect(JSON.stringify(r.run)).toBe(expected);
      expect(steps(r.run)).toEqual(first);
      expect(first.needsYou).toEqual([0, 44, 41, 41, 9, 10, 11, 10]);
      expect(first.reviewsNoLongerDone).toEqual([0, 0, 0, 0, 32, 32, 32, 32]);
      // Reset: the run left grants, bindings and evidence behind; Reset demo must delete every one.
      expect(r.ledger.events.length).toBeGreaterThan(seedHistoryEvents().length + 100);
      expect(r.ledger.events.some((e) => e.type === 'GRANT' && e.source === 'DEMO')).toBe(true);
      const reset = resetDemo(r.ledger);
      expect(reset.events).toHaveLength(0);
      const empty = deriveState(reset.events, demoConfig(), Date.UTC(2026, 11, 9));
      expect(empty.grants).toHaveLength(0);
      expect(empty.evidence).toHaveLength(0);
      expect(Object.keys(empty.bindings)).toHaveLength(0);
      ledger = append(reset, ...seedHistoryEvents());
    }
  });

  it('negative control: running again on the previous ledger WITHOUT a reset is detected', () => {
    const a = runGoldenPathWithLedger('HELP');
    let same: boolean;
    try {
      same = JSON.stringify(runGoldenPathWithLedger('HELP', a.ledger).run) === JSON.stringify(a.run);
    } catch {
      same = false; // the second grant is refused: the cell is already Trusted
    }
    expect(same).toBe(false);
  });
});
