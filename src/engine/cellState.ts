import type {
  CellState,
  CreditSignal,
  EvidenceRow,
  Grant,
  LossCause,
  Preset,
  Reason,
  PauseLog,
  Signal,
} from './types';
import { HOUR_MS, cellKey, splitCellKey } from './util';

export interface CellContext {
  /** The cell key, `agent|deployment|type`. */
  key: string;
  /** A newer deployment of the agent exists. */
  superseded: { version: string; at: number } | null;
  /** A granter paused autonomy. */
  paused: boolean;
  lastReconcileAt: number | null;
  /** Pause and Resume entries, so a failure while Paused is judged as one on a cell that is not Trusted. */
  pauseLog?: PauseLog;
}

type Item =
  | { at: number; seq: number; tag: 'SIGNAL'; s: Signal }
  | { at: number; seq: number; tag: 'GRANT'; g: Grant }
  | { at: number; seq: number; tag: 'EXPIRY'; g: Grant };

/**
 * Within one millisecond, whatever builds trust is read before whatever ends it, so a loss never
 * lets a credit or a grant from the same instant survive it, whichever order the events were
 * folded in (a tie resolves to the conservative outcome, never by timestamp causality).
 */
function tieClass(it: Item): number {
  if (it.tag === 'GRANT') return 0;
  if (it.tag === 'EXPIRY') return 3;
  switch (it.s.kind) {
    case 'CREDIT':
      return 1;
    case 'VOID_CREDIT':
      return 2;
    default:
      return 3; // LOSS, RESET
  }
}

/**
 * Whether autonomy was paused at time `t`. Entries at `t` itself count as paused when any is a Pause, so a tie
 * resolves to the conservative reading whichever way the events were folded.
 */
function pausedAt(pauses: PauseLog, t: number): boolean {
  let paused = false;
  for (const p of pauses) if (p.at < t) paused = p.action === 'PAUSE';
  return paused || pauses.some((p) => p.at === t && p.action === 'PAUSE');
}

/** Walk one cell's history in order. Shared by cellState and credit (condition 5). */
function walk(
  key: string,
  signals: readonly Signal[],
  grants: readonly Grant[],
  asOf: number,
  pauses: PauseLog = [],
): {
  credits: Map<string, CreditSignal>;
  live: Grant | null;
  lastLoss: CellState['lastLoss'];
  lastReset: CellState['lastReset'];
  revoked: Map<string, { at: number; cause: LossCause }>;
} {
  const items: Item[] = [];
  for (const s of signals) if (s.cellKey === key && s.at <= asOf && s.kind !== 'HOLD') items.push({ at: s.at, seq: s.seq, tag: 'SIGNAL', s });
  for (const g of grants) {
    if (g.cellKey !== key || g.at > asOf) continue;
    items.push({ at: g.at, seq: g.seq, tag: 'GRANT', g });
    if (g.expiresAt !== null && g.expiresAt <= asOf) items.push({ at: g.expiresAt, seq: -0.5, tag: 'EXPIRY', g });
  }
  items.sort((a, b) => a.at - b.at || tieClass(a) - tieClass(b) || a.seq - b.seq);

  const credits = new Map<string, CreditSignal>();
  const revoked = new Map<string, { at: number; cause: LossCause }>();
  let live: Grant | null = null;
  let lastLoss: CellState['lastLoss'] = null;
  let lastReset: CellState['lastReset'] = null;
  const endStreak = (at: number, cause: LossCause, issue: string | null, version?: string) => {
    lastLoss = version === undefined ? { cause, issue, at } : { cause, issue, at, version };
    lastReset = null;
    credits.clear();
    if (live) {
      revoked.set(live.id, { at, cause });
      live = null;
    }
  };
  for (const it of items) {
    if (it.tag === 'GRANT') {
      live = it.g;
    } else if (it.tag === 'EXPIRY') {
      if (live && (live as Grant).id === it.g.id) endStreak(it.at, 'EXPIRED', null);
    } else {
      const s = it.s;
      if (s.kind === 'LOSS') endStreak(s.at, s.cause, s.issue, s.version);
      else if (s.kind === 'CREDIT') {
        if (!credits.has(s.issue)) credits.set(s.issue, s);
        lastReset = null;
      } else if (s.kind === 'RESET') {
        // A failure on a cell that is not Trusted (no live grant, or Paused): the streak starts again.
        // A cell that is Trusted keeps its credits.
        if (!live || pausedAt(pauses, s.at)) {
          credits.clear();
          lastReset = { cause: s.cause, issue: s.issue, at: s.at };
        }
      } else if (s.kind === 'VOID_CREDIT') {
        const c = credits.get(s.issue);
        // Only pending credit is voided: once the window has passed, the credit stands.
        if (c && s.at < c.finalAt) credits.delete(s.issue);
      }
    }
  }
  return { credits, live, lastLoss, lastReset, revoked };
}

