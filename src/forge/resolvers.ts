// Resolvers for the Custom UI (project page, issue panel) and the UI Kit admin page.
// Names and shapes follow static/agents-ui/src/contract.ts: getRoster, getPanel({issueKey}),
// panelAction({...}). Payloads are built by the UI worker's pure builders from engine
// output (static/agents-ui/src/payload.ts), so both sides agree by construction.
//
// Identity: every reviewer, granter and admin identity comes from the Forge resolver
// context (`context.accountId`, V: forge-resolver page), NEVER from the payload (5.4). A
// request with no accountId is refused.
//
// Secrets: no resolver returns the install key. `scrub` removes it from any output as a
// second line of defence, and a test greps every resolver output for it.

import {
  cellKey,
  countableClose,
  isRepairCycle,
  parseTimeZone,
  resolveTimeZone,
  deriveState,
  grant as ledgerGrant,
  newLedger,
  type Binding,
  type EngineEvent,
  type Source,
  type State,
} from '../engine';
import { engineConfig, isDoneName, type StoredConfig } from './config';
import type { JiraLike } from './jira';
import { isProvisional } from './changes';
import { runReconcile } from './reconcile';
import { liveSnapshot } from './snapshot';
import { StaleLogError, eventId, type Store } from './store';
import { buildPanelPayload, buildRosterPayload } from '../../static/agents-ui/src/payload';
import type {
  PanelActionRequest,
  PanelActionResult,
  PanelPayload,
  RosterPayload,
  ViewerView,
} from '../../static/agents-ui/src/contract';

export interface ResolverDeps {
  store: Store;
  jira: JiraLike;
  now: () => number;
}

/** The part of the Forge resolver context this app reads. */
export interface ResolverContext {
  accountId?: string;
  accountType?: string;
  extension?: { type?: string };
}

const CAPTIONS: Record<string, string> = {
  bind: '{agent} starts',
  approve: 'after {approves} approvals',
  grant: 'grant',
  close: 'after {agent} retries',
  reopen: 'after {reopen}',
  declare: 'New version declared',
  left: 'Left the queue',
  reconcile: 'Check ran',
  expired: 'Grant expired',
  spot: 'Spot check failed',
  resolution: 'Resolution changed',
  lost: 'Trust ended',
  now: 'Now',
};

const KEY_RE = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;

export function sourceFor(cfg: StoredConfig): Source {
  return cfg.presetName === 'Demo' ? 'DEMO' : 'LIVE';
}

/** Remove the install key from any output. It should never be there; this makes sure. */
export async function scrub<T>(deps: ResolverDeps, value: T): Promise<T> {
  const key = await deps.store.installKey().catch(() => null);
  if (!key) return value;
  const s = JSON.stringify(value);
  return s.includes(key) ? (JSON.parse(s.split(key).join('[removed]')) as T) : value;
}

/** Fill the viewer's display name once, from Jira, and keep it in config. */
async function ensureViewerName(deps: ResolverDeps, cfg: StoredConfig, ctx: ResolverContext): Promise<void> {
  const id = ctx.accountId;
  if (!id || cfg.names[id]) return;
  const u = await deps.jira.getUser(id).catch(() => null);
  if (u) {
    // The Jira call can take seconds: the name is added to the settings as stored now (one operation, LIVEFIX R2 A).
    const r = await deps.store.updateConfig((c) => { c.names[id] = c.names[id] ?? u.displayName; }, deps.now()).catch(() => null);
    cfg.names[id] = r?.cfg.names[id] ?? u.displayName;
  }
}

function viewerOf(cfg: StoredConfig, ctx: ResolverContext): ViewerView {
  const id = ctx.accountId ?? '';
  return {
    accountId: id,
    name: cfg.names[id] ?? (id || 'Unknown'),
    canReview: Object.values(cfg.reviewers).some((l) => l.includes(id)),
    canGrant: cfg.granters.includes(id),
  };
}

function namesOf(cfg: StoredConfig, state: State): Record<string, string> {
  const n: Record<string, string> = { ...cfg.names };
  for (const a of state.roster) n[a.id] = a.displayName;
  return n;
}

// ------------------------------------------------------------------ reads

/**
 * The zone a page's text prints times in: the viewer's own (sent by the browser, from Jira's context), else the site zone saved on the
 * admin page, else UTC. An unknown name never throws; it falls through to the next.
 */
export function pageTimeZone(cfg: StoredConfig, requested: unknown): string {
  return parseTimeZone(typeof requested === 'string' ? requested : null) ?? resolveTimeZone(cfg.timeZone);
}

