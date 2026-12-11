import type { CellState, Decision, DecisionFlags, State, Status } from '../types';
import { EventBuilder } from '../builder';
import { closeDecision } from '../decision';
import { deriveState } from '../state';
import { explain, cellLine } from '../explain';
import { Ledger, append, grant, newLedger } from '../ledger';
import { DEMO_COUNT_LABEL } from '../presets';
import { deploymentIdFor } from '../versions';
import { cellKey } from '../util';
import {
  AGENTS,
  GOLDEN_START,
  NAMES,
  PEOPLE,
  SEED_TICKETS,
  TYPES,
  demoConfig,
  seedHistoryEvents,
  seedTickets,
  type SeedTicket,
} from './seed';

// The golden path (spec section 7), run through the engine only. The UI and the offline
// preview render these snapshots; every number in them comes from engine state.

export interface DecisionRecord {
  issue: string;
  closer: string;
  pass: boolean;
  code: string;
  text: string;
  decisionRow: number;
}

export interface RosterRow {
  agentId: string;
  agentName: string;
  version: string;
  ticketTypeId: string;
  typeName: string;
  status: Status;
  streak: number;
  n: number;
  proposal: boolean;
  /** The fixed-template line for this cell, the same text every surface prints. */
  line: string;
}

export interface TimelinePoint {
  step: string;
  at: number;
  needsYou: number;
  reviewsNoLongerDone: number;
  kestrelVpn: Status;
  kestrelVpnStreak: number;
}

export interface Snapshot {
  step: string;
  label: string;
  /** Wall time of the snapshot, epoch ms UTC. */
  at: number;
  counters: { needsYou: number; reviewsNoLongerDone: number };
  countLabel: string;
  roster: RosterRow[];
  kestrelVpn: { status: Status; streak: number; n: number; proposal: boolean; line: string };
  /** Every decision made during this step, in order. */
  decisions: DecisionRecord[];
  /** The last decision of the step. */
  lastDecision: DecisionRecord | null;
  /** The decision the screen should show for this step (for example HELP-41 refused at step 1). */
  focusDecision: DecisionRecord | null;
  /** The ledger version a granter would pass to grant(). */
  ledgerVersion: number;
  /** Fixed-template lines from explain(). */
  lines: string[];
  /** Timeline of the counters up to and including this snapshot. */
  timeline: TimelinePoint[];
}

const T = {
  load: GOLDEN_START - 60_000,
  start: GOLDEN_START,
  earn: Date.UTC(2026, 11, 7, 8, 55, 0),
  grant: Date.UTC(2026, 11, 7, 8, 58, 0),
  shrink: Date.UTC(2026, 11, 7, 9, 0, 0),
  reopen: Date.UTC(2026, 11, 7, 9, 2, 0),
  refused: Date.UTC(2026, 11, 7, 9, 3, 0),
  payoff: Date.UTC(2026, 11, 7, 9, 7, 0),
  declare: Date.UTC(2026, 11, 8, 9, 0, 0), // "Tuesday, a second run"
};

const typeName = (id: string) => TYPES.find((t) => t.id === id)?.name ?? id;

/** The fresh Demo ledger of a sample project: the seed history, stamped as sample data. */
export function seedLedger(projectKey = 'HELP'): Ledger {
  return newLedger(seedHistoryEvents(projectKey), 'Demo');
}

class Session {
  readonly config: ReturnType<typeof demoConfig>;
  readonly b = new EventBuilder(T.load, 'DEMO', 'gp');
  ledger: Ledger;
  readonly project: string;
  readonly tickets: readonly SeedTicket[];
  private synced = 0;
  decisions: DecisionRecord[] = [];
  focus: DecisionRecord | null = null;
  timeline: TimelinePoint[] = [];

  constructor(projectKey = 'HELP', ledger?: Ledger) {
    this.project = projectKey;
    this.config = demoConfig(projectKey);
    this.tickets = projectKey === 'HELP' ? SEED_TICKETS : seedTickets(projectKey);
    this.ledger = ledger ?? seedLedger(projectKey);
  }

  /** Issue key of the seed ticket numbered `n` in this sample project. */
  k(n: number): string {
    return `${this.project}-${n}`;
  }

  /** Move builder events into the ledger (trust-affecting kinds bump its version). */
  flush(): void {
    const fresh = this.b.events.slice(this.synced);
    this.synced = this.b.events.length;
    if (fresh.length) this.ledger = append(this.ledger, ...fresh);
  }

  state(): State {
    this.flush();
    return deriveState(this.ledger.events, this.config, this.b.now);
  }

  private flags(st: State): DecisionFlags {
    const roster = st.roster.map((a) => a.id);
    return {
      preset: this.config.preset,
      storageReadable: true,
      roster,
      cachedRoster: roster,
      allowlist: [],
      paused: st.paused,
      lastReconcileAt: st.lastReconcileAt,
      currentDeployments: st.currentDeployments,
      sampleProjectKey: this.config.sampleProjectKey,
    };
  }

