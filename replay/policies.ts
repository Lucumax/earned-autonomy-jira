// The four policies (PREREG.md section 4). All four read the same latent draws of a History.
// The ladder is the real engine, run by ladder.ts. The three baselines need no engine.

import { SEVERITY, type History } from './generator';
import { runLadder, type Agg, type LadderOut, type Variant } from './ladder';

export type PolicyName = 'noGate' | 'reviewAll' | 'random' | 'ladder';
export const POLICY_NAMES: readonly PolicyName[] = ['noGate', 'reviewAll', 'random', 'ladder'];

function tally(h: History, leaked: (i: number) => boolean, reviews: (i: number) => boolean): Agg {
  const agg: Agg = { W: 0, N: 0, R: 0, T: h.tickets.length };
  for (let i = 0; i < h.tickets.length; i++) {
    const t = h.tickets[i]!;
    if (reviews(i)) agg.R += 1;
    if (leaked(i)) {
      agg.W += SEVERITY[t.type] as number;
      agg.N += 1;
    }
  }
  return agg;
}

/** No gate: the agent closes everything; every wrong ticket reaches a requester. */
export function noGate(h: History): Agg {
  return tally(h, (i) => h.tickets[i]!.wrong, () => false);
}

/** Review everything: a wrong ticket reaches a requester only if the reviewer misses it. */
export function reviewAll(h: History, pReview: number): Agg {
  return tally(h, (i) => h.tickets[i]!.wrong && !(h.tickets[i]!.uCatch < pReview), () => true);
}

/** Random spot check: each ticket is reviewed with probability `rate`, whatever the agent, type or history. */
export function randomSpot(h: History, pReview: number, rate: number): Agg {
  const reviewed = (i: number) => h.tickets[i]!.uSpot < rate;
  return tally(h, (i) => h.tickets[i]!.wrong && !(reviewed(i) && h.tickets[i]!.uCatch < pReview), reviewed);
}

export interface AllPolicies {
  noGate: Agg;
  reviewAll: Agg;
  random: Agg;
  ladder: Agg;
  rate: number;
  ladderOut: LadderOut;
}

/** All four policies on one history at one (pDetect, pReview). The random rate is the ladder's reviews over closes. */
export function runAll(h: History, pDetect: number, pReview: number, variant: Variant = 'prereg'): AllPolicies {
  const ladderOut = runLadder(h, pDetect, pReview, true, variant);
  const rate = ladderOut.agg.R / ladderOut.agg.T;
  return {
    noGate: noGate(h),
    reviewAll: reviewAll(h, pReview),
    random: randomSpot(h, pReview, rate),
    ladder: ladderOut.agg,
    rate,
    ladderOut,
  };
}
