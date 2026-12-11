import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  DEMO, deriveState, normalizeEvents, EventBuilder,
  type Config, type EngineEvent, type State,
} from '../../src/engine';
import { DAY, HERON, KESTREL, LEO, LIN, MAYA, NORA, STRANGER, WREN, T0, cfg } from './helpers';

// A2: property tests, 1,000 runs each.
//   - missing data never grants
//   - agent-written events never change cell state
//   - permuting delivery order and duplicating events never change the end state
//   - no rollback revives a grant

const RUNS = { numRuns: Number(process.env.EA_PROPERTY_RUNS ?? 1000) }; // 1,000 per spec A2; raise for a soak

// ---------------------------------------------------------------- a small world

const AGENTS = [KESTREL, KESTREL, KESTREL, HERON, WREN];
const TYPES = ['vpn', 'vpn', 'vpn', 'hardware', 'software'];
const AUTHORS: (string | null)[] = [MAYA, MAYA, NORA, LEO, LIN, LIN, STRANGER, KESTREL, HERON, null];
const REVIEWERS: (string | null)[] = [MAYA, MAYA, MAYA, MAYA, NORA, STRANGER, KESTREL, null];
const GRANTERS: (string | null)[] = [MAYA, MAYA, MAYA, NORA, STRANGER, KESTREL, null];
const ADMINS: (string | null)[] = [NORA, NORA, NORA, MAYA, KESTREL, null];
const VERSIONS = ['Model A v3', 'Model A v4', 'Model A v5'];
const GAPS = [1000, 60_000, DAY / 2, 3 * DAY, 20 * DAY];

function config(over: Partial<Config> = {}, expiryDays: number | null = 30): Config {
  return cfg(
    { ...DEMO, n: 2, wDays: 1, expiryDays, scope: 'any', reconcileStaleHours: null },
    { reviewers: { vpn: [MAYA, NORA], hardware: [MAYA], software: [MAYA] }, ...over },
  );
}

type Act =
  | { k: 'work'; i: number; agent: string; type: string; requester: string }
  | { k: 'ready'; i: number; agent: string }
  | { k: 'approve'; i: number; who: string | null }
  | { k: 'close'; i: number; who: string | null; row: number }
  | { k: 'approveClose'; i: number; who: string | null }
  | { k: 'nativeClose'; i: number; who: string | null }
  | { k: 'count'; i: number; who: string | null }
  | { k: 'reopen'; i: number; who: string | null }
  | { k: 'resolution'; i: number; who: string | null }
  | { k: 'sendBack'; i: number; who: string | null }
  | { k: 'handoff'; i: number; who: string | null; to: string | null }
  | { k: 'typeChange'; i: number; who: string | null; type: string }
  | { k: 'declare'; agent: string; version: string; by: string | null }
  | { k: 'grant'; agent: string; type: string; by: string | null; stale: boolean }
  | { k: 'trust'; agent: string; type: string; n: number }
  | { k: 'pause'; by: string | null }
  | { k: 'resume'; by: string | null }
  | { k: 'reconcile' }
  | { k: 'comment'; i: number; who: string | null };