  /** Run the close decision for a close attempt; if it passes, write the close. */
  tryClose(issue: string, closerId: string): Decision {
    const st = this.state();
    const seed = this.tickets.find((t) => t.key === issue);
    const binding = st.bindings[issue] ?? null;
    const typeId = binding?.ticketTypeId ?? seed?.ticketTypeId ?? 'vpn';
    const isAgent = st.roster.some((a) => a.id === closerId);
    const d = closeDecision(
      { issue, ticketTypeId: typeId, ticketTypeName: typeName(typeId), doneToDone: false },
      binding,
      { accountId: closerId, displayName: NAMES[closerId] ?? closerId, accountType: isAgent ? 'app' : 'atlassian' },
      st.cells,
      st.grants,
      this.flags(st),
      this.b.now,
    );
    const rec: DecisionRecord = { issue, closer: closerId, pass: d.pass, code: d.code, text: d.text, decisionRow: d.decisionRow };
    this.decisions.push(rec);
    if (d.pass) this.b.close(issue, closerId, d.decisionRow);
    this.flush();
    return d;
  }

  /** The panel Approve, then the close it triggers, as the reviewer. */
  approve(issue: string, reviewer: string): Decision {
    this.b.approve(issue, reviewer);
    this.flush();
    return this.tryClose(issue, reviewer);
  }

  snapshot(step: string, label: string): Snapshot {
    const st = this.state();
    const roster: RosterRow[] = [];
    for (const agent of st.roster) {
      const dep = st.currentDeployments[agent.id] as string;
      const version = st.deployments.find((d) => d.id === dep)?.version ?? '';
      for (const t of TYPES) {
        const cell = st.cells[cellKey(agent.id, dep, t.id)] as CellState;
        roster.push({
          agentId: agent.id,
          agentName: agent.displayName,
          version,
          ticketTypeId: t.id,
          typeName: t.name,
          status: cell.status,
          streak: cell.streak,
          n: st.n,
          proposal: cell.proposal !== null,
          line: cellLine(cell, agent.displayName, t.name, st, NAMES, version),
        });
      }
    }
    const kv = roster.find((r) => r.agentId === AGENTS.kestrel && r.ticketTypeId === 'vpn') as RosterRow;
    const point: TimelinePoint = {
      step,
      at: this.b.now,
      needsYou: st.counters.needsYou,
      reviewsNoLongerDone: st.counters.reviewsNoLongerDone,
      kestrelVpn: kv.status,
      kestrelVpnStreak: kv.streak,
    };
    this.timeline = [...this.timeline, point];
    const decisions = this.decisions;
    this.decisions = [];
    const focus = this.focus;
    this.focus = null;
    return {
      step,
      label,
      at: this.b.now,
      counters: { ...st.counters },
      countLabel: DEMO_COUNT_LABEL,
      roster,
      kestrelVpn: { status: kv.status, streak: kv.streak, n: kv.n, proposal: kv.proposal, line: kv.line },
      decisions,
      lastDecision: decisions[decisions.length - 1] ?? null,
      focusDecision: focus ?? decisions[decisions.length - 1] ?? null,
      ledgerVersion: this.ledger.version,
      lines: explain(st, NAMES),
      timeline: [...this.timeline],
    };
  }

  // ---- the steps

  load(): Snapshot {
    return this.snapshot('load', 'Demo data loaded. Kestrel has not started.');
  }

  /** Step 1: "Kestrel: start work" binds 45 tickets, then Kestrel tries HELP-41 and is refused. */
  step1(): Snapshot {
    this.b.at(T.start);
    const works = this.tickets.filter((t) => t.kestrelWorks);
    for (const t of works) this.b.bind(t.key, AGENTS.kestrel, t.ticketTypeId, t.requesterId);
    for (const t of works) if (t.afterStart === 'READY_FOR_REVIEW') this.b.ready(t.key, AGENTS.kestrel);
    this.flush();
    this.tryClose(this.k(41), AGENTS.kestrel);
    this.focus = this.decisions[this.decisions.length - 1] ?? null;
    return this.snapshot('1', `Load: Kestrel starts work and is refused on ${this.k(41)}.`);
  }

  /** Step 2: the judge, as Maya, approves HELP-1 to HELP-3. */
  step2(): Snapshot {
    this.b.at(T.earn);
    for (const n of [1, 2, 3]) this.approve(this.k(n), PEOPLE.maya);
    return this.snapshot('2', 'Earn: three Approves held up, proposal.');
  }