export async function getRoster(deps: ResolverDeps, ctx: ResolverContext, req: { timeZone?: unknown } = {}): Promise<RosterPayload> {
  const now = deps.now();
  const { state, cfg, ledgerVersion } = await deps.store.readState(now);
  await ensureViewerName(deps, cfg, ctx);
  const timeZone = pageTimeZone(cfg, req.timeZone);
  const snap = liveSnapshot(state, cfg, ledgerVersion, await deps.store.getTimeline(), [], now, timeZone);
  const payload = buildRosterPayload({
    state,
    snapshot: snap,
    config: { reviewers: cfg.reviewers, granters: cfg.granters },
    names: namesOf(cfg, state),
    scriptedActors: cfg.scriptedActors,
    viewer: viewerOf(cfg, ctx),
    source: 'FORGE',
    ledgerVersion,
    captions: CAPTIONS,
    timeZone,
  });
  return scrub(deps, payload);
}

export async function getPanel(
  deps: ResolverDeps,
  ctx: ResolverContext,
  req: { issueKey?: unknown; timeZone?: unknown },
): Promise<PanelPayload> {
  const key = typeof req.issueKey === 'string' && KEY_RE.test(req.issueKey) ? req.issueKey : '';
  const now = deps.now();
  const { state, cfg, ledgerVersion } = await deps.store.readState(now);
  await ensureViewerName(deps, cfg, ctx);
  const last = key ? await deps.store.getDecision(key) : null;
  const timeZone = pageTimeZone(cfg, req.timeZone);
  const snap = liveSnapshot(state, cfg, ledgerVersion, await deps.store.getTimeline(), last ? [last] : [], now, timeZone);
  const payload = buildPanelPayload(
    {
      state,
      snapshot: snap,
      config: { reviewers: cfg.reviewers, granters: cfg.granters },
      names: namesOf(cfg, state),
      scriptedActors: cfg.scriptedActors,
      viewer: viewerOf(cfg, ctx),
      source: 'FORGE',
      ledgerVersion,
      captions: CAPTIONS,
      timeZone,
    },
    key,
    last ? [last] : [],
  );
  return scrub(deps, payload);
}

// ------------------------------------------------------------------ panel actions

const fail = (message: string): PanelActionResult => ({ ok: false, message });
const done = (message: string): PanelActionResult => ({ ok: true, message });

