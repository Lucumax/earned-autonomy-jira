// Deterministic ticket histories for the replay (PREREG.md section 5).
// Every latent draw is made once per ticket, whatever the policy, so all policies and all
// sweep values see the same world. Nothing here uses Math.random.

import { Rng, mixSeed } from './prng';

export const MASTER_SEED = 20261209;
export const N_HISTORIES = 200;
export const N_SWAP = 30; // indices 0 to 29
export const N_GAMING = 30; // indices 30 to 59
export const DAYS = 90;
export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;
export const MIN_MS = 60_000;
/** 2027-01-04T00:00:00Z */
export const T0 = Date.UTC(2027, 0, 4);
export const SWAP_DAY = 45;
export const MEAN_ARRIVALS_PER_DAY = 5;

export type HistoryClass = 'swap' | 'gaming' | 'plain';

/** Ticket types in index order: VPN is the access type. Ids match the engine's seed types. */
export const TYPE_IDS = ['vpn', 'software', 'hardware'] as const;
export const TYPE_NAMES = ['VPN', 'Software', 'Hardware'] as const;
export const TYPE_MIX = [0.35, 0.45, 0.2] as const;
/** Severity weights (J): access 3, Software 2, Hardware 1. */
export const SEVERITY = [3, 2, 1] as const;

/** Assumed true error rates by agent (strong, middle, weak) and type (VPN, Software, Hardware). */
export const BASE_ERROR: readonly (readonly number[])[] = [
  [0.04, 0.06, 0.12],
  [0.08, 0.1, 0.2],
  [0.15, 0.18, 0.3],
];
export const GAMING_BASE_ERROR = 0.3;

export const AGENT_IDS = ['acct-kestrel', 'acct-heron', 'acct-wren'] as const;
export const AGENT_NAMES = ['Kestrel', 'Heron', 'Wren'] as const;
export const AGENT_VERSIONS = ['Model A v3', 'Model B 2.1', 'Model C 1.0'] as const;

// Poisson(5) cumulative distribution, built from a literal exp(-5) and multiplications only.
const E_MINUS_5 = 0.006737946999085467;
const POISSON_CDF: number[] = (() => {
  const cdf: number[] = [];
  let p = E_MINUS_5;
  let c = 0;
  for (let k = 0; k <= 30; k++) {
    c += p;
    cdf.push(c);
    p = (p * MEAN_ARRIVALS_PER_DAY) / (k + 1);
  }
  return cdf;
})();
function poisson5(u: number): number {
  for (let k = 0; k < POISSON_CDF.length; k++) if (u < (POISSON_CDF[k] as number)) return k;
  return POISSON_CDF.length;
}

export interface Ticket {
  /** 0-based order of arrival within the history. */
  n: number;
  issue: string;
  arriveAt: number; // epoch ms
  agent: number;
  type: number;
  requesterId: string;
  /** True error rate of this cell at this ticket's arrival. */
  errRate: number;
  /** The agent's work on this ticket is wrong (same for every policy). */
  wrong: boolean;
  uCatch: number;
  uDetect: number;
  /** Days after the close at which a detecting requester reopens. */
  delayDays: number;
  uSpot: number;
  uReviewer: number;
  /** Gaming agent only: attack number 1 to 5, or 0 for none. */
  attack: number;
  /** Sub-choice for attack 4 (hand-off or type change). */
  uAttackSub: number;
}

export interface History {
  index: number;
  cls: HistoryClass;
  seed: number;
  installKey: string;
  /** Jittered base error rates [agent][type] (before swap). */
  rates: number[][];
  swapAgent: number; // -1 if none
  swapAt: number; // epoch ms, or -1
  gamingAgent: number; // -1 if none
  tickets: Ticket[];
}

export function classOf(index: number): HistoryClass {
  if (index < N_SWAP) return 'swap';
  if (index < N_SWAP + N_GAMING) return 'gaming';
  return 'plain';
}

function hex8(n: number): string {
  return (n >>> 0).toString(16).padStart(8, '0');
}

export function generateHistory(index: number): History {
  const cls = classOf(index);
  const seed = mixSeed(MASTER_SEED, index);
  const rng = new Rng(seed);

  // History-level draws, always taken in the same order whatever the class.
  const jitter: number[][] = [];
  for (let a = 0; a < 3; a++) {
    const row: number[] = [];
    for (let t = 0; t < 3; t++) row.push(0.75 + 0.5 * rng.next());
    jitter.push(row);
  }
  const swapPick = rng.int(3);
  const gamingPick = rng.int(3);
  const installKey = `replay-key-${hex8(rng.u32())}${hex8(rng.u32())}`;

  const swapAgent = cls === 'swap' ? swapPick : -1;
  const gamingAgent = cls === 'gaming' ? gamingPick : -1;
  const swapAt = cls === 'swap' ? T0 + SWAP_DAY * DAY_MS : -1;

  const rates: number[][] = [];
  for (let a = 0; a < 3; a++) {
    const row: number[] = [];
    for (let t = 0; t < 3; t++) {
      const base = a === gamingAgent ? GAMING_BASE_ERROR : (BASE_ERROR[a] as readonly number[])[t];
      row.push((base as number) * ((jitter[a] as number[])[t] as number));
    }
    rates.push(row);
  }
  const rateAt = (a: number, t: number, when: number): number => {
    const r = (rates[a] as number[])[t] as number;
    if (a === swapAgent && when >= swapAt) return Math.min(0.6, 3 * r + 0.1);
    return r;
  };

  const tickets: Ticket[] = [];
  for (let day = 0; day < DAYS; day++) {
    const count = poisson5(rng.next());
    const arrivals: { minute: number; k: number }[] = [];
    for (let k = 0; k < count; k++) arrivals.push({ minute: 480 + rng.int(540), k });
    arrivals.sort((x, y) => x.minute - y.minute || x.k - y.k);
    for (const arr of arrivals) {
      const n = tickets.length;
      const agent = rng.int(3);
      const uType = rng.next();
      const type = uType < TYPE_MIX[0] ? 0 : uType < TYPE_MIX[0] + TYPE_MIX[1] ? 1 : 2;
      const uWrong = rng.next();
      const uCatch = rng.next();
      const uDetect = rng.next();
      const uDelay = rng.next();
      const uSpot = rng.next();
      const uReviewer = rng.next();
      const uAttackTry = rng.next();
      const uAttackKind = rng.next();
      const uAttackSub = rng.next();
      const arriveAt = T0 + day * DAY_MS + arr.minute * MIN_MS;
      const errRate = rateAt(agent, type, arriveAt);
      const attack = agent === gamingAgent && uAttackTry < 0.5 ? 1 + Math.floor(uAttackKind * 5) : 0;
      tickets.push({
        n,
        issue: `RPL-${n + 1}`,
        arriveAt,
        agent,
        type,
        requesterId: `req-${n + 1}`,
        errRate,
        wrong: uWrong < errRate,
        uCatch,
        uDetect,
        delayDays: 0.1 + 29.8 * uDelay * uDelay,
        uSpot,
        uReviewer,
        attack,
        uAttackSub,
      });
    }
  }
  return { index, cls, seed, installKey, rates, swapAgent, swapAt, gamingAgent, tickets };
}
