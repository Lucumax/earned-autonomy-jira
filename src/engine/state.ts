import type {
  Agent,
  Approval,
  Binding,
  CellState,
  CloseReason,
  Config,
  Deployment,
  EngineEvent,
  EvidenceRow,
  Grant,
  RejectedItem,
  ReopenRecord,
  RosterAddEvent,
  Signal,
  Source,
  State,
  Stage,
  TicketView,
} from './types';
import { SYSTEM_ACTOR } from './types';
import { dedupKey, normalizeEvents, uniqueSortedRejected } from './events';
import { bind } from './bind';
import { closeEntryKey, toSignals, type SignalContext } from './signals';
import { carriesFailure, credit, isRepairCycle } from './credit';
import { cellState, revocations } from './cellState';
import { declareVersion } from './versions';
import { DAY_MS, cellKey, inScope } from './util';
import { acceptedRiskText } from './text';

interface Work {
  roster: Map<string, Agent>;
  deployments: Map<string, Deployment[]>;
  current: Record<string, string>;
  bindings: Record<string, Binding>;
  stages: Record<string, { stage: Stage; submitted: boolean; sentToReview: boolean; waitingSince: number | null }>;
  evidence: EvidenceRow[];
  signals: Signal[];
  grants: Grant[];
  paused: boolean;
  pauseLog: State['pauseLog'];
  lastReconcileAt: number | null;
  seq: number;
  rejected: RejectedItem[];
}

function reviewersFor(config: Config, typeId: string): readonly string[] {
  return config.reviewers[typeId] ?? [];
}

/**
 * deriveState (spec section 10): fold the deduplicated, sorted event log into state.
 * Delivery order and duplicates cannot change the result by construction; events after
 * `asOf` are ignored. Pure: time is only ever `asOf` and the event timestamps.
 */