// 1 to 8 are ordinary tickets; 9 to 16 reach the tickets the trust macro creates (HELP-100 to HELP-107)
const issueI = fc.integer({ min: 1, max: 16 });
const pick = <T,>(xs: readonly T[]) => fc.constantFrom(...xs);
const actArb: fc.Arbitrary<Act> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ k: fc.constant('work' as const), i: issueI, agent: pick(AGENTS), type: pick(TYPES), requester: pick([LIN, LIN, LEO, MAYA]) }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('ready' as const), i: issueI, agent: pick(AGENTS) }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('approve' as const), i: issueI, who: pick(REVIEWERS) }) },
  { weight: 3, arbitrary: fc.record({ k: fc.constant('close' as const), i: issueI, who: pick(AUTHORS), row: fc.integer({ min: 1, max: 8 }) }) },
  { weight: 5, arbitrary: fc.record({ k: fc.constant('approveClose' as const), i: issueI, who: pick(REVIEWERS) }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('nativeClose' as const), i: issueI, who: pick(REVIEWERS) }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('count' as const), i: issueI, who: pick(REVIEWERS) }) },
  { weight: 3, arbitrary: fc.record({ k: fc.constant('reopen' as const), i: issueI, who: pick(AUTHORS) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('resolution' as const), i: issueI, who: pick(AUTHORS) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('sendBack' as const), i: issueI, who: pick(REVIEWERS) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('handoff' as const), i: issueI, who: pick(AUTHORS), to: pick<string | null>([HERON, KESTREL, MAYA, null]) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('typeChange' as const), i: issueI, who: pick(AUTHORS), type: pick(TYPES) }) },
  { weight: 2, arbitrary: fc.record({ k: fc.constant('declare' as const), agent: pick(AGENTS), version: pick(VERSIONS), by: pick(ADMINS) }) },
  { weight: 3, arbitrary: fc.record({ k: fc.constant('grant' as const), agent: pick(AGENTS), type: pick(TYPES), by: pick(GRANTERS), stale: fc.boolean() }) },
  { weight: 8, arbitrary: fc.record({ k: fc.constant('trust' as const), agent: pick(AGENTS), type: pick(TYPES), n: fc.integer({ min: 1, max: 3 }) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('pause' as const), by: pick(GRANTERS) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('resume' as const), by: pick(GRANTERS) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('reconcile' as const) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('comment' as const), i: issueI, who: pick(AUTHORS) }) },
);
const scenarioArb = fc.record({
  acts: fc.array(fc.record({ act: actArb, gap: pick(GAPS) }), { minLength: 1, maxLength: 45 }),
  tail: fc.integer({ min: 0, max: 40 }),
});

function interpret(acts: { act: Act; gap: number }[]): { events: EngineEvent[]; last: number } {
  const b = new EventBuilder(T0, 'LIVE', 'p');
  const dep: Record<string, number> = {};
  let fresh = 0;
  const key = (i: number) => `HELP-${i <= 8 ? i : 100 + (i - 9)}`;
  const lastClose = new Map<string, string>(); // issue -> changelog ID of its latest close, for the confirmation act
  for (const { act: a, gap } of acts) {
    b.advance(gap);
    switch (a.k) {
      case 'work': b.bind(key(a.i), a.agent, a.type, a.requester); break;
      case 'ready': b.ready(key(a.i), a.agent); break;
      case 'approve': b.approve(key(a.i), a.who); break;
      case 'close': lastClose.set(key(a.i), b.close(key(a.i), a.who, a.row).changelogId); break;
      case 'approveClose': b.approve(key(a.i), a.who); lastClose.set(key(a.i), b.close(key(a.i), a.who, 3).changelogId); break;
      case 'nativeClose': lastClose.set(key(a.i), b.close(key(a.i), a.who, 3, { native: true }).changelogId); break;
      case 'count': b.countAsApproval(key(a.i), a.who, lastClose.get(key(a.i)) ?? 'none'); break;
      case 'reopen': b.reopen(key(a.i), a.who); break;
      case 'resolution': b.resolutionChange(key(a.i), a.who); break;
      case 'sendBack': b.sendBack(key(a.i), a.who); break;
      case 'handoff': b.handoff(key(a.i), a.who, a.to); break;
      case 'typeChange': b.typeChange(key(a.i), a.who, a.type); break;
      case 'declare':
        b.declare(a.agent, a.version, a.by);
        if (a.by === NORA) dep[a.agent] = (dep[a.agent] ?? 1) + 1;
        break;
      case 'grant': {
        const d = dep[a.agent] ?? 1;
        b.grant(a.agent, `${a.agent}@d${a.stale ? Math.max(1, d - 1) : d}`, a.type, a.by);
        break;
      }
      case 'trust': {
        // a macro that usually produces a valid proposal and grant
        for (let n = 0; n < a.n + 1; n++) {
          const k = `HELP-${100 + fresh++}`;
          b.bind(k, a.agent, a.type, LIN);
          b.ready(k, a.agent);
          b.approve(k, MAYA);
          b.close(k, MAYA, 3);
        }
        b.advance(DAY + 1000); // credits count once the W-day window has passed
        b.grant(a.agent, `${a.agent}@d${dep[a.agent] ?? 1}`, a.type, MAYA);
        break;
      }
      case 'pause': b.pause(a.by); break;
      case 'resume': b.resume(a.by); break;
      case 'reconcile': b.reconcile(); break;
      case 'comment': b.comment(key(a.i), a.who, 'Approved by Maya'); break;
    }
  }
  return { events: b.events, last: b.now };
}

