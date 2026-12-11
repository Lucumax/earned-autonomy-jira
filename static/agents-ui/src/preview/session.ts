// Local preview only. Re-runs the engine golden path with the engine's own exported pieces so
// the preview can also read the full engine State at every step (queue, tickets, evidence),
// which the engine's Snapshot does not carry. Snapshots themselves come from goldenPath.run();
// verifyAgainstSnapshots() fails loudly if this run ever drifts from them.

import type { LoggedDecision } from '../payload';
import {
  AGENTS,
  DEMO_COUNT_LABEL,
  EventBuilder,
  GOLDEN_START,
  NAMES,
  PEOPLE,
  SEED_TICKETS,
  TYPES,
  append,
  closeDecision,
  demoConfig,
  deploymentIdFor,
  deriveState,
  goldenPath,
  grant,
  newLedger,
  seedHistoryEvents,
  type Config,
  type Decision,
  type DecisionFlags,
  type Ledger,
  type Snapshot,
  type State,
} from '../../../../src/engine';

const T = {
  load: GOLDEN_START - 60_000,
  start: GOLDEN_START,
  earn: Date.UTC(2026, 11, 7, 8, 55, 0),
  grant: Date.UTC(2026, 11, 7, 8, 58, 0),
  shrink: Date.UTC(2026, 11, 7, 9, 0, 0),
  reopen: Date.UTC(2026, 11, 7, 9, 2, 0),
  refused: Date.UTC(2026, 11, 7, 9, 3, 0),
  payoff: Date.UTC(2026, 11, 7, 9, 7, 0),
  declare: Date.UTC(2026, 11, 8, 9, 0, 0),
};

export interface StepView {
  id: string;
  /** Short button text. */
  label: string;
  /** Tooltip. */
  title: string;
  snapshot: Snapshot;
  state: State;
  config: Config;
  ledgerVersion: number;
  /** Every close decision so far, oldest first. */
  decisions: LoggedDecision[];
}

const typeName = (id: string) => TYPES.find((t) => t.id === id)?.name ?? id;

class Run {
  readonly config = demoConfig();
  readonly b = new EventBuilder(T.load, 'DEMO', 'gp');
  ledger: Ledger = newLedger(seedHistoryEvents(), 'Demo');
  private synced = 0;
  log: LoggedDecision[] = [];
  stepId = 'load';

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
  tryClose(issue: string, closerId: string): Decision {
    const st = this.state();
    const seed = SEED_TICKETS.find((t) => t.key === issue);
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
    this.log.push({ issue, closer: closerId, pass: d.pass, code: d.code, text: d.text, decisionRow: d.decisionRow, at: this.b.now, step: this.stepId });
    if (d.pass) this.b.close(issue, closerId, d.decisionRow);
    this.flush();
    return d;
  }
  approve(issue: string, reviewer: string): void {
    this.b.approve(issue, reviewer);
    this.flush();
    this.tryClose(issue, reviewer);
  }
  view(id: string, label: string, title: string, snapshot: Snapshot): StepView {
    return {
      id,
      label,
      title,
      snapshot,
      state: this.state(),
      config: this.config,
      ledgerVersion: this.ledger.version,
      decisions: [...this.log],
    };
  }
}