export async function panelAction(
  deps: ResolverDeps,
  ctx: ResolverContext,
  req: PanelActionRequest | Record<string, unknown>,
): Promise<PanelActionResult> {
  const who = ctx.accountId;
  if (!who) return fail('Jira did not say who you are, so nothing was recorded.');
  const now = deps.now();
  const action = (req as { action?: unknown }).action;
  const { state, cfg, ledgerVersion } = await deps.store.readState(now);
  const source = sourceFor(cfg);
  if (ctx.accountType) await cacheViewer(deps, who, ctx.accountType, now);

  if (action === 'grant') {
    const r = req as { agentId?: unknown; ticketTypeId?: unknown; ledgerVersion?: unknown };
    if (typeof r.agentId !== 'string' || typeof r.ticketTypeId !== 'string' || typeof r.ledgerVersion !== 'number') {
      return fail('That grant request is incomplete.');
    }
    // An agent never grants, whatever the lists say (the engine would also drop it).
    if (state.roster.some((a) => a.id === who)) return fail('Only a person on the may-grant list can grant.');
    if (!cfg.granters.includes(who)) return fail('Only a person on the may-grant list can grant.');
    if (!state.currentDeployments[r.agentId]) return fail('That agent is not on the roster.');
    // A grant reads Jira's history first (5.9, A5): a reopen that never arrived must stop it, and a history that
    // cannot be read in full stops it too.
    let complete = false;
    try {
      complete = (await runReconcile(deps)).complete;
    } catch {
      complete = false;
    }
    if (!complete) return fail('Jira history could not be read in full, so nothing was granted. Try again.');
    // The reads above took seconds and ran a few at a time: a reopen of one of the proposal's own tickets may have landed after its history was read.
    // Read those tickets once more, just before committing. A reopen found here moves the ledger version, and the grant below then fails.
    const proposal = state.cells[cellKey(r.agentId, state.currentDeployments[r.agentId] as string, r.ticketTypeId)]?.proposal;
    try {
      if (proposal && !(await runReconcile(deps, proposal.keys)).complete) complete = false;
    } catch {
      complete = false;
    }
    if (!complete) return fail('Jira history could not be read in full, so nothing was granted. Try again.');
    try {
      const expected = r.ledgerVersion;
      const res = await deps.store.mutate(now, 'grant', ({ events, head, cfg: c, installKey }) => {
        // The version is read inside the commit: a reopen or demotion that landed since the proposal moved it.
        const ledger = { ...newLedger(events, c.presetName), version: head.version };
        const dep = deriveState(events, engineConfig(c, installKey), now).currentDeployments[r.agentId as string];
        if (!dep) return { veto: 'That agent is not on the roster.' };
        const g = ledgerGrant(
          ledger,
          expected,
          { id: eventId(now, 'gr'), at: now, by: who, agentId: r.agentId as string, deploymentId: dep, ticketTypeId: r.ticketTypeId as string, source: sourceFor(c) },
          engineConfig(c, installKey),
        );
        if (!g.ok) return { veto: g.message };
        return { add: [g.ledger.events[g.ledger.events.length - 1] as EngineEvent] };
      });
      if (!res.ok) return fail(res.veto ?? 'The record changed. Review again.');
      return done('Granted. The record keeps who granted it and the reviews that earned it.');
    } catch (err) {
      if (err instanceof StaleLogError) return fail('The record could not be read completely. Nothing was granted. Try again.');
      throw err;
    }
  }

  const issueKey = typeof (req as { issueKey?: unknown }).issueKey === 'string' ? (req as { issueKey: string }).issueKey : '';
  if (!KEY_RE.test(issueKey)) return fail('That is not a request key.');
  const binding = state.bindings[issueKey];
  const ticket = state.tickets[issueKey];
  if (!binding || !ticket) return fail('Earned Autonomy has no record for this request yet.');
  const listed = (cfg.reviewers[binding.ticketTypeId] ?? []).includes(who);
  if (!listed) return fail('Only a listed reviewer for this ticket type can do this.');
  if (who === binding.requesterId) return fail('You filed this request, so a different reviewer must handle it.');

  if (action === 'countAsApproval') return countAsApproval(deps, state, binding, who, cfg.reviewers[binding.ticketTypeId] ?? [], source, now);

  const waiting = ticket.stage === 'READY_FOR_REVIEW' || ticket.stage === 'REOPENED';
  if (!waiting) return fail('This ticket is not waiting for review.');

  // The agent's own close of this ticket failed (its requester reopened it): a person's close repairs it and is never an approval.
  const repair = isRepairCycle(binding);
  if (repair && (action === 'approve' || action === 'approveWithChanges')) {
    return fail("The agent's close of this ticket did not hold, so a person's close is not an approval. Use Close after fixing.");
  }
  if (action === 'closeAfterFixing') {
    if (!repair) return fail('Close after fixing is only for a ticket the agent closed and its requester reopened.');
    // The stored cycle can lag Jira (a person may have closed and the requester reopened again since): check the live ticket first.
    const live = await repairCycleIsLive(deps, cfg, issueKey, binding);
    if (live !== 'yes') return fail(live === 'changed' ? 'This ticket changed. Reload the panel.' : 'Jira did not answer, so the ticket was not closed. Try again.');
    // The existing close path with credit off: no Approve is written and no approval ID is carried onto the close, so the engine finds nothing to credit.
    const closed = await closeAsUser(deps, cfg, issueKey, binding, who, now, source, undefined);
    if (!closed.ok) {
      return fail(`Jira did not let the app close the ticket for you${closed.message ? ` (${closed.message})` : ''}. Close it in Jira yourself.`);
    }
    return done('Closed. It earns the agent no approval credit.');
  }

  if (action === 'approve' || action === 'approveWithChanges') {
    const panelActionId = `pa-${eventId(now, 'x')}`;
    const approveEv: EngineEvent =
      action === 'approve'
        ? { id: eventId(now, 'pa'), at: now, type: 'APPROVE', issue: issueKey, changelogId: panelActionId, reviewer: who, cycle: binding.cycle, source }
        : { id: eventId(now, 'pa'), at: now, type: 'APPROVE_WITH_CHANGES', issue: issueKey, changelogId: panelActionId, author: who, source };
    await deps.store.appendEvents([approveEv], now, 'approve');
    // Only an Approve carries its ID onto the close; an approval with changes earns nothing.
    const closed = await closeAsUser(deps, cfg, issueKey, binding, who, now, source, action === 'approve' ? panelActionId : undefined);
    if (!closed.ok) {
      return fail(
        `Your ${action === 'approve' ? 'Approve' : 'approval with changes'} is recorded. Jira did not let the app close the ticket for you${closed.message ? ` (${closed.message})` : ''}. Close it in Jira yourself; then use "Count this as an approval?" on that close.`,
      );
    }
    if (closed.pending) {
      return done('Approved and closed in Jira. The record follows from Jira shortly; if it does not show as an approval, use "Count this as an approval?".');
    }
    return done(action === 'approve' ? 'Approved and closed. It counts once it holds up.' : 'Closed with your changes. It earns no credit.');
  }

  if (action === 'sendBack') {
    const ev: EngineEvent = { id: eventId(now, 'sb'), at: now, type: 'SEND_BACK', issue: issueKey, changelogId: `pa-${eventId(now, 'x')}`, reviewer: who, source };
    await deps.store.appendEvents([ev], now, 'approve');
    return done('Sent back to the agent. A failed spot check ends trust for this ticket type.');
  }

  return fail('Unknown action.');
}