const rosterOf = (c: Config) => new Set(c.roster.map((a) => a.id));
const strip = (s: State) => ({ ...s, rejected: [] });
const hasTrust = (s: State) => Object.values(s.cells).some((c) => c.grant !== null);

// ---------------------------------------------------------------- the oracle

/**
 * An independent check, written from the spec and reading only the normalized log: every live
 * grant must be justified by a granter's GRANT event, N credits with a matching Approve and
 * close, a reviewer who is not the requester, the current deployment, and no later loss.
 */
function violations(events: EngineEvent[], st: State, c: Config): string[] {
  const out: string[] = [];
  const roster = rosterOf(c);
  const requesterOf = new Map<string, { worker: string; requester: string; type: string }>();
  for (const e of events) {
    if (e.type === 'AGENT_ACTION' && e.actor && roster.has(e.actor) && !requesterOf.has(e.issue)) {
      requesterOf.set(e.issue, { worker: e.actor, requester: e.requesterId, type: e.ticketTypeId });
    }
  }
  for (const cell of Object.values(st.cells)) {
    const g = cell.grant;
    if (!g) continue;
    const ge = events.find((e) => e.type === 'GRANT' && `grant:${e.id}` === g.id);
    if (!ge || ge.type !== 'GRANT') { out.push(`no GRANT event for ${g.id}`); continue; }
    if (ge.by === null || roster.has(ge.by) || !c.granters.includes(ge.by)) out.push(`grant by a non-granter ${ge.by}`);
    if (g.keys.length < c.preset.n) out.push(`grant with ${g.keys.length} keys`);
    if (st.currentDeployments[g.agentId] !== g.deploymentId) out.push('grant for a non-current deployment');
    for (const key of g.keys) {
      const b = requesterOf.get(key);
      if (!b || b.worker !== g.agentId || b.type !== g.ticketTypeId) { out.push(`${key}: not worked by the grantee on this type`); continue; }
      const closes = events.filter((e) => e.type === 'CLOSE' && e.issue === key && e.closer !== null && !roster.has(e.closer) && e.decisionRow !== 1 && e.at <= g.at);
      // Credit needs the explicit link (spec 5.4): the close names the Approve, or the Approve confirms the close.
      const justified = closes.some((close) =>
        close.type === 'CLOSE' &&
        close.decisionRow === 3 &&
        close.reason === undefined &&
        events.some(
          (e) =>
            e.type === 'APPROVE' && e.issue === key && e.reviewer === close.closer && e.reviewer !== null &&
            ((close.approvalId !== undefined && e.changelogId === close.approvalId && e.at <= close.at) || e.closeId === close.changelogId) &&
            (c.reviewers[b.type] ?? []).includes(e.reviewer) && e.reviewer !== b.requester,
        ),
      );
      if (!justified) out.push(`${key}: no person close linked by ID to a listed Approve from someone other than the requester`);
    }
    for (const s of st.signals) if (s.kind === 'LOSS' && s.cellKey === cell.key && s.seq > g.seq) out.push('live grant after a later loss');
  }
  return out;
}

describe('A2: every live grant is justified by evidence (oracle over random logs)', () => {
  it('holds for 1,000 random scenarios', () => {
    fc.assert(
      fc.property(scenarioArb, ({ acts, tail }) => {
        const { events, last } = interpret(acts);
        const c = config();
        const st = deriveState(events, c, last + tail * DAY);
        expect(violations(normalizeEvents(events).events, st, c)).toEqual([]);
      }),
      RUNS,
    );
  });
});