function untilStep4(snaps: Snapshot[]): { r: Run; views: StepView[] } {
  const r = new Run();
  const views: StepView[] = [];
  const snap = (i: number) => snaps[i] as Snapshot;
  views.push(r.view('load', 'Load', 'Demo data loaded', snap(0)));

  r.stepId = '1';
  r.b.at(T.start);
  const works = SEED_TICKETS.filter((t) => t.kestrelWorks);
  for (const t of works) r.b.bind(t.key, AGENTS.kestrel, t.ticketTypeId, t.requesterId);
  for (const t of works) if (t.afterStart === 'READY_FOR_REVIEW') r.b.ready(t.key, AGENTS.kestrel);
  r.flush();
  r.tryClose('HELP-41', AGENTS.kestrel);
  views.push(r.view('1', '1', 'Load: Kestrel starts work and is refused on HELP-41', snap(1)));

  r.stepId = '2';
  r.b.at(T.earn);
  for (const k of ['HELP-1', 'HELP-2', 'HELP-3']) r.approve(k, PEOPLE.maya);
  views.push(r.view('2', '2', 'Earn: three Approves, proposal', snap(2)));

  r.flush();
  r.stepId = '3';
  r.b.at(T.grant);
  const res = grant(
    r.ledger,
    r.ledger.version,
    { id: 'gp-grant-kestrel-vpn', at: r.b.now, by: PEOPLE.maya, agentId: AGENTS.kestrel, deploymentId: deploymentIdFor(AGENTS.kestrel, 1), ticketTypeId: 'vpn', source: 'DEMO' },
    r.config,
  );
  if (!res.ok) throw new Error(`preview: grant failed: ${res.message}`);
  r.ledger = res.ledger;
  r.b.advance(1000);
  views.push(r.view('3', '3', 'Grant: Kestrel VPN is Trusted', snap(3)));

  r.stepId = '4';
  r.b.at(T.shrink);
  r.tryClose('HELP-41', AGENTS.kestrel);
  const st = r.state();
  const queue = SEED_TICKETS.filter((t) => t.kestrelWorks && t.key !== 'HELP-41' && st.tickets[t.key]?.stage === 'READY_FOR_REVIEW');
  for (const t of queue) r.tryClose(t.key, AGENTS.kestrel);
  views.push(r.view('4', '4', 'Shrink: Kestrel retries, 32 closes pass', snap(4)));
  return { r, views };
}

export function buildStepViews(): { views: StepView[]; cascadeView: StepView } {
  const run = goldenPath.run();
  const snaps = run.steps;
  const { r, views } = untilStep4(snaps);

  r.stepId = '5';
  r.b.at(T.reopen);
  r.b.reopen('HELP-41', PEOPLE.leo);
  r.flush();
  views.push(r.view('5', '5', 'Reopen: Leo reopens HELP-41', snaps[5] as Snapshot));

  r.stepId = '6';
  r.b.at(T.refused);
  r.tryClose('HELP-43', AGENTS.kestrel);
  r.b.ready('HELP-43', AGENTS.kestrel);
  r.flush();
  views.push(r.view('6', '6', 'Refused again: HELP-43', snaps[6] as Snapshot));

  r.stepId = 'payoff';
  r.b.at(T.payoff);
  r.tryClose('HELP-41', PEOPLE.maya);
  views.push(r.view('payoff', 'Payoff', 'Payoff: Maya fixes HELP-41 by hand', snaps[7] as Snapshot));

  const branch = untilStep4(snaps);
  branch.r.b.at(T.declare);
  branch.r.b.declare(AGENTS.kestrel, 'Model A v4', PEOPLE.nora);
  branch.r.flush();
  const cascadeView = branch.r.view('j4', 'J4 cascade', 'J4: an admin declared Kestrel v4, from step 4', run.cascade.after);

  verifyAgainstSnapshots([...views, cascadeView]);
  return { views, cascadeView };
}

/** The preview's State must agree with the engine's Snapshot at every step. Throws if not. */
export function verifyAgainstSnapshots(views: StepView[]): void {
  for (const v of views) {
    const s = v.snapshot;
    const st = v.state;
    const bad: string[] = [];
    if (st.counters.needsYou !== s.counters.needsYou) bad.push(`needsYou ${st.counters.needsYou} vs ${s.counters.needsYou}`);
    if (st.counters.reviewsNoLongerDone !== s.counters.reviewsNoLongerDone) bad.push('reviewsNoLongerDone');
    if (v.ledgerVersion !== s.ledgerVersion) bad.push(`ledgerVersion ${v.ledgerVersion} vs ${s.ledgerVersion}`);
    if (st.asOf !== s.at) bad.push('asOf');
    if (bad.length) throw new Error(`preview drifted from engine golden path at step ${v.id}: ${bad.join(', ')}`);
  }
}

export { DEMO_COUNT_LABEL };
