import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { DEMO, closeDecision, deriveState, type Config, type EngineEvent, type State } from '../../src/engine';
import { DAY, HERON, KESTREL, LIN, MAYA, NORA, builder, cfg, earn, flags, work } from './helpers';

// R2 decision 1b: where two events share a millisecond and order matters for authority, the tie
// resolves to the CONSERVATIVE outcome. Property: for any set of tied events, the result is never
// MORE authority than the same events in ANY strict order (each event its own millisecond, a close
// always after the Approve it names, because the link and not the clock says which caused which).
// Authority is read four ways: credits in the live cells, live grants, tickets that would pass as a
// Trusted close, and (inverted) whether autonomy is paused. 1,000 runs.

const RUNS = { numRuns: Number(process.env.EA_PROPERTY_RUNS ?? 1000) };

function config(wDays = 1): Config {
  return cfg(
    { ...DEMO, n: 2, wDays, expiryDays: 30, scope: 'any', reconcileStaleHours: null },
    { reviewers: { vpn: [MAYA, NORA], hardware: [MAYA], software: [MAYA] } },
  );
}

const D1 = `${KESTREL}@d1`;
const D2 = `${KESTREL}@d2`;
const OPEN = ['HELP-201', 'HELP-202', 'HELP-203', 'HELP-210'];

type Spec = { name: string; make: (i: number) => Record<string, unknown>; before?: number };
const ev = (type: string, extra: Record<string, unknown>) => (i: number) => ({ id: `g${String(i).padStart(2, '0')}`, source: 'LIVE', type, changelogId: `g${String(i).padStart(2, '0')}`, ...extra });
const SPECS: Spec[] = [
  /* 0 */ { name: 'approve 203', make: (i) => ({ ...ev('APPROVE', { issue: 'HELP-203', reviewer: MAYA })(i), changelogId: 'pa-203' }) },
  /* 1 */ { name: 'linked close 203', before: 0, make: ev('CLOSE', { issue: 'HELP-203', closer: MAYA, decisionRow: 3, approvalId: 'pa-203' }) },
  /* 2 */ { name: 'linked close 202', make: ev('CLOSE', { issue: 'HELP-202', closer: MAYA, decisionRow: 3, approvalId: 'pa-202' }) },
  /* 3 */ { name: 'native close 201', make: (i) => ({ ...ev('CLOSE', { issue: 'HELP-201', closer: MAYA, decisionRow: 3 })(i), changelogId: 'cl-201x' }) },
  /* 4 */ { name: 'send back 202', make: ev('SEND_BACK', { issue: 'HELP-202', reviewer: MAYA }) },
  /* 5 */ { name: 'approve with changes 202', make: ev('APPROVE_WITH_CHANGES', { issue: 'HELP-202', author: MAYA }) },
  /* 6 */ { name: 'agent ready 202', make: ev('READY_FOR_REVIEW', { issue: 'HELP-202', actor: KESTREL }) },
  /* 7 */ { name: 'handoff 202', make: ev('HANDOFF', { issue: 'HELP-202', author: NORA, to: HERON }) },
  /* 8 */ { name: 'type change 202', make: ev('TYPE_CHANGE', { issue: 'HELP-202', author: NORA, newTicketTypeId: 'hardware' }) },
  /* 9 */ { name: 'requester reopens 205', make: ev('REOPEN', { issue: 'HELP-205', author: LIN }) },
  /* 10 */ { name: 'agent reopens 202', make: ev('REOPEN', { issue: 'HELP-202', author: KESTREL }) },
  /* 11 */ { name: 'unresolved reopen 202', make: ev('REOPEN', { issue: 'HELP-202', author: null }) },
  /* 12 */ { name: 'resolution change 205', make: ev('RESOLUTION_CHANGE', { issue: 'HELP-205', author: NORA }) },
  /* 13 */ { name: 'rollout', make: ev('VERSION_DECLARED', { agentId: KESTREL, version: 'Model A v4', by: NORA }) },
  /* 14 */ { name: 'pause', make: ev('PAUSE', { by: MAYA }) },
  /* 15 */ { name: 'resume', make: ev('RESUME', { by: MAYA }) },
  /* 16 */ { name: 'grant d1', make: ev('GRANT', { agentId: KESTREL, deploymentId: D1, ticketTypeId: 'vpn', by: MAYA }) },
  /* 17 */ { name: 'grant d2', make: ev('GRANT', { agentId: KESTREL, deploymentId: D2, ticketTypeId: 'vpn', by: MAYA }) },
  /* 18 */ { name: 'bind 210', make: ev('AGENT_ACTION', { issue: 'HELP-210', issueId: '10210', actor: KESTREL, ticketTypeId: 'vpn', requesterId: LIN }) },
  /* 19 */ { name: 'reconcile', make: ev('RECONCILE', {}) },
  /* 20 */ { name: 'confirm close 205', make: ev('APPROVE', { issue: 'HELP-205', reviewer: MAYA, closeId: 'cl-205' }) },
  /* 21 */ { name: 'confirm close 201', before: 3, make: ev('APPROVE', { issue: 'HELP-201', reviewer: MAYA, closeId: 'cl-201x' }) },
  /* 22 */ { name: 'requester reopens 203', make: ev('REOPEN', { issue: 'HELP-203', author: LIN }) },
  /* 23 */ { name: 'agent write 203', make: ev('AGENT_ACTION', { issue: 'HELP-203', issueId: '10203', actor: KESTREL, ticketTypeId: 'vpn', requesterId: LIN }) },
];