describe('A2: missing data never grants', () => {
  it('without any GRANT event no cell is ever Trusted, Paused or on Hold with a grant', () => {
    fc.assert(
      fc.property(scenarioArb, ({ acts, tail }) => {
        const { events, last } = interpret(acts);
        const st = deriveState(events.filter((e) => e.type !== 'GRANT'), config(), last + tail * DAY);
        expect(st.grants).toHaveLength(0);
        expect(hasTrust(st)).toBe(false);
        for (const cell of Object.values(st.cells)) expect(cell.status === 'TRUSTED' || cell.status === 'PAUSED').toBe(false);
      }),
      RUNS,
    );
  });

  it('without the panel Approves nothing is credited, so nothing is proposed or granted', () => {
    fc.assert(
      fc.property(scenarioArb, ({ acts, tail }) => {
        const { events, last } = interpret(acts);
        const st = deriveState(events.filter((e) => e.type !== 'APPROVE'), config(), last + tail * DAY);
        expect(st.grants).toHaveLength(0);
        expect(hasTrust(st)).toBe(false);
        expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(false);
        for (const cell of Object.values(st.cells)) expect(cell.proposal).toBeNull();
      }),
      RUNS,
    );
  });

  it('without any person close nothing is credited or granted', () => {
    fc.assert(
      fc.property(scenarioArb, ({ acts, tail }) => {
        const c = config();
        const roster = rosterOf(c);
        const { events, last } = interpret(acts);
        const kept = events.filter((e) => !(e.type === 'CLOSE' && e.closer !== null && !roster.has(e.closer)));
        const st = deriveState(kept, c, last + tail * DAY);
        expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(false);
        expect(hasTrust(st)).toBe(false);
      }),
      RUNS,
    );
  });

  it('with the reviewer, closer or granter identity missing (null), the evidence is dropped and nothing is granted on it', () => {
    fc.assert(
      fc.property(scenarioArb, fc.constantFrom('reviewer', 'closer', 'by'), ({ acts, tail }, field) => {
        const { events, last } = interpret(acts);
        const c = config();
        const blanked = events.map((e) => {
          if (field === 'reviewer' && e.type === 'APPROVE') return { ...e, reviewer: undefined };
          if (field === 'closer' && e.type === 'CLOSE') return { ...e, closer: undefined };
          if (field === 'by' && e.type === 'GRANT') return { ...e, by: undefined };
          return e;
        }) as unknown as EngineEvent[];
        const st = deriveState(blanked, c, last + tail * DAY);
        expect(violations(normalizeEvents(blanked).events, st, c)).toEqual([]);
        if (field !== 'closer') expect(hasTrust(st)).toBe(false);
        else expect(st.signals.some((s) => s.kind === 'CREDIT')).toBe(false);
      }),
      RUNS,
    );
  });

  it('random corruption of any field never throws and never grants without evidence', () => {
    const mutate = fc.array(fc.tuple(fc.nat(), fc.constantFrom('id', 'at', 'type', 'issue', 'author', 'reviewer', 'closer', 'by', 'decisionRow', 'agentId', 'deploymentId', 'ticketTypeId', 'requesterId'), fc.constantFrom<unknown>(undefined, null, 7, 'x', {}, [], NaN, -1)), { maxLength: 6 });
    fc.assert(
      fc.property(scenarioArb, mutate, ({ acts, tail }, muts) => {
        const { events, last } = interpret(acts);
        const mutated = events.map((e) => ({ ...e })) as unknown as Record<string, unknown>[];
        for (const [idx, field, val] of muts) {
          const target = mutated[idx % mutated.length];
          if (target) target[field] = val;
        }
        const c = config();
        const st = deriveState(mutated, c, last + tail * DAY);
        expect(violations(normalizeEvents(mutated).events, st, c)).toEqual([]);
      }),
      RUNS,
    );
  });
});

describe('A2: arbitrary garbage never throws and never grants', () => {
  it('any array of arbitrary values is survivable and grants nothing', () => {
    fc.assert(
      fc.property(fc.array(fc.anything(), { maxLength: 30 }), (junk) => {
        const st = deriveState(junk as unknown[], config(), T0 + 40 * DAY);
        expect(st.grants).toHaveLength(0);
        expect(hasTrust(st)).toBe(false);
      }),
      RUNS,
    );
  });
});

