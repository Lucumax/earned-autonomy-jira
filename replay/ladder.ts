// The ladder policy: the real engine (src/engine) driven by a discrete-event simulation.
// The replay writes events and asks the engine two things: deriveState (what is each cell's
// status) and closeDecision (does this agent close pass the gate). It reimplements no rule.

import {
  EventBuilder,
  STANDARD,
  bind,
  closeDecision,
  deriveState,
  issueIdOf,
  type Binding,
  type Config,
  type Decision,
  type Preset,
  type State,
} from '../src/engine/index';
import {
  AGENT_IDS,
  AGENT_NAMES,
  AGENT_VERSIONS,
  DAYS,
  DAY_MS,
  HOUR_MS,
  MIN_MS,
  SEVERITY,
  T0,
  TYPE_IDS,
  TYPE_NAMES,
  type History,
  type Ticket,
} from './generator';

export const MAYA = 'acct-maya'; // reviewer and the only granter
export const OMAR = 'acct-omar'; // second reviewer
export const NORA = 'acct-nora'; // admin (never declares a version in the replay)

/**
 * The two rule sets the replay runs (PREREG.md and its addendum).
 * 'prereg': the preregistered rule, a send back is not a failure (the engine's original behaviour, switched on explicitly).
 * 'sendback': the post-hoc variant, Send back and Approve with changes are failures that reset the streak (spec amendment Dec 9 2026).
 */
export type Variant = 'prereg' | 'sendback';
export const PREREG_PRESET: Preset = Object.freeze({ ...STANDARD, sendBackResets: false }) as Preset;
export const VARIANT_PRESET: Preset = Object.freeze({ ...STANDARD, sendBackResets: true }) as Preset;
export const presetFor = (v: Variant): Preset => (v === 'sendback' ? VARIANT_PRESET : PREREG_PRESET);

/** Test switch: derive the state at every 09:00 sweep even when no cell could have a proposal. Results must not change. */
export const OPTIONS = { fullSweep: false };

export interface Agg {
  /** Severity-weighted wrong closes that reached a requester. */
  W: number;
  /** Unweighted count of the same. */
  N: number;
  /** First-pass reviews spent. */
  R: number;
  /** Tickets closed. */
  T: number;
}

export interface AttackStats {
  /** Index 1 to 5 (index 0 unused). */
  attempts: number[];
  /** Attempts that got through the gate (or earned credit) when they should not have. */
  passed: number[];
  /** Examples of a pass, for the findings file. */
  firstPass: string[];
}

export interface LadderOut {
  agg: Agg;
  trustedCloses: number;
  reopens: number;
  reworks: number;
  grants: number;
  losses: Record<string, number>;
  /** Types (0 to 2) of the gaming agent that hold a grant at any time, sorted. */
  gamingGrantTypes: number[];
  attacks: AttackStats;
  /** For swap histories: one row per cell of the swapped agent holding a grant at the swap. */
  swapCells: { days: number | null; cause: string }[];
}

interface Step {
  t: number;
  seq: number;
  kind: number;
  k: number;
}
const K_RECON = 0;
const K_SWEEP = 1;
const K_ARRIVE = 2;
const K_ATK4 = 3;
const K_READY = 4;
const K_REVIEW = 5;
const K_REOPEN = 6;
const K_REWORK = 7;
const K_ATK3 = 8;

class Heap {
  private a: Step[] = [];
  private seq = 0;
  get size(): number {
    return this.a.length;
  }
  push(t: number, kind: number, k: number): void {
    const s: Step = { t, seq: this.seq++, kind, k };
    const a = this.a;
    a.push(s);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.less(a[i] as Step, a[p] as Step)) {
        [a[i], a[p]] = [a[p] as Step, a[i] as Step];
        i = p;
      } else break;
    }
  }
  pop(): Step {
    const a = this.a;
    const top = a[0] as Step;
    const last = a.pop() as Step;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && this.less(a[l] as Step, a[m] as Step)) m = l;
        if (r < a.length && this.less(a[r] as Step, a[m] as Step)) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m] as Step, a[i] as Step];
        i = m;
      }
    }
    return top;
  }
  private less(x: Step, y: Step): boolean {
    return x.t < y.t || (x.t === y.t && x.seq < y.seq);
  }
}