/**
 * Is the stored repair cycle still the live one? The ticket is open in Jira now, the reopen that began the stored cycle is in its
 * history (same entry) with nothing closed since, and the close before it was the agent's own. Anything else, such as a
 * later person's close and reopen the events have not caught up with, is 'changed'. A read that fails is 'unreadable', never a pass.
 */
async function repairCycleIsLive(deps: ResolverDeps, cfg: StoredConfig, issueKey: string, binding: Binding): Promise<'yes' | 'changed' | 'unreadable'> {
  const rec = binding.reopen ?? null;
  if (!rec) return 'changed';
  try {
    const issue = await deps.jira.getIssue(issueKey);
    if (!issue || issue.statusName === null) return 'unreadable';
    if (isDoneName(cfg, issue.statusName)) return 'changed';
    const moves = (await deps.jira.getChangelog(issueKey))
      .map((h) => ({ h, st: h.items.find((i) => i.field.toLowerCase() === 'status') }))
      .filter((x): x is { h: (typeof x)['h']; st: NonNullable<typeof x.st> } => x.st !== undefined)
      .sort((a, b) => a.h.created - b.h.created);
    // The reopen that began the stored cycle is in the history, undid the agent's own close, and nothing has been closed since.
    // Moves after it (the agent resubmitting) are fine; another move into Done is a later cycle the record has not caught up with.
    // A reopen recorded before reconcile settled it has a provisional ID ("pv:<issue>:<sig>:<payload id or time>"); its
    // last segment is the event payload's own changelog ID, tried against the history the same way matchEntry does.
    const wanted = new Set([rec.changelogId]);
    if (isProvisional(rec.changelogId)) wanted.add(rec.changelogId.slice(rec.changelogId.lastIndexOf(':') + 1));
    const at = moves.findIndex((x) => wanted.has(x.h.id));
    if (at < 1) return 'changed';
    const reopen = moves[at]!.st;
    if (!isDoneName(cfg, reopen.fromString) || isDoneName(cfg, reopen.toString)) return 'changed';
    if (moves.slice(at + 1).some((x) => isDoneName(cfg, x.st.toString))) return 'changed';
    const close = moves[at - 1]!;
    if (!isDoneName(cfg, close.st.toString) || close.h.authorId !== binding.worker) return 'changed';
    return 'yes';
  } catch {
    return 'unreadable';
  }
}

async function cacheViewer(deps: ResolverDeps, who: string, ctxType: string, now: number): Promise<void> {
  // The resolver context's accountType values are not documented (I): licensed and customer are known guesses.
  const t = ctxType === 'customer' ? 'customer' : ctxType === 'licensed' || ctxType === 'unlicensed' || ctxType === 'atlassian' ? 'atlassian' : null;
  if (t) await deps.store.cacheUser(who, t, now).catch(() => undefined);
}

/**
 * Close the ticket as the reviewer. V: asUser().requestJira exists; whether a resolver may use it is a probe (I).
 * The close evidence is Jira's own history entry (F4). Jira's transition call returns no entry ID (V: 204, no body), so the panel
 * can never be handed the ID of the close it issued; it can only try to prove which entry is its own (R2 #4, R3 #3). The history is
 * read before the move and again after it, and the close counts as the panel's only if ALL of this holds: the move was made
 * and the entry is the ONLY new entry of any kind, by this reviewer, from a not-Done status into Done, and it was created at or after the
 * moment the panel began the move (a native close that landed just before it cannot be the panel's). A concurrent native action
 * adds an entry, or predates the move: either way the proof fails. When it fails, or either read fails, nothing is bound and
 * no credit is given here: the trigger and reconcile record the close from Jira, and "Count this as an approval?" is the
 * reviewer's explicit way to link it. A clock difference between Jira and this function can only make the proof fail, never pass.
 * With the entry known, the CLOSE is written under its ID, at its time, with the row the validator logged and the ID of
 * the Approve that triggered it. If Jira's own event beat us to it, the Approve is linked by a confirmation naming the
 * close, stamped when it is WRITTEN (after the close), never back-dated. The engine counts one credit per close.
 */