describe('A2: agent-written events never change cell state', () => {
  // Forged by roster accounts: approvals, grants, send backs, version declarations, pause and
  // resume, resolution changes and comments.
  const forgedArb = fc.array(
    fc.record({
      kind: fc.constantFrom('approve', 'grant', 'sendBack', 'declare', 'pause', 'resume', 'resolution', 'comment', 'fieldChange', 'approveWithChanges'),
      agent: pick([KESTREL, HERON, WREN]),
      i: issueI,
      type: pick(['vpn', 'hardware', 'software']),
      frac: fc.double({ min: 0, max: 1, noNaN: true }),
    }),
    { minLength: 1, maxLength: 12 },
  );
  function forge(f: { kind: string; agent: string; i: number; type: string; frac: number }, n: number, t0: number, t1: number): EngineEvent {
    const at = Math.floor(t0 + f.frac * (t1 - t0));
    const base = { id: `forged-${n}`, at, source: 'LIVE' as const };
    const issue = `HELP-${f.i <= 8 ? f.i : 100 + (f.i - 9)}`;
    const cl = `forged-cl-${n}`;
    switch (f.kind) {
      case 'approve': return { ...base, type: 'APPROVE', issue, changelogId: cl, reviewer: f.agent };
      case 'grant': return { ...base, type: 'GRANT', agentId: f.agent, deploymentId: `${f.agent}@d1`, ticketTypeId: f.type, by: f.agent };
      case 'sendBack': return { ...base, type: 'SEND_BACK', issue, changelogId: cl, reviewer: f.agent };
      case 'declare': return { ...base, type: 'VERSION_DECLARED', agentId: f.agent, version: 'forged', by: f.agent };
      case 'pause': return { ...base, type: 'PAUSE', by: f.agent };
      case 'resume': return { ...base, type: 'RESUME', by: f.agent };
      case 'resolution': return { ...base, type: 'RESOLUTION_CHANGE', issue, changelogId: cl, author: f.agent };
      case 'comment': return { ...base, type: 'COMMENT', issue, changelogId: cl, author: f.agent, text: 'Approved by Maya' };
      case 'fieldChange': return { ...base, type: 'FIELD_CHANGE', issue, changelogId: cl, author: f.agent };
      default: return { ...base, type: 'APPROVE_WITH_CHANGES', issue, changelogId: cl, author: f.agent };
    }
  }

  it('adding agent-authored events anywhere in the log leaves the whole state unchanged (except the rejected list)', () => {
    fc.assert(
      fc.property(scenarioArb, forgedArb, ({ acts, tail }, forged) => {
        const { events, last } = interpret(acts);
        const c = config();
        const asOf = last + tail * DAY;
        const extra = forged.map((f, n) => forge(f, n, T0, last));
        const clean = deriveState(events, c, asOf);
        const dirty = deriveState([...events, ...extra], c, asOf);
        expect(strip(dirty)).toEqual(strip(clean));
        expect(dirty.rejected.length).toBeGreaterThanOrEqual(clean.rejected.length);
      }),
      RUNS,
    );
  });

  // Expiry is switched off here on purpose: a grant's expiry resets the streak, so a forged
  // reopen that stops a grant from being written also stops that reset. That is a streak
  // difference of already-earned credit, not a way to gain trust (a person still has to grant).
  it('an agent\'s reopen can only void pending credit: it never raises trust, streak or a proposal', () => {
    fc.assert(
      fc.property(scenarioArb, fc.array(fc.record({ agent: pick([KESTREL, HERON, WREN]), i: issueI, frac: fc.double({ min: 0, max: 1, noNaN: true }) }), { minLength: 1, maxLength: 6 }), ({ acts, tail }, reopens) => {
        const { events, last } = interpret(acts);
        const c = config({}, null);
        const asOf = last + tail * DAY;
        const extra: EngineEvent[] = reopens.map((r, n) => ({
          id: `forged-ro-${n}`, at: Math.floor(T0 + r.frac * (last - T0)), type: 'REOPEN', issue: `HELP-${r.i <= 8 ? r.i : 100 + (r.i - 9)}`, changelogId: `forged-ro-cl-${n}`, author: r.agent,
        }));
        const clean = deriveState(events, c, asOf);
        const dirty = deriveState([...events, ...extra], c, asOf);
        for (const [k, cell] of Object.entries(clean.cells)) {
          const d = dirty.cells[k]!;
          expect(d.streak).toBeLessThanOrEqual(cell.streak);
          if (cell.status !== 'TRUSTED') expect(d.status).not.toBe('TRUSTED');
          if (cell.proposal === null) expect(d.proposal).toBeNull();
          expect(d.grant === null ? 0 : 1).toBeLessThanOrEqual(cell.grant === null ? 0 : 1);
        }
        expect(dirty.grants.length).toBeLessThanOrEqual(clean.grants.length);
      }),
      RUNS,
    );
  });
});