  /** Step 3: Maya grants. The version is the one shown with the proposal. */
  step3(): Snapshot {
    this.flush();
    this.b.at(T.grant);
    const shown = this.ledger.version;
    const r = grant(
      this.ledger,
      shown,
      { id: 'gp-grant-kestrel-vpn', at: this.b.now, by: PEOPLE.maya, agentId: AGENTS.kestrel, deploymentId: deploymentIdFor(AGENTS.kestrel, 1), ticketTypeId: 'vpn', source: 'DEMO' },
      this.config,
    );
    if (!r.ok) throw new Error(`golden path: grant failed: ${r.message}`);
    this.ledger = r.ledger;
    this.b.advance(1000);
    return this.snapshot('3', 'Grant: Kestrel VPN is Trusted.');
  }

  /** Step 4: Kestrel retries HELP-41, then "Retry my queue". */
  step4(): Snapshot {
    this.b.at(T.shrink);
    this.tryClose(this.k(41), AGENTS.kestrel);
    this.focus = this.decisions[this.decisions.length - 1] ?? null;
    const st = this.state();
    const queue = this.tickets.filter(
      (t) => t.kestrelWorks && t.key !== this.k(41) && st.tickets[t.key]?.stage === 'READY_FOR_REVIEW',
    );
    for (const t of queue) this.tryClose(t.key, AGENTS.kestrel);
    const passed = this.decisions.filter((d) => d.pass).length; // computed, never typed in
    return this.snapshot('4', `Shrink: Kestrel retries and ${passed} closes pass.`);
  }

  /** Step 5: Leo, HELP-41's requester, reopens it at 9:02. */
  step5(): Snapshot {
    this.b.at(T.reopen);
    this.b.reopen(this.k(41), PEOPLE.leo);
    this.flush();
    return this.snapshot('5', 'Reopen: Kestrel VPN needs review again.');
  }

  /** Step 6: Kestrel's close of HELP-43 is refused, naming HELP-41; it moves HELP-43 to Ready for review. */
  step6(): Snapshot {
    this.b.at(T.refused);
    this.tryClose(this.k(43), AGENTS.kestrel);
    this.focus = this.decisions[this.decisions.length - 1] ?? null;
    this.b.ready(this.k(43), AGENTS.kestrel);
    this.flush();
    return this.snapshot('6', `Refused again: ${this.k(43)} goes to Ready for review.`);
  }

  /** Video payoff: Maya fixes HELP-41 by hand. A person's close passes and earns no credit. */
  payoff(): Snapshot {
    this.b.at(T.payoff);
    this.tryClose(this.k(41), PEOPLE.maya);
    return this.snapshot('payoff', `Payoff: Maya fixes ${this.k(41)} by hand.`);
  }

  /** J4: from step 4, Nora declares Kestrel v4; VPN and Software turn to Needs review in one update. */
  cascade(): Snapshot {
    this.b.at(T.declare);
    this.b.declare(AGENTS.kestrel, 'Model A v4', PEOPLE.nora);
    this.flush();
    return this.snapshot('j4', 'Cascade: an admin declared a new version of Kestrel.');
  }
}

export interface GoldenRun {
  /** load, 1 to 6 and the payoff. */
  steps: Snapshot[];
  /** J4, branched from step 4. */
  cascade: { before: Snapshot; after: Snapshot };
}

function runUntilStep4(projectKey: string, ledger?: Ledger): { s: Session; snaps: Snapshot[] } {
  const s = new Session(projectKey, ledger);
  const snaps = [s.load(), s.step1(), s.step2(), s.step3(), s.step4()];
  return { s, snaps };
}

/**
 * Run the whole golden path from a fresh seed. Deterministic: ten resets give identical runs.
 * `projectKey` remaps the sample project (the fixtures follow it). Returns the final ledger
 * too, so a caller can reset it and run again (A7).
 */
export function runGoldenPathWithLedger(projectKey = 'HELP', ledger?: Ledger): { run: GoldenRun; ledger: Ledger } {
  const { s, snaps } = runUntilStep4(projectKey, ledger);
  const before = snaps[4] as Snapshot;
  const steps = [...snaps, s.step5(), s.step6(), s.payoff()];
  // J4 branches from step 4 ("Reset first if needed"): replay to step 4 on a fresh session.
  const branch = runUntilStep4(projectKey);
  const after = branch.s.cascade();
  return { run: { steps, cascade: { before, after } }, ledger: s.ledger };
}

export function runGoldenPath(projectKey = 'HELP'): GoldenRun {
  return runGoldenPathWithLedger(projectKey).run;
}

export const goldenPath = {
  /** Snapshots for load, steps 1 to 6 and the payoff. */
  steps(projectKey = 'HELP'): Snapshot[] {
    return runGoldenPath(projectKey).steps;
  },
  /** The J4 cascade: the step 4 snapshot and the snapshot after the declaration. */
  cascade(projectKey = 'HELP'): { before: Snapshot; after: Snapshot } {
    return runGoldenPath(projectKey).cascade;
  },
  run: runGoldenPath,
};