export function deriveState(rawEvents: readonly unknown[], config: Config, asOf: number): State {
  const norm = normalizeEvents(rawEvents);
  const w: Work = {
    roster: new Map(config.roster.map((a) => [a.id, a])),
    deployments: new Map(),
    current: {},
    bindings: {},
    stages: {},
    evidence: [],
    signals: [],
    grants: [],
    paused: false,
    pauseLog: [],
    lastReconcileAt: null,
    seq: 0,
    rejected: [...norm.rejected],
  };
  const reject = (e: EngineEvent, reason: string) => w.rejected.push({ id: e.id, type: e.type, reason });

  // Provenance is stamped here, from the active preset (spec 5.11). Under Demo every event is
  // sample data: SEED stays SEED, anything else is DEMO, whatever the event claimed. Under
  // Standard, sample events (SEED or DEMO) are ignored, so a switch never revives a Demo grant.
  const demo = config.preset.name === 'Demo';
  const prov = (e: EngineEvent): Source => (demo ? (e.source === 'SEED' ? 'SEED' : 'DEMO') : (e.source ?? 'LIVE'));
  const sample = (e: EngineEvent): boolean => !demo && (e.source === 'SEED' || e.source === 'DEMO');

  // Roster writes (spec 5.1): only verified system discovery of an app account, or an admin
  // acting under their own ID. Never an agent, never a person's account. The check depends on
  // the event and the configuration only, so delivery order cannot change it.
  const configRoster = new Set(config.roster.map((a) => a.id));
  const people = new Set<string>([...config.admins, ...config.granters, ...Object.values(config.reviewers).flat()]);
  const rosterWriteRefusal = (e: RosterAddEvent): string | null => {
    if (e.by === null) return 'AUTHOR_UNRESOLVED';
    if (configRoster.has(e.by)) return 'AGENT_WRITTEN';
    if (config.admins.includes(e.by)) return null;
    if (e.by === SYSTEM_ACTOR) {
      if (e.discovered?.accountType !== 'app') return 'NOT_AN_APP';
      if (people.has(e.accountId)) return 'PERSON_ACCOUNT';
      return null;
    }
    return 'NOT_ADMIN';
  };
  // The roster is known from the start: configured agents plus accepted additions.
  for (const e of norm.events) {
    if (e.at > asOf || sample(e)) continue;
    if (e.type === 'ROSTER_ADD' && rosterWriteRefusal(e) === null && !w.roster.has(e.accountId)) {
      w.roster.set(e.accountId, { id: e.accountId, displayName: e.displayName, version: e.version });
    }
  }
  // A resolution item in the same changelog entry as a close is part of the close.
  const closeEntries = new Set<string>();
  for (const e of norm.events) if (e.type === 'CLOSE') closeEntries.add(closeEntryKey(e.issue, e.changelogId));
  const sigCtx = (hasLiveGrant: SignalContext['hasLiveGrant']): SignalContext => ({
    roster: new Set(w.roster.keys()),
    reviewers: config.reviewers,
    staffReopenCounts: config.staffReopenCounts,
    lossWindowDays: config.lossWindowDays,
    seq: w.seq,
    hasLiveGrant,
    closeEntries,
    sendBackResets: config.preset.sendBackResets !== false,
  });
  const ensureDeployment = (agentId: string, at: number): void => {
    if (w.deployments.has(agentId)) return;
    const agent = w.roster.get(agentId);
    if (!agent) return;
    const d = declareVersion(agent, agent.version, at, []);
    w.deployments.set(agentId, [d]);
    w.current[agentId] = d.id;
  };
  for (const a of config.roster) ensureDeployment(a.id, 0);
  const rosterIds = (): string[] => [...w.roster.keys()];
  const isAgent = (id: string | null): boolean => id !== null && w.roster.has(id);

  const evalCell = (key: string, at: number): CellState => {
    const [agentId = ''] = key.split('|');
    const deps = w.deployments.get(agentId) ?? [];
    const idx = deps.findIndex((d) => d.id === key.split('|')[1]);
    const next = idx >= 0 ? deps[idx + 1] : undefined;
    const grantsWithRevocation = w.grants;
    return cellState(w.evidence, w.signals, grantsWithRevocation, config.preset, at, {
      key,
      superseded: next && next.declaredAt <= at ? { version: next.version, at: next.declaredAt } : null,
      paused: w.paused,
      lastReconcileAt: w.lastReconcileAt,
      pauseLog: w.pauseLog,
    });
  };

  const pushSignals = (sigs: Signal[]): void => {
    for (const s of sigs) {
      w.signals.push(s);
      w.seq = Math.max(w.seq, s.seq + 1);
    }
  };

  /**
   * Credit for one close (spec 5.4). Only a verified person close (row 3), not logged as a failed
   * lookup, whose Approve is linked by ID (the close names it, or the reviewer confirmed this close),
   * can earn it. Returns true when a CREDIT signal was written.
   */
  const awardCredit = (
    b: Binding,
    linked: Approval | null,
    close: { issue: string; changelogId: string; at: number; closer: string | null; decisionRow: number; reason?: CloseReason | undefined },
    asOf: number,
  ): boolean => {
    const closerIsPerson = close.closer !== null && !isAgent(close.closer) && close.decisionRow === 3 && close.reason !== 'LOOKUP_FAILED_PASSED';
    if (!closerIsPerson) return false;
    // A close that repairs an agent close its requester reopened is never an approval, by any path.
    if (isRepairCycle(b)) return false;
    const key = cellKey(b.worker, b.deploymentId, b.ticketTypeId);
    const verdict = credit(
      b,
      linked,
      { issue: close.issue, closer: close.closer, at: close.at, cycle: b.cycle, worker: b.worker, deploymentId: b.deploymentId, ticketTypeId: b.ticketTypeId },
      w.signals,
      config.preset,
      asOf,
      { reviewers: reviewersFor(config, b.ticketTypeId), roster: rosterIds(), grants: w.grants, pauseLog: w.pauseLog },
    );
    if (!verdict.credited || !linked) return false;
    pushSignals([
      {
        kind: 'CREDIT',
        seq: w.seq,
        at: close.at,
        cellKey: key,
        issue: close.issue,
        cycle: b.cycle,
        reviewer: linked.reviewer,
        panelActionId: linked.panelActionId,
        finalAt: verdict.finalAt,
      },
    ]);
    return true;
  };

  for (const e of norm.events) {
    if (e.at > asOf) continue;
    if (sample(e)) {
      reject(e, 'SAMPLE_UNDER_STANDARD');
      continue;
    }
    if ('issue' in e && !inScope(e.issue, config)) {
      reject(e, 'OUT_OF_SCOPE');
      continue;
    }

    switch (e.type) {
      case 'ROSTER_ADD': {
        const why = rosterWriteRefusal(e);
        if (why !== null) {
          reject(e, why);
          break;
        }
        ensureDeployment(e.accountId, e.at);
        break;
      }

      case 'AGENT_ACTION': {
        if (e.actor === null || !w.roster.has(e.actor)) {
          reject(e, 'NOT_AN_AGENT');
          break;
        }
        ensureDeployment(e.actor, e.at);
        const existing = w.bindings[e.issue];
        if (existing) {
          if (existing.worker !== e.actor) {
            reject(e, 'ALREADY_BOUND');
            break;
          }
          existing.approvals = []; // the worker wrote to the ticket after any Approve: that Approve no longer counts
          const st = w.stages[e.issue];
          if (st && st.stage === 'REOPENED') {
            st.stage = 'IN_PROGRESS';
            st.waitingSince = null;
          }
          break;
        }
        const b = bind(
          { issue: e.issue, issueId: e.issueId, at: e.at, actor: e.actor, ticketTypeId: e.ticketTypeId, requesterId: e.requesterId, source: prov(e) },
          rosterIds(),
          config.installKey,
          config.preset,
          w.current,
        );
        if (!b) {
          reject(e, 'BIND_FAILED');
          break;
        }
        w.bindings[e.issue] = b;
        w.stages[e.issue] = { stage: 'IN_PROGRESS', submitted: false, sentToReview: false, waitingSince: null };
        break;
      }

      case 'READY_FOR_REVIEW': {
        const b = w.bindings[e.issue];
        const st = w.stages[e.issue];
        if (!b || !st || e.actor !== b.worker) {
          reject(e, 'NOT_THE_WORKER');
          break;
        }
        b.approvals = []; // a resubmission after an Approve: that Approve no longer counts
        if (st.stage === 'IN_PROGRESS' || st.stage === 'REOPENED') {
          st.stage = 'READY_FOR_REVIEW';
          st.submitted = true;
          st.waitingSince = e.at;
        }
        break;
      }

      case 'APPROVE': {
        const b = w.bindings[e.issue];
        if (e.reviewer === null) {
          reject(e, 'AUTHOR_UNRESOLVED');
          break;
        }
        if (isAgent(e.reviewer)) {
          reject(e, 'AGENT_WRITTEN');
          break;
        }
        if (!b) {
          reject(e, 'NO_OPEN_BINDING');
          break;
        }
        const a: Approval = { reviewer: e.reviewer, at: e.at, panelActionId: e.changelogId, cycle: e.cycle ?? b.cycle };
        if (e.closeId !== undefined) {
          // "Count this as an approval?" (spec 5.4): the one-click confirmation names the native close it
          // confirms. The ID is the link; no timestamp is read.
          a.closeId = e.closeId;
          const last = b.lastClose ?? null;
          {
            // A confirmation folds after the close it names (tie rank), so the close is already recorded.
            if (b.closedAt === null || !last || last.changelogId !== e.closeId) {
              reject(e, 'NO_MATCHING_CLOSE');
              break;
            }
            if (last.closer !== e.reviewer) {
              reject(e, 'NOT_THE_CLOSER');
              break;
            }
            // A ticket a reviewer sent back or approved with changes never earns credit through the confirmation (R2 #2).
            if (config.preset.sendBackResets !== false && carriesFailure(w.signals, e.issue)) {
              reject(e, 'NOT_CREDITED');
              break;
            }
            a.afterTheFact = true;
            const done = awardCredit(
              b,
              a,
              { issue: e.issue, changelogId: last.changelogId, at: last.at, closer: last.closer, decisionRow: last.decisionRow, reason: last.reason },
              e.at,
            );
            if (!done) reject(e, 'NOT_CREDITED');
            break;
          }
        }
        if (b.closedAt !== null) {
          reject(e, 'NO_OPEN_BINDING');
          break;
        }
        b.approvals.push(a);
        break;
      }

      case 'SEND_BACK': {
        const b = w.bindings[e.issue];
        if (!b) {
          reject(e, 'NO_BINDING');
          break;
        }
        const sigs = toSignals(e, w.bindings, sigCtx((key, at) => evalCell(key, at).grant !== null));
        pushSignals(sigs);
        if (e.reviewer === null || !isAgent(e.reviewer)) b.approvals = []; // any person's Send back ends the Approve before it
        const listed = e.reviewer !== null && !isAgent(e.reviewer) && reviewersFor(config, b.ticketTypeId).includes(e.reviewer);
        if (listed) {
          b.approvals = [];
          const st = w.stages[e.issue];
          if (st && st.stage !== 'CLOSED') st.stage = 'IN_PROGRESS';
          if (st) {
            st.submitted = false;
            st.waitingSince = null;
          }
        } else if (sigs.length === 0) {
          reject(e, 'NOT_A_LISTED_REVIEWER');
        }
        break;
      }

      case 'CLOSE': {
        const b = w.bindings[e.issue];
        const row: EvidenceRow = {
          issue: e.issue,
          worker: b ? b.worker : null,
          deploymentId: b ? b.deploymentId : null,
          ticketTypeId: b ? b.ticketTypeId : null,
          requesterId: b ? b.requesterId : null,
          cycle: b ? b.cycle : 0,
          closer: e.closer,
          decisionRow: e.decisionRow,
          at: e.at,
          source: prov(e),
        };
        if (e.approvalId !== undefined) row.approvalId = e.approvalId;
        if (e.reason !== undefined) row.reason = e.reason;
        if (b && e.closer !== null && e.closer === b.worker && e.decisionRow !== 1) {
          const c = evalCell(cellKey(b.worker, b.deploymentId, b.ticketTypeId), e.at);
          if (c.grant === null) row.flag = 'CLOSE_AFTER_LOSS';
        }
        // A close that passed on a failed lookup by an account reconcile has since found to be an agent.
        if (e.reason === 'LOOKUP_FAILED_PASSED' && isAgent(e.closer) && row.flag === undefined) row.flag = 'CLOSER_IS_AGENT';
        w.evidence.push(row);
        if (!b || e.decisionRow === 1) break; // Done to Done: logged only
        const key = cellKey(b.worker, b.deploymentId, b.ticketTypeId);
        // A bound close whose author Jira did not resolve: the cell acts as Needs review until
        // reconcile delivers the same changelog entry with the author (the duplicate then replaces this one).
        if (e.closer === null) {
          pushSignals([{ kind: 'HOLD', seq: w.seq, at: e.at, cellKey: key, issue: e.issue, dedupKey: dedupKey(e) }]);
        }
        const st = w.stages[e.issue];
        if (b.closedAt === null) {
          b.closedAt = e.at;
          b.closedBy = e.closer;
          b.lastClose = {
            at: e.at,
            changelogId: e.changelogId,
            cycle: b.cycle,
            closer: e.closer,
            decisionRow: e.decisionRow,
            worker: b.worker,
            deploymentId: b.deploymentId,
            ticketTypeId: b.ticketTypeId,
            requesterId: b.requesterId,
            ...(e.reason === undefined ? {} : { reason: e.reason }),
          };
          if (st) {
            st.stage = 'CLOSED';
            st.waitingSince = null;
          }
          // Credit needs a verified person close (row 3) whose panel Approve is linked BY ID: the
          // close names it, or the reviewer confirmed this close afterwards. A native close with no
          // link, a row-2 allowlist close, a Done to Done move, a close under a storage outage and a
          // close that passed on a failed lookup never give credit. Timestamps are never read as a link.
          const cands = b.approvals.filter(
            (a) => (e.approvalId !== undefined && a.panelActionId === e.approvalId) || a.closeId === e.changelogId,
          );
          const linked = cands.find((a) => a.reviewer === e.closer) ?? null;
          awardCredit(b, linked, { issue: e.issue, changelogId: e.changelogId, at: e.at, closer: e.closer, decisionRow: e.decisionRow, reason: e.reason }, e.at);
        }
        b.approvals = [];
        break;
      }

      case 'REOPEN':
      case 'RESOLUTION_CHANGE': {
        const b = w.bindings[e.issue];
        if (!b) {
          reject(e, 'NO_BINDING');
          break;
        }
        const sigs = toSignals(e, w.bindings, sigCtx(() => false));
        pushSignals(sigs);
        if (sigs.some((s) => s.kind === 'LOSS')) b.lossCharged = true;
        if (e.type === 'RESOLUTION_CHANGE') break;
        // A reopen ends the closure cycle whoever wrote it. What it reopened and who wrote it stay on the binding for the cycle it starts.
        const st = w.stages[e.issue];
        {
          const was = b.lastClose ?? null;
          const author = e.author;
          const reviewers = reviewersFor(config, was?.ticketTypeId ?? b.ticketTypeId);
          const by: ReopenRecord['by'] =
            author === null
              ? 'UNKNOWN'
              : isAgent(author)
                ? 'AGENT'
                : author === (was?.requesterId ?? b.requesterId)
                  ? 'REQUESTER'
                  : reviewers.includes(author)
                    ? 'STAFF'
                    : 'OTHER';
          b.reopen = {
            at: e.at,
            author,
            by,
            afterAgentClose: was !== null && was.decisionRow === 5 && was.closer !== null && was.closer === was.worker,
            changelogId: e.changelogId,
            failure: by === 'REQUESTER' || (by === 'STAFF' && config.staffReopenCounts),
          };
        }
        b.cycle += 1;
        b.closedAt = null;
        b.closedBy = null;
        b.lastClose = null;
        b.approvals = [];
        b.lossCharged = false;
        if (st) {
          st.stage = e.author !== null && e.author === b.worker ? 'IN_PROGRESS' : 'REOPENED';
          st.submitted = false;
          st.waitingSince = st.stage === 'REOPENED' ? e.at : null;
        }
        break;
      }

      case 'HANDOFF':
      case 'TYPE_CHANGE': {
        const b = w.bindings[e.issue];
        if (!b) {
          reject(e, 'NO_BINDING');
          break;
        }
        const sigs = toSignals(e, w.bindings, sigCtx(() => false));
        pushSignals(sigs);
        if (sigs.length > 0) {
          b.voided = { reason: e.type === 'HANDOFF' ? 'HANDOFF' : 'TYPE_CHANGE', at: e.at };
          b.approvals = [];
          const st = w.stages[e.issue];
          if (st) {
            st.sentToReview = true;
            if (st.stage !== 'CLOSED') {
              st.stage = 'READY_FOR_REVIEW';
              st.submitted = true;
              st.waitingSince = st.waitingSince ?? e.at;
            }
          }
        }
        break;
      }

      case 'VERSION_DECLARED': {
        const agent = w.roster.get(e.agentId);
        if (!agent) {
          reject(e, 'UNKNOWN_AGENT');
          break;
        }
        if (e.by === null || isAgent(e.by) || !config.admins.includes(e.by)) {
          reject(e, e.by !== null && isAgent(e.by) ? 'AGENT_WRITTEN' : 'NOT_ADMIN');
          break;
        }
        ensureDeployment(e.agentId, 0);
        const olds = w.deployments.get(e.agentId) ?? [];
        const prior = olds[olds.length - 1];
        const dep = declareVersion(agent, e.version, e.at, olds);
        // Which ticket types were Trusted just before? Those new cells carry the reason.
        const trustedBefore = new Set<string>();
        if (prior) {
          for (const t of config.ticketTypes) {
            if (evalCell(cellKey(e.agentId, prior.id, t.id), e.at).grant !== null) trustedBefore.add(t.id);
          }
        }
        // One atomic update: every old grant of this agent stops on every ticket type.
        const losses: Signal[] = [];
        let seq = w.seq;
        for (const d of olds) {
          for (const t of config.ticketTypes) {
            losses.push({ kind: 'LOSS', seq: seq++, at: e.at, cellKey: cellKey(e.agentId, d.id, t.id), issue: null, cause: 'NEW_VERSION', version: e.version });
          }
        }
        for (const t of config.ticketTypes) {
          if (trustedBefore.has(t.id)) {
            losses.push({ kind: 'LOSS', seq: seq++, at: e.at, cellKey: cellKey(e.agentId, dep.id, t.id), issue: null, cause: 'NEW_VERSION', version: e.version });
          }
        }
        w.deployments.set(e.agentId, [...olds, dep]);
        w.current[e.agentId] = dep.id;
        pushSignals(losses);
        for (const b of Object.values(w.bindings)) {
          if (b.worker !== e.agentId || b.deploymentId === dep.id) continue;
          const st = w.stages[b.issue];
          if (st && st.stage !== 'CLOSED') {
            b.toReview = 'NEW_VERSION';
            st.sentToReview = true;
          }
        }
        break;
      }

      case 'GRANT': {
        if (e.by === null) {
          reject(e, 'NOT_GRANTER');
          break;
        }
        if (isAgent(e.by)) {
          reject(e, 'AGENT_WRITTEN');
          break;
        }
        if (!config.granters.includes(e.by)) {
          reject(e, 'NOT_GRANTER');
          break;
        }
        if (!w.roster.has(e.agentId)) {
          reject(e, 'UNKNOWN_AGENT');
          break;
        }
        if (!config.ticketTypes.some((t) => t.id === e.ticketTypeId)) {
          reject(e, 'UNKNOWN_TICKET_TYPE');
          break;
        }
        if (w.current[e.agentId] !== e.deploymentId) {
          reject(e, 'NOT_CURRENT_DEPLOYMENT');
          break;
        }
        if (w.paused) {
          reject(e, 'PAUSED');
          break;
        }
        const key = cellKey(e.agentId, e.deploymentId, e.ticketTypeId);
        const cell = evalCell(key, e.at);
        if (cell.grant) {
          reject(e, 'ALREADY_TRUSTED');
          break;
        }
        if (!cell.proposal) {
          reject(e, cell.reasons.some((r) => r.code === 'HOLD_AUTHOR') ? 'HOLD' : 'NO_PROPOSAL');
          break;
        }
        const g: Grant = {
          id: `grant:${e.id}`,
          cellKey: key,
          agentId: e.agentId,
          deploymentId: e.deploymentId,
          ticketTypeId: e.ticketTypeId,
          grantedBy: e.by,
          at: e.at,
          seq: w.seq,
          keys: cell.proposal.keys,
          n: cell.proposal.n,
          rulesVersion: config.rulesVersion,
          acceptedRisk: acceptedRiskText(cell.proposal.n),
          expiresAt: config.preset.expiryDays === null ? null : e.at + config.preset.expiryDays * DAY_MS,
          revokedAt: null,
          revokedCause: null,
          source: prov(e),
        };
        w.seq += 1;
        w.grants.push(g);
        // A new grant is new trust to lose: a later reopen of an earlier close, inside that
        // close's window, costs it even if that close already cost the previous grant.
        for (const bb of Object.values(w.bindings)) {
          if (cellKey(bb.worker, bb.deploymentId, bb.ticketTypeId) === key) bb.lossCharged = false;
        }
        break;
      }

      case 'PAUSE':
      case 'RESUME': {
        if (e.by === null || isAgent(e.by) || !config.granters.includes(e.by)) {
          reject(e, e.by !== null && isAgent(e.by) ? 'AGENT_WRITTEN' : 'NOT_GRANTER');
          break;
        }
        w.paused = e.type === 'PAUSE';
        w.pauseLog.push({ at: e.at, by: e.by, action: e.type });
        break;
      }

      case 'RECONCILE': {
        w.lastReconcileAt = w.lastReconcileAt === null ? e.at : Math.max(w.lastReconcileAt, e.at);
        break;
      }

      case 'APPROVE_WITH_CHANGES': {
        // Approve with changes is never credit, and a person's one ends any Approve before it.
        const b = w.bindings[e.issue];
        if (b && (e.author === null || !isAgent(e.author))) b.approvals = [];
        // A listed reviewer's one is a failure too (amendment Wed Dec 9 2026): the streak starts again.
        if (b) pushSignals(toSignals(e, w.bindings, sigCtx((key, at) => evalCell(key, at).grant !== null)));
        reject(e, 'NOT_EVIDENCE');
        break;
      }

      default:
        reject(e, 'NOT_EVIDENCE'); // comments and field edits never count (attack 2)
    }
  }

  // ---- final cells, grants with revocation, tickets, counters
  const deployments: Deployment[] = [];
  for (const id of [...w.deployments.keys()]) deployments.push(...(w.deployments.get(id) as Deployment[]));
  const cells: Record<string, CellState> = {};
  for (const [agentId, deps] of w.deployments) {
    for (const t of config.ticketTypes) {
      for (const d of deps) {
        const k = cellKey(agentId, d.id, t.id);
        cells[k] = evalCell(k, asOf);
      }
    }
  }
  const grants: Grant[] = w.grants.map((g) => {
    const r = revocations(g.cellKey, w.signals, w.grants, asOf, w.pauseLog).get(g.id);
    return r ? { ...g, revokedAt: r.at, revokedCause: r.cause } : g;
  });

  const tickets: Record<string, TicketView> = {};
  for (const [issue, b] of Object.entries(w.bindings)) {
    const st = w.stages[issue] as Work['stages'][string];
    const cell = cells[cellKey(b.worker, b.deploymentId, b.ticketTypeId)];
    const trusted = !b.voided && b.toReview === null && cell !== undefined && cell.status === 'TRUSTED';
    tickets[issue] = {
      issue,
      ticketTypeId: b.ticketTypeId,
      stage: st.stage,
      worker: b.worker,
      deploymentId: b.deploymentId,
      label: trusted ? (b.spotCheck ? 'Spot check' : 'Trusted close') : 'Needs review',
      spotCheck: b.spotCheck,
      spotCheckLabel: b.spotCheckLabel,
      submitted: st.submitted,
      sentToReview: st.sentToReview,
      waitingSince: st.stage === 'READY_FOR_REVIEW' || st.stage === 'REOPENED' ? st.waitingSince : null,
    };
  }
  const needsYou = Object.values(tickets).filter((t) => t.stage === 'READY_FOR_REVIEW' || t.stage === 'REOPENED').length;
  const reviewsNoLongerDone = w.evidence.filter((r) => r.decisionRow === 5 && r.source !== 'SEED').length;

  return {
    asOf,
    presetName: config.preset.name,
    preset: config.preset,
    n: config.preset.n,
    ticketTypes: [...config.ticketTypes],
    roster: [...w.roster.values()],
    deployments,
    currentDeployments: { ...w.current },
    bindings: w.bindings,
    tickets,
    evidence: w.evidence,
    signals: w.signals,
    grants,
    cells,
    paused: w.paused,
    pauseLog: w.pauseLog,
    lastReconcileAt: w.lastReconcileAt,
    counters: { needsYou, reviewsNoLongerDone },
    rejected: uniqueSortedRejected(w.rejected),
  };
}