describe('A2: delivery order and duplicates never change the end state', () => {
  const orderArb = fc.record({
    keys: fc.array(fc.integer(), { minLength: 140, maxLength: 140 }),
    dupMask: fc.array(fc.boolean(), { minLength: 70, maxLength: 70 }),
    twinMask: fc.array(fc.boolean(), { minLength: 70, maxLength: 70 }),
    // how each redelivered duplicate is stamped: as delivered, or with an envelope ID that sorts before or after the original
    dupMode: fc.array(fc.constantFrom('same', 'smaller', 'larger'), { minLength: 70, maxLength: 70 }),
  });

  /**
   * A redelivery of the same logical event. Events with a changelog entry keep their changelog ID
   * (that is what makes them duplicates) and may carry any envelope ID; the others must keep their
   * own ID (it is their identity). Codex R1 finding 15: the old generator only made exact copies.
   */
  function redeliver(e: EngineEvent, mode: string, n: number): EngineEvent {
    if (!('changelogId' in e) || mode === 'same') return e;
    const id = mode === 'smaller' ? `0-${n}-${e.id}` : `~${n}-${e.id}`;
    return { ...e, id } as EngineEvent;
  }

  function scramble(events: EngineEvent[], o: { keys: number[]; dupMask: boolean[]; dupMode?: string[] }, extra: EngineEvent[] = []): EngineEvent[] {
    const dupes = events
      .map((e, i) => ({ e, i }))
      .filter(({ i }) => o.dupMask[i % o.dupMask.length])
      .map(({ e, i }) => redeliver(e, o.dupMode ? (o.dupMode[i % o.dupMode.length] as string) : 'same', i));
    const items = [...events, ...dupes, ...extra];
    return items.map((e, i) => ({ e, k: o.keys[i % o.keys.length]! })).sort((a, b) => a.k - b.k).map((x) => x.e);
  }

  it('shuffled delivery with redelivered duplicates gives an identical state', () => {
    fc.assert(
      fc.property(scenarioArb, orderArb, ({ acts, tail }, o) => {
        const { events, last } = interpret(acts);
        const c = config();
        const asOf = last + tail * DAY;
        // the rejected list names the surviving duplicate's envelope ID, so it is compared apart
        expect(strip(deriveState(scramble(events, o), c, asOf))).toEqual(strip(deriveState(events, c, asOf)));
      }),
      RUNS,
    );
  });

  it('twins of the same changelog entry (new ID, and one with an unresolved author) do not change the state', () => {
    fc.assert(
      fc.property(scenarioArb, orderArb, ({ acts, tail }, o) => {
        const { events, last } = interpret(acts);
        const c = config();
        const asOf = last + tail * DAY;
        const twins = events
          .map((e, i) => ({ e, i }))
          .filter(({ e, i }) => 'changelogId' in e && o.twinMask[i % o.twinMask.length])
          .flatMap(({ e, i }) => {
            const blank: Record<string, unknown> = { ...e, id: `${e.id}-twin${i}` };
            for (const f of ['author', 'reviewer', 'closer', 'actor']) if (f in blank) blank[f] = null;
            return [{ ...e, id: `${e.id}-redelivered` } as EngineEvent, blank as unknown as EngineEvent];
          });
        const a = deriveState(scramble(events, o, twins), c, asOf);
        const b = deriveState(events, c, asOf);
        expect(strip(a)).toEqual(strip(b));
      }),
      RUNS,
    );
  });
});