/** After the tie, every open ticket is worked through: ready, the panel Approve and the close it causes. */
function suffix(tie: number): EngineEvent[] {
  const out: Record<string, unknown>[] = [];
  OPEN.forEach((issue, j) => {
    const at = tie + 10_000 * (j + 1);
    out.push({ id: `s-r-${issue}`, at, source: 'LIVE', type: 'READY_FOR_REVIEW', issue, changelogId: `s-r-${issue}`, actor: KESTREL });
    out.push({ id: `s-a-${issue}`, at: at + 1, source: 'LIVE', type: 'APPROVE', issue, changelogId: `s-pa-${issue}`, reviewer: MAYA });
    out.push({ id: `s-c-${issue}`, at: at + 2, source: 'LIVE', type: 'CLOSE', issue, changelogId: `s-c-${issue}`, closer: MAYA, decisionRow: 3, approvalId: `s-pa-${issue}` });
  });
  return out as unknown as EngineEvent[];
}

/** The prefix: k matured credits, an optional grant, open tickets, one approved, one natively closed. Returns the tie time. */
function prefix(k: number, trusted: boolean): { events: EngineEvent[]; tie: number } {
  const b = builder();
  if (k > 0) earn(b, k);
  b.advance(2 * DAY); // the credits mature (W = 1 day)
  if (trusted && k >= 2) b.grant(KESTREL, D1, 'vpn', MAYA);
  for (const t of ['HELP-201', 'HELP-202', 'HELP-203']) work(b, t);
  const a = b.approve('HELP-202', MAYA);
  (a as { changelogId: string }).changelogId = 'pa-202';
  work(b, 'HELP-205');
  const c = b.close('HELP-205', MAYA, 3, { native: true });
  (c as { changelogId: string }).changelogId = 'cl-205';
  b.advance(1000);
  return { events: b.events, tie: b.now };
}