async function closeAsUser(
  deps: ResolverDeps,
  cfg: StoredConfig,
  issueKey: string,
  binding: Binding,
  who: string,
  now: number,
  source: Source,
  approvalId: string | undefined,
): Promise<{ ok: boolean; pending?: boolean; message: string }> {
  const transitions = await deps.jira.getTransitions(issueKey).catch(() => []);
  const pick = transitions.find((t) => isDoneName(cfg, t.toName));
  if (!pick) return { ok: false, message: 'no transition to Done is available' };
  let beforeIds: Set<string> | null = null;
  try {
    beforeIds = new Set((await deps.jira.getChangelog(issueKey)).map((h) => h.id));
  } catch {
    beforeIds = null;
  }
  const startedAt = deps.now();
  const r = await deps.jira.transition(issueKey, pick.id, 'user').catch((e: unknown) => ({ ok: false, status: 0, message: e instanceof Error ? e.message : 'failed' }));
  if (!r.ok) return { ok: false, message: r.message };

  let entry: { id: string; created: number } | null = null;
  if (beforeIds) {
    try {
      // Every entry that was not there before counts, whoever made it and whatever it changed (R3 #3): a second entry means
      // something else happened in the same window, and then the panel cannot say which entry is its own.
      const fresh = (await deps.jira.getChangelog(issueKey)).filter((h) => !beforeIds!.has(h.id));
      const only = fresh.length === 1 ? fresh[0]! : null;
      if (only && only.authorId === who && only.created >= startedAt) {
        const toDone = only.items.some((i) => i.field.toLowerCase() === 'status' && isDoneName(cfg, i.toString));
        const fromDone = only.items.some((i) => i.field.toLowerCase() === 'status' && isDoneName(cfg, i.fromString));
        if (toDone && !fromDone) entry = { id: only.id, created: only.created };
      }
    } catch {
      entry = null;
    }
  }
  if (!entry) return { ok: true, pending: true, message: '' };

  const dec = await deps.store.findDecision(issueKey, who, entry.created, entry.id).catch(() => null);
  const close: EngineEvent = {
    id: eventId(entry.created, 'cl'),
    at: entry.created,
    type: 'CLOSE',
    issue: issueKey,
    changelogId: entry.id,
    closer: who,
    decisionRow: dec?.value.row ?? 8,
    ...(approvalId ? { approvalId } : {}),
    ...(dec?.value.reason ? { reason: dec.value.reason } : {}),
    source,
  };
  const m = await deps.store.mutate(now, 'approve', () => ({ add: [close] }));
  if (m.fresh.length === 0 && approvalId) {
    // Jira's own event was recorded first, without the link. The Approve names the close instead. The confirmation is
    // stamped now, at the time it is written, which is after the close (never the time the panel action began).
    const writtenAt = Math.max(deps.now(), entry.created);
    const confirm: EngineEvent = { id: eventId(writtenAt, 'pc'), at: writtenAt, type: 'APPROVE', issue: issueKey, changelogId: `pa-${eventId(writtenAt, 'x')}`, reviewer: who, cycle: binding.cycle, closeId: entry.id, source };
    await deps.store.mutate(writtenAt, 'approve', () => ({ add: [confirm] }));
  }
  if (dec) await deps.store.takeDecision(issueKey, who, entry.created, entry.id).catch(() => undefined);
  return { ok: true, message: '' };
}

async function countAsApproval(
  deps: ResolverDeps,
  state: State,
  binding: Binding,
  who: string,
  reviewers: readonly string[],
  source: Source,
  now: number,
): Promise<PanelActionResult> {
  // The confirmation names the close by its ID. It is written now, never back-dated (spec 5.4).
  const close = countableClose(state, binding.issue, who, reviewers);
  if (!close) return fail('Only the listed reviewer who closed this ticket can count it as an approval, once, for a close that passed as a person.');
  const ev: EngineEvent = {
    id: eventId(now, 'pc'),
    at: now,
    type: 'APPROVE',
    issue: binding.issue,
    changelogId: `pa-${eventId(now, 'x')}`,
    reviewer: who,
    cycle: close.cycle,
    closeId: close.changelogId,
    source,
  };
  await deps.store.appendEvents([ev], now, 'approve');
  return done('Counted as an approval for that close.');
}