describe('A2: redelivered duplicates with envelope IDs on either side of the original cannot change the end state', () => {
  const dupArb = fc.record({
    keys: fc.array(fc.integer(), { minLength: 140, maxLength: 140 }),
    mask: fc.array(fc.boolean(), { minLength: 70, maxLength: 70 }),
    mode: fc.array(fc.constantFrom('smaller', 'larger'), { minLength: 70, maxLength: 70 }),
  });
  const withDupes = (events: EngineEvent[], o: { keys: number[]; mask: boolean[]; mode: string[] }) => {
    const dupes = events
      .map((e, i) => ({ e, i }))
      .filter(({ e, i }) => 'changelogId' in e && o.mask[i % o.mask.length])
      .map(({ e, i }) => ({ ...e, id: o.mode[i % o.mode.length] === 'smaller' ? `0-${i}-${e.id}` : `~${i}-${e.id}` }) as EngineEvent);
    return [...events, ...dupes].map((e, i) => ({ e, k: o.keys[i % o.keys.length]! })).sort((a, b) => a.k - b.k).map((x) => x.e);
  };
  it('spread timestamps', () => {
    fc.assert(
      fc.property(scenarioArb, dupArb, ({ acts, tail }, o) => {
        const { events, last } = interpret(acts);
        const c = config();
        const asOf = last + tail * DAY;
        expect(strip(deriveState(withDupes(events, o), c, asOf))).toEqual(strip(deriveState(events, c, asOf)));
      }),
      RUNS,
    );
  });
  it('tied timestamps: an Approve, its close and any other events sharing a millisecond', () => {
    fc.assert(
      fc.property(scenarioArb, dupArb, ({ acts, tail }, o) => {
        const { events, last } = interpret(acts);
        const coarse = events.map((e) => ({ ...e, at: Math.floor(e.at / 60_000) * 60_000 })) as EngineEvent[];
        const c = config();
        const asOf = last + tail * DAY;
        expect(strip(deriveState(withDupes(coarse, o), c, asOf))).toEqual(strip(deriveState(coarse, c, asOf)));
      }),
      RUNS,
    );
  });
});

describe('A2: events that share a timestamp are ordered by stable ID, whatever the arrival order', () => {
  it('coarse timestamps (many ties) and shuffled delivery give an identical state', () => {
    fc.assert(
      fc.property(scenarioArb, fc.array(fc.integer(), { minLength: 150, maxLength: 150 }), ({ acts, tail }, keys) => {
        const { events, last } = interpret(acts);
        const coarse = events.map((e) => ({ ...e, at: Math.floor(e.at / 10_000) * 10_000 })) as EngineEvent[];
        const c = config();
        const asOf = last + tail * DAY;
        const shuffled = coarse.map((e, i) => ({ e, k: keys[i % keys.length]! })).sort((a, b) => a.k - b.k).map((x) => x.e);
        expect(deriveState(shuffled, c, asOf)).toEqual(deriveState(coarse, c, asOf));
      }),
      RUNS,
    );
  });
});

describe('A2: no rollback revives a grant', () => {
  it('after any run of declarations, including rollbacks to earlier version strings, no cell of that agent is Trusted unless granted after the last declaration', () => {
    const declArb = fc.array(pick(VERSIONS), { minLength: 1, maxLength: 6 });
    fc.assert(
      fc.property(scenarioArb, declArb, pick([KESTREL, HERON, WREN]), ({ acts, tail }, versions, agent) => {
        const { events, last } = interpret(acts);
        const b = new EventBuilder(last + DAY, 'LIVE', 'rb');
        for (const v of versions) b.declare(agent, v, NORA);
        const c = config();
        const st = deriveState([...events, ...b.events], c, b.now + tail * DAY);
        for (const cell of Object.values(st.cells)) {
          if (cell.agentId === agent) expect(cell.grant).toBeNull();
        }
        // every declaration made a fresh deployment, so no ID repeats
        const ids = st.deployments.filter((d) => d.agentId === agent).map((d) => d.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.length).toBe(1 + st.deployments.filter((d) => d.agentId === agent && d.seq > 1).length);
        expect(violations(normalizeEvents([...events, ...b.events]).events, st, c)).toEqual([]);
      }),
      RUNS,
    );
  });

  it('in any scenario, a live grant is never older than its agent\'s latest accepted declaration', () => {
    fc.assert(
      fc.property(scenarioArb, ({ acts, tail }) => {
        const { events, last } = interpret(acts);
        const c = config();
        const st = deriveState(events, c, last + tail * DAY);
        for (const cell of Object.values(st.cells)) {
          if (!cell.grant) continue;
          const dep = st.deployments.find((d) => d.id === cell.deploymentId)!;
          expect(cell.grant.at).toBeGreaterThanOrEqual(dep.declaredAt);
          expect(st.currentDeployments[cell.agentId]).toBe(cell.deploymentId);
        }
      }),
      RUNS,
    );
  });
});