function authority(events: EngineEvent[], c: Config, asOf: number) {
  const st: State = deriveState(events, c, asOf);
  const live = Object.values(st.cells).filter((x) => !x.superseded);
  const credits = live.reduce((n, x) => n + x.streak + x.pending, 0);
  const grants = st.grants.filter((g) => g.revokedAt === null).length;
  let trusted = 0;
  for (const issue of OPEN) {
    const binding = st.bindings[issue];
    if (!binding) continue;
    const d = closeDecision(
      { issue, ticketTypeId: binding.ticketTypeId, ticketTypeName: binding.ticketTypeId, doneToDone: false },
      binding,
      { accountId: KESTREL, displayName: 'Kestrel', accountType: 'app' },
      st.cells,
      st.grants,
      flags(st, c),
      asOf,
    );
    if (d.code === 'TRUSTED_CLOSE') trusted += 1;
  }
  return { credits, grants, trusted, paused: st.paused ? 1 : 0 };
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

const groupArb = fc.uniqueArray(fc.integer({ min: 0, max: SPECS.length - 1 }), { minLength: 2, maxLength: 5 });
const worldArb = fc.record({ k: fc.integer({ min: 0, max: 2 }), trusted: fc.boolean(), w: fc.constantFrom(0, 1), group: groupArb });

describe('R2 decision 1b: a tie never increases authority', () => {
  it('for any set of tied events, the tied result has no more credits, grants or Trusted closes, and is no less paused, than any strict order', () => {
    fc.assert(
      fc.property(worldArb, ({ k, trusted, w, group }) => {
        const c = config(w);
        const { events: pre0, tie } = prefix(k, trusted);
        const pre = [...pre0, ...suffix(tie)];
        const asOf = tie + 3 * DAY;
        const mk = (idx: number[], at: (n: number) => number): EngineEvent[] => idx.map((s, n) => ({ ...SPECS[s]!.make(s), at: at(n) }) as unknown as EngineEvent);
        const tied = authority([...pre, ...mk(group, () => tie)], c, asOf);
        for (const order of permutations(group)) {
          // an Approve a close names comes first: the link, not the clock, says which caused which
          const causal = order.every((s, n) => {
            const need = SPECS[s]!.before;
            return need === undefined || !group.includes(need) || order.indexOf(need) < n;
          });
          if (!causal) continue;
          const strict = authority([...pre, ...mk(order, (n) => tie + n)], c, asOf);
          expect(tied.credits, `credits, order ${order.map((s) => SPECS[s]!.name).join(' > ')}`).toBeLessThanOrEqual(strict.credits);
          expect(tied.grants, `grants, order ${order.map((s) => SPECS[s]!.name).join(' > ')}`).toBeLessThanOrEqual(strict.grants);
          expect(tied.trusted, `trusted, order ${order.map((s) => SPECS[s]!.name).join(' > ')}`).toBeLessThanOrEqual(strict.trusted);
          expect(tied.paused, `paused, order ${order.map((s) => SPECS[s]!.name).join(' > ')}`).toBeGreaterThanOrEqual(strict.paused);
        }
      }),
      RUNS,
    );
  });

  it('delivery order of the tied events never changes the result', () => {
    fc.assert(
      fc.property(worldArb, fc.array(fc.integer(), { minLength: 6, maxLength: 6 }), ({ k, trusted, w, group }, keys) => {
        const c = config(w);
        const { events: pre0, tie } = prefix(k, trusted);
        const pre = [...pre0, ...suffix(tie)];
        const tiedEvents = group.map((s) => ({ ...SPECS[s]!.make(s), at: tie }) as unknown as EngineEvent);
        const shuffled = tiedEvents.map((e, i) => ({ e, key: keys[i % keys.length]! })).sort((a, b) => a.key - b.key).map((x) => x.e);
        const asOf = tie + 3 * DAY;
        expect(deriveState([...pre, ...shuffled], c, asOf)).toEqual(deriveState([...pre, ...tiedEvents], c, asOf));
      }),
      RUNS,
    );
  });

  it('a type change, handoff, reopen or resolution change in a close\'s millisecond never leaves the close credited', () => {
    fc.assert(
      fc.property(fc.constantFrom(7, 8, 4, 5, 6, 10), (blocker) => {
        const c = config();
        const { events: pre, tie } = prefix(0, false);
        const st = deriveState(
          [...pre, { ...SPECS[2]!.make(2), at: tie }, { ...SPECS[blocker]!.make(blocker), at: tie }] as unknown as EngineEvent[],
          c,
          tie + 3 * DAY,
        );
        expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(false);
      }),
      { numRuns: 30 },
    );
  });
});