/** The grant that is live for a cell at `asOf`, with revocations (losses, expiry) applied in time order. */
export function liveGrantAt(signals: readonly Signal[], grants: readonly Grant[], key: string, asOf: number, pauses: PauseLog = []): Grant | null {
  return walk(key, signals, grants, asOf, pauses).live;
}

/** Issues that have already given credit in the cell's current review period (condition 5). */
export function creditedIssues(signals: readonly Signal[], grants: readonly Grant[], key: string, asOf: number, pauses: PauseLog = []): Set<string> {
  return new Set(walk(key, signals, grants, asOf, pauses).credits.keys());
}

/**
 * cellState (spec section 10): status, streak, proposal and reasons for one cell at `asOf`.
 * Pure. `evidence`, `signals` and `grants` may hold other cells; they are filtered by key.
 */
export function cellState(
  evidence: readonly EvidenceRow[],
  signals: readonly Signal[],
  grants: readonly Grant[],
  preset: Preset,
  asOf: number,
  ctx: CellContext,
): CellState {
  const key = ctx.key;
  const { agentId, deploymentId, ticketTypeId } = splitCellKey(key);
  const w = walk(key, signals, grants, asOf, ctx.pauseLog ?? []);
  const finals = [...w.credits.values()].filter((c) => c.finalAt <= asOf);
  const pending = w.credits.size - finals.length;
  const hold = signals.some((s) => s.kind === 'HOLD' && s.cellKey === key && s.at <= asOf);
  const stale =
    preset.reconcileStaleHours !== null &&
    (ctx.lastReconcileAt === null || asOf - ctx.lastReconcileAt > preset.reconcileStaleHours * HOUR_MS);
  const live = w.live;

  const reasons: Reason[] = [];
  let status: CellState['status'];
  let proposal: CellState['proposal'] = null;
  const loss = w.lastLoss as CellState['lastLoss'];

  if (ctx.superseded) {
    status = 'NEEDS_REVIEW';
    reasons.push({ code: 'NEW_VERSION', version: ctx.superseded.version, at: ctx.superseded.at });
  } else if (!live) {
    status = 'NEEDS_REVIEW';
    if (loss) {
      if (loss.cause === 'NEW_VERSION') reasons.push({ code: 'NEW_VERSION', version: loss.version, at: loss.at });
      else if (loss.cause === 'EXPIRED') reasons.push({ code: 'EXPIRED', at: loss.at });
      else reasons.push({ code: 'LOST_TRUST', cause: loss.cause, issue: loss.issue, at: loss.at });
    } else {
      reasons.push({ code: 'NOT_YET_TRUSTED' });
    }
    if (hold) reasons.push({ code: 'HOLD_AUTHOR' });
    if (!hold && finals.length >= preset.n) {
      proposal = { n: preset.n, keys: finals.map((c) => c.issue) };
    }
  } else if (hold) {
    status = 'HOLD';
    reasons.push({ code: 'HOLD_AUTHOR' });
  } else if (stale) {
    status = 'HOLD';
    reasons.push({ code: 'HOLD_STALE' });
  } else if (ctx.paused) {
    status = 'PAUSED';
    reasons.push({ code: 'PAUSED' });
  } else {
    status = 'TRUSTED';
  }

  const trustedCloses = evidence.filter(
    (r) =>
      r.decisionRow === 5 &&
      r.source !== 'SEED' &&
      r.worker !== null &&
      cellKey(r.worker, r.deploymentId ?? '', r.ticketTypeId ?? '') === key,
  ).length;

  return {
    key,
    agentId,
    deploymentId,
    ticketTypeId,
    status,
    streak: finals.length,
    pending,
    proposal,
    reasons,
    lastLoss: loss,
    lastReset: status === 'TRUSTED' ? null : w.lastReset,
    grant: ctx.superseded ? null : live,
    superseded: ctx.superseded !== null,
    trustedCloses,
  };
}

/** Grants with revocation filled in from the cell walks (for display and audit). */
export function revocations(
  key: string,
  signals: readonly Signal[],
  grants: readonly Grant[],
  asOf: number,
  pauses: PauseLog = [],
): Map<string, { at: number; cause: LossCause }> {
  return walk(key, signals, grants, asOf, pauses).revoked;
}