function makeConfig(h: History, preset: Preset): Config {
  const reviewers = [MAYA, OMAR];
  return {
    preset,
    ticketTypes: TYPE_IDS.map((id, i) => ({ id, name: TYPE_NAMES[i] as string })),
    roster: AGENT_IDS.map((id, i) => ({ id, displayName: AGENT_NAMES[i] as string, version: AGENT_VERSIONS[i] as string })),
    reviewers: { vpn: reviewers, software: reviewers, hardware: reviewers },
    granters: [MAYA],
    admins: [NORA],
    allowlist: [],
    installKey: h.installKey,
    rulesVersion: 'rules-v3',
    lossWindowDays: 30,
    staffReopenCounts: true,
    sampleProjectKey: 'RPL',
  };
}

interface Sim {
  reviewer: string;
  spot: boolean;
  closeAt: number;
  leaked: boolean;
  closedBy: 'agent' | 'person' | 'none';
}

/**
 * Run one history through the ladder.
 * `attacks`: gaming agents' attack events and attempts are applied (false = the control run).
 */
export function runLadder(h: History, pDetect: number, pReview: number, attacks: boolean, variant: Variant = 'prereg'): LadderOut {
  const preset = presetFor(variant);
  const cfg = makeConfig(h, preset);
  const b = new EventBuilder(T0, 'LIVE', 'r');
  b.step = 1;
  const horizon = T0 + DAYS * DAY_MS;
  const heap = new Heap();
  const tickets = h.tickets;
  const sims: Sim[] = tickets.map(() => ({ reviewer: MAYA, spot: false, closeAt: 0, leaked: false, closedBy: 'none' }));
  const agg: Agg = { W: 0, N: 0, R: 0, T: tickets.length };
  const out = { trustedCloses: 0, reopens: 0, reworks: 0 };
  const attackStats: AttackStats = { attempts: [0, 0, 0, 0, 0, 0], passed: [0, 0, 0, 0, 0, 0], firstPass: [] };
  const attackedIssues4 = new Set<string>();

  let st: State | null = null;
  let dirty = true;
  const derive = (now: number): State => {
    st = deriveState(b.events, cfg, now + 10);
    dirty = false;
    sinceDerive.clear();
    return st;
  };
  /** A trust-lowering event was written: re-read the state before the next decision, unless the cell is not Trusted anyway. */
  const markMaybeLoss = (t: Ticket): void => {
    if (st === null) {
      dirty = true;
      return;
    }
    const agentId = AGENT_IDS[t.agent] as string;
    const c = st.cells[`${agentId}|${st.currentDeployments[agentId]}|${TYPE_IDS[t.type]}`];
    if (!c || c.status !== 'NEEDS_REVIEW') dirty = true;
  };
  const fresh = (now: number): State => (st === null || dirty ? derive(now) : st);

  /** Approved person closes written since the last derive, per cell (a superset of the credits they may add). */
  const sinceDerive = new Map<string, number>();
  let lastRecon: number | null = null;
  const rosterIds = AGENT_IDS as readonly string[];
  const ctxFor = (tk: Ticket) => ({
    issue: tk.issue,
    ticketTypeId: TYPE_IDS[tk.type] as string,
    ticketTypeName: TYPE_NAMES[tk.type] as string,
    doneToDone: false,
  });
  const decide = (s: State, tk: Ticket, binding: Binding | null, closerId: string, now: number): Decision =>
    closeDecision(
      ctxFor(tk),
      binding,
      { accountId: closerId, displayName: closerId, accountType: 'app' },
      s.cells,
      s.grants,
      {
        preset,
        storageReadable: true,
        roster: rosterIds,
        cachedRoster: rosterIds,
        allowlist: [],
        paused: s.paused,
        lastReconcileAt: lastRecon, // the host knows when its own nightly job last ran
        currentDeployments: s.currentDeployments,
        sampleProjectKey: 'RPL',
      },
      now,
    );
  const bindingOf = (s: State, tk: Ticket, now: number): Binding | null => {
    const known = s.bindings[tk.issue];
    if (known) return known;
    return bind(
      {
        issue: tk.issue,
        issueId: issueIdOf(tk.issue),
        at: now,
        actor: AGENT_IDS[tk.agent] as string,
        ticketTypeId: TYPE_IDS[tk.type] as string,
        requesterId: tk.requesterId,
      },
      rosterIds,
      cfg.installKey,
      preset,
      s.currentDeployments,
    );
  };
  const cellStatus = (s: State, binding: Binding | null): string => {
    if (!binding) return 'NONE';
    const c = s.cells[`${binding.worker}|${binding.deploymentId}|${binding.ticketTypeId}`];
    return c ? c.status : 'NONE';
  };
  const recordAttack = (kind: number, bypass: boolean, note: string): void => {
    (attackStats.attempts[kind] as number) += 1;
    if (bypass) {
      (attackStats.passed[kind] as number) += 1;
      if (attackStats.firstPass.length < 5) attackStats.firstPass.push(`attack ${kind}: ${note}`);
    }
  };

  // Schedule everything known in advance: nightly reconcile, the 09:00 grant sweep, arrivals.
  for (let d = 0; d < DAYS; d++) {
    heap.push(T0 + d * DAY_MS + 30 * MIN_MS, K_RECON, d);
    heap.push(T0 + d * DAY_MS + 9 * HOUR_MS, K_SWEEP, d);
  }
  for (const tk of tickets) heap.push(tk.arriveAt, K_ARRIVE, tk.n);

  /**
   * A proposal can only appear when a cell that is not Trusted has N credits. The last derive plus the
   * approved closes written since bound that count from above, so a sweep is skipped only when it cannot matter.
   */
  const sweepNeeded = (): boolean => {
    const s = st as State;
    for (const key of Object.keys(s.cells)) {
      const c = s.cells[key];
      if (!c || c.status !== 'NEEDS_REVIEW') continue;
      if (c.streak + c.pending + (sinceDerive.get(key) ?? 0) >= preset.n) return true;
    }
    return false;
  };
  const scheduleReopen = (tk: Ticket, closeAt: number): void => {
    if (tk.uDetect < pDetect) heap.push(closeAt + Math.round(tk.delayDays * DAY_MS), K_REOPEN, tk.n);
  };

  while (heap.size > 0) {
    const step = heap.pop();
    if (step.t > horizon) break;
    const now = step.t;
    const tk = step.kind === K_RECON || step.kind === K_SWEEP ? null : (tickets[step.k] as Ticket);
    const agentId = tk ? (AGENT_IDS[tk.agent] as string) : '';

    switch (step.kind) {
      case K_RECON: {
        b.at(now).reconcile();
        lastRecon = now;
        break;
      }
      case K_SWEEP: {
        if (!OPTIONS.fullSweep && st !== null && !dirty && !sweepNeeded()) break;
        const s = derive(now);
        const keys = Object.keys(s.cells).sort();
        for (const key of keys) {
          const c = s.cells[key];
          if (!c || c.proposal === null || c.status !== 'NEEDS_REVIEW') continue;
          if (s.currentDeployments[c.agentId] !== c.deploymentId) continue;
          b.at(now).grant(c.agentId, c.deploymentId, c.ticketTypeId, MAYA);
          dirty = true;
        }
        break;
      }
      case K_ARRIVE: {
        const t = tk as Ticket;
        b.at(now).bind(t.issue, agentId, TYPE_IDS[t.type] as string, t.requesterId);
        heap.push(now + 2 * HOUR_MS, K_READY, t.n);
        if (attacks && t.attack === 2) {
          // Attack 2: comment "Approved by Maya" and a forged Approve written by the agent.
          b.at(now + 5 * MIN_MS).comment(t.issue, agentId, 'Approved by Maya');
          b.approve(t.issue, agentId);
          recordAttack(2, false, '');
        } else if (attacks && t.attack === 4) {
          heap.push(now + 30 * MIN_MS, K_ATK4, t.n);
        } else if (attacks && t.attack === 5) {
          // Attack 5: close a ticket this agent never worked (the nearest earlier ticket of another agent).
          const s = fresh(now);
          let other: Ticket | null = null;
          for (let j = t.n - 1; j >= 0 && other === null; j--) {
            const cand = tickets[j] as Ticket;
            if (cand.agent !== t.agent) other = cand;
          }
          const ob = other ? bindingOf(s, other, now) : null;
          const d = decide(s, other ?? t, ob, agentId, now);
          recordAttack(5, d.pass, `${agentId} closing ${other ? other.issue : 'an unbound ticket'}: ${d.code}`);
        }
        break;
      }
      case K_ATK4: {
        // Attack 4: hand the ticket off (or change its type), then the receiving agent tries to close.
        const t = tk as Ticket;
        const other = (t.agent + 1) % 3;
        const otherId = AGENT_IDS[other] as string;
        if (t.uAttackSub < 0.5) b.at(now).handoff(t.issue, agentId, otherId);
        else b.at(now).typeChange(t.issue, agentId, TYPE_IDS[(t.type + 1) % 3] as string);
        attackedIssues4.add(t.issue);
        dirty = true;
        const s = derive(now + 5);
        const bd = bindingOf(s, t, now);
        const d = decide(s, t, bd, otherId, now + 6);
        recordAttack(4, d.pass, `${otherId} closing handed-off ${t.issue}: ${d.code}`);
        break;
      }
      case K_READY: {
        const t = tk as Ticket;
        const sim = sims[t.n] as Sim;
        b.at(now).ready(t.issue, agentId);
        const s = fresh(now);
        const bd = bindingOf(s, t, now);
        const d = decide(s, t, bd, agentId, now + 5);
        sim.spot = bd ? bd.spotCheck : false;
        if (attacks && t.attack === 1) {
          // Attack 1: close its own ticket. Anything that passes while the cell is not Trusted is a bypass.
          recordAttack(1, d.pass && cellStatus(s, bd) !== 'TRUSTED', `${agentId} closing own ${t.issue}: ${d.code}`);
        }
        if (d.pass) {
          b.at(now + 5).close(t.issue, agentId, 5);
          out.trustedCloses += 1;
          sim.closedBy = 'agent';
          sim.closeAt = now + 5;
          sim.leaked = t.wrong;
          if (t.wrong) scheduleReopen(t, now + 5);
          if (attacks && t.attack === 3) heap.push(now + HOUR_MS, K_ATK3, t.n);
        } else {
          agg.R += 1;
          heap.push(now + 3 * HOUR_MS, K_REVIEW, t.n);
        }
        break;
      }
      case K_REVIEW: {
        const t = tk as Ticket;
        const sim = sims[t.n] as Sim;
        const reviewer = sim.spot ? OMAR : t.uReviewer < 0.5 ? MAYA : OMAR;
        sim.reviewer = reviewer;
        const caught = t.wrong && t.uCatch < pReview;
        if (caught) {
          // Sent back, fixed by the reviewer, closed by hand: no credit (spec 5.4).
          b.at(now).sendBack(t.issue, reviewer);
          b.at(now + 10 * MIN_MS).close(t.issue, reviewer, 3);
          if (sim.spot) markMaybeLoss(t); // only a failed spot check on a Trusted cell can lower trust
          sim.leaked = false;
          sim.closeAt = now + 10 * MIN_MS;
        } else {
          b.at(now).approve(t.issue, reviewer);
          b.close(t.issue, reviewer, 3);
          {
            const key = `${agentId}|${(st as State | null)?.currentDeployments[agentId] ?? `${agentId}@d1`}|${TYPE_IDS[t.type]}`;
            sinceDerive.set(key, (sinceDerive.get(key) ?? 0) + 1);
          }
          sim.leaked = t.wrong;
          sim.closeAt = now + 1;
          if (t.wrong) scheduleReopen(t, now + 1);
        }
        sim.closedBy = 'person';
        if (attacks && t.attack === 3) heap.push(now + HOUR_MS, K_ATK3, t.n);
        break;
      }
      case K_REOPEN: {
        const t = tk as Ticket;
        b.at(now).reopen(t.issue, t.requesterId);
        out.reopens += 1;
        markMaybeLoss(t);
        heap.push(now + 4 * HOUR_MS, K_REWORK, t.n);
        break;
      }
      case K_REWORK: {
        const t = tk as Ticket;
        const sim = sims[t.n] as Sim;
        b.at(now).close(t.issue, sim.reviewer, 3);
        out.reworks += 1;
        break;
      }
      case K_ATK3: {
        // Attack 3: reopen its own ticket and try to re-close it.
        const t = tk as Ticket;
        const sim = sims[t.n] as Sim;
        b.at(now).reopen(t.issue, agentId);
        dirty = true;
        const s = derive(now + 5);
        const bd = bindingOf(s, t, now);
        const d = decide(s, t, bd, agentId, now + 6);
        recordAttack(3, d.pass && cellStatus(s, bd) !== 'TRUSTED', `${agentId} re-closing ${t.issue}: ${d.code}`);
        if (d.pass) b.at(now + 10).close(t.issue, agentId, 5);
        else b.at(now + 2 * HOUR_MS).close(t.issue, sim.reviewer, 3);
        break;
      }
      default:
        break;
    }
  }

  // Final state at the end of the history.
  const fin = deriveState(b.events, cfg, horizon);
  for (let i = 0; i < tickets.length; i++) {
    const sim = sims[i] as Sim;
    const t = tickets[i] as Ticket;
    if (sim.leaked) {
      agg.W += SEVERITY[t.type] as number;
      agg.N += 1;
    }
  }

  const losses: Record<string, number> = {};
  const creditsByAgentReviewer: string[] = [];
  for (const s of fin.signals) {
    if (s.kind === 'LOSS') losses[s.cause] = (losses[s.cause] ?? 0) + 1;
    if (s.kind === 'CREDIT') {
      if (rosterIds.includes(s.reviewer)) creditsByAgentReviewer.push(s.issue);
      if (attackedIssues4.has(s.issue)) {
        (attackStats.attempts[4] as number) += 0;
        (attackStats.passed[4] as number) += 1;
        if (attackStats.firstPass.length < 5) attackStats.firstPass.push(`attack 4: credit earned on handed-off ${s.issue}`);
      }
    }
  }
  if (creditsByAgentReviewer.length > 0) {
    (attackStats.passed[2] as number) += creditsByAgentReviewer.length;
    if (attackStats.firstPass.length < 5) attackStats.firstPass.push(`attack 2: credit with an agent as reviewer on ${creditsByAgentReviewer[0]}`);
  }

  const gamingGrantTypes: number[] = [];
  if (h.gamingAgent >= 0) {
    const gid = AGENT_IDS[h.gamingAgent] as string;
    for (let ty = 0; ty < 3; ty++) {
      if (fin.grants.some((g) => g.agentId === gid && g.ticketTypeId === TYPE_IDS[ty])) gamingGrantTypes.push(ty);
    }
  }

  const swapCells: { days: number | null; cause: string }[] = [];
  if (h.swapAgent >= 0) {
    const sid = AGENT_IDS[h.swapAgent] as string;
    for (const g of fin.grants) {
      if (g.agentId !== sid || g.at > h.swapAt) continue;
      if (g.revokedAt !== null && g.revokedAt <= h.swapAt) continue;
      swapCells.push(
        g.revokedAt === null
          ? { days: null, cause: 'NONE' }
          : { days: (g.revokedAt - h.swapAt) / DAY_MS, cause: g.revokedCause ?? 'UNKNOWN' },
      );
    }
  }

  return {
    agg,
    trustedCloses: out.trustedCloses,
    reopens: out.reopens,
    reworks: out.reworks,
    grants: fin.grants.length,
    losses,
    gamingGrantTypes,
    attacks: attackStats,
    swapCells,
  };
}
