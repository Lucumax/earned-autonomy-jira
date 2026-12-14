// Pure builders for the resolver payloads. They take only engine output (a State, a golden
// path Snapshot and the decision log) and format it for the screen. Nothing here invents a
// number: every count comes from the engine. The Forge backend imports these same builders so
// the real resolvers and the local preview return identical shapes.

import {
  DAY_MS,
  STANDARD,
  cellKey,
  formatClock,
  formatDate,
  hasTime,
  isRepairCycle,
  splitCellKey,
  resolveTimeZone,
  needsYouQueue,
  texts,
  type CellState,
  type Config,
  type DecisionRecord,
  type Snapshot,
  type State,
  type TimelinePoint,
} from '../../../src/engine';
import {
  SCHEMA,
  type AgentKind,
  type AgentView,
  type BindingView,
  type CellTimelineView,
  type DecisionLogEntry,
  type LossBanner,
  type LossView,
  type PanelActions,
  type PanelLabel,
  type PanelPayload,
  type PresetView,
  type ProposalView,
  type QueueItem,
  type RosterCellView,
  type RosterPayload,
  type SeriesPoint,
  type TimelineNode,
  type ViewerView,
} from './contract';

export interface BuildContext {
  state: State;
  snapshot: Snapshot;
  config: Pick<Config, 'reviewers' | 'granters'>;
  /** Account ID to display name. */
  names: Readonly<Record<string, string>>;
  /** Agents that are scripted actors (Kestrel); every other roster agent is SAMPLE. */
  scriptedActors: readonly string[];
  viewer: ViewerView;
  source: 'FORGE' | 'PREVIEW';
  ledgerVersion: number;
  /** Short captions for the Needs-you series, by timeline step. */
  captions?: Readonly<Record<string, string>>;
  /**
   * The zone every time in the payload's text is printed in: the viewer's zone, else the site zone. Absent or unknown: UTC,
   * labelled. The snapshot's own lines are built by the caller with the same zone.
   */
  timeZone?: string | null;
}

const nameOf = (ctx: BuildContext, id: string | null | undefined): string => (id ? (ctx.names[id] ?? id) : 'someone');
const kindOf = (ctx: BuildContext, id: string): AgentKind => (ctx.scriptedActors.includes(id) ? 'SCRIPTED ACTOR' : 'SAMPLE');

/** "about 1 in 5", from the Standard spot-check rule (first byte below 51 of 256). */
export function spotCheckText(): string {
  const rule = STANDARD.spotCheck;
  if (rule.kind !== 'hmac') return 'fixed spot checks';
  return `about 1 in ${Math.round(256 / rule.belowOf256)}`;
}

/** Same sentence the grant record keeps (spec 5.5). */
export function acceptedRiskText(n: number): string {
  return texts.acceptedRiskText(n);
}

function presetView(state: State, snapshot: Snapshot): PresetView {
  return {
    name: state.presetName,
    n: state.n,
    countLabel: snapshot.countLabel,
    spotCheckText: spotCheckText(),
    simulated: state.presetName === 'Demo',
  };
}

function currentCell(state: State, agentId: string, typeId: string): CellState | undefined {
  const dep = state.currentDeployments[agentId];
  return dep ? state.cells[cellKey(agentId, dep, typeId)] : undefined;
}

function lossText(state: State, agentName: string, cell: CellState, timeZone?: string | null): LossView | null {
  const l = cell.lastLoss;
  if (!l || cell.status === 'TRUSTED') return null;
  const text =
    l.cause === 'NEW_VERSION'
      ? texts.newVersionText(agentName, l.version)
      : texts.lostTrustText(l.issue, l.cause, l.at, timeZone);
  void state;
  return { cause: l.cause, issue: l.issue, at: l.at, detail: lossDetail(l, timeZone), text };
}

// ---------------------------------------------------------------- roster

/** The most points the chart shows; older ones drop off the left. */
const MAX_SERIES = 8;

/** Live step names that only say who wrote the point. Grants, reopens, declared versions and the synthetic "now" end point keep their own name. */
const INFERRED: ReadonlySet<string> = new Set(['bind', 'close', 'approve', 'reconcile', 'event', 'release', 'reset']);

/** The loss causes that make each loss-naming step true. */
const LOSS_STEPS: Readonly<Record<string, readonly string[]>> = {
  reopen: ['REOPEN', 'STAFF_REOPEN'],
  declare: ['NEW_VERSION'],
  expired: ['EXPIRED'],
  spot: ['SPOT_CHECK_FAILED'],
  resolution: ['RESOLUTION_CHANGE'],
};

/** A loss of trust the record knows of: when it happened, why, and on which ticket. */
export interface LossMark {
  at: number;
  cause: string;
  issue?: string | null;
  /** The agent and ticket type the loss was on. Absent: not known (a hand-made mark in a test). A new version is on every type of its agent (typeId absent). */
  agentId?: string;
  typeId?: string;
}

/** The losses on the charted agent and ticket type only: another cell's reopen never labels this cell's chart (LIVEFIX R2 F3). */
export function focusLosses(marks: readonly LossMark[], agentId: string | undefined, typeId: string | undefined): LossMark[] {
  return marks.filter((m) => m.agentId === agentId && (m.typeId === undefined || m.typeId === typeId));
}

/** The step name for a drop from Trusted, from the losses that happened in that interval. Only a reopen is called a reopen. */
function lossStep(causes: ReadonlySet<string>): string {
  if (causes.has('REOPEN') || causes.has('STAFF_REOPEN')) return 'reopen';
  if (causes.has('NEW_VERSION')) return 'declare';
  if (causes.has('EXPIRED')) return 'expired';
  if (causes.has('SPOT_CHECK_FAILED')) return 'spot';
  if (causes.has('RESOLUTION_CHANGE')) return 'resolution';
  return 'lost';
}

/**
 * What a stored point really was, from what changed since the point before it. Two writers record one move (the panel and
 * Jira's event) under different step names, so the name alone cannot caption the chart. Null: nothing the chart shows changed.
 * A drop from Trusted is named from the losses recorded in that interval (a reopen needs a reopen), never guessed from the drop.
 */
function stepOf(p: TimelinePoint, before: TimelinePoint | null, losses: readonly LossMark[]): string | null {
  if (before === null) {
    // The first stored point has nothing before it to compare with: a caption that names a loss still needs a matching loss in the record at or before it.
    const named = LOSS_STEPS[p.step];
    return named && !losses.some((l) => l.at <= p.at && named.includes(l.cause)) ? 'now' : p.step;
  }
  const inside = losses.filter((l) => l.at > before.at && l.at <= p.at);
  const evidence = LOSS_STEPS[p.step];
  // A caption that names a loss needs that loss in the record, on the charted cell, in this interval; otherwise the point is just "Now".
  if (evidence) return inside.some((l) => evidence.includes(l.cause)) ? p.step : 'now';
  const present = p.step === 'now'; // the point added from the present state (withCurrentPoint)
  if (!INFERRED.has(p.step) && !present) return p.step;
  if (before.kestrelVpn === 'TRUSTED' && p.kestrelVpn !== 'TRUSTED') {
    // The present-state point only takes a cause that is an event in the record (not an expiry, which is read off the clock).
    const events = present ? inside.filter((l) => l.cause !== 'EXPIRED') : inside;
    return present && events.length === 0 ? 'now' : lossStep(new Set(events.map((l) => l.cause)));
  }
  if (before.kestrelVpn !== 'TRUSTED' && p.kestrelVpn === 'TRUSTED') return 'grant';
  if (p.reviewsNoLongerDone > before.reviewsNoLongerDone) return 'close';
  if (p.kestrelVpnStreak > before.kestrelVpnStreak) return 'approve';
  // Fewer or more tickets waiting is evidence only for a point an event wrote; the present-state point cannot say why.
  if (present) return 'now';
  if (p.needsYou > before.needsYou) return 'bind';
  if (p.needsYou < before.needsYou) return 'left';
  return null;
}

/**
 * One chart point per run of the same activity. The live record keeps a point per ticket, so 44 tickets started in a row
 * would otherwise be 44 dots with 44 numbers. A run is shown at its last point, so its number is the real count.
 */
export function mergeRuns(pts: readonly TimelinePoint[], losses: readonly LossMark[] = []): TimelinePoint[] {
  const out: TimelinePoint[] = [];
  let before: TimelinePoint | null = null;
  for (const p of pts) {
    const step = stepOf(p, before, losses);
    const run = out[out.length - 1];
    if (run && (step === null || step === run.step)) out[out.length - 1] = { ...p, step: run.step };
    else out.push({ ...p, step: step ?? p.step });
    before = p;
  }
  return out;
}

/** Every loss the state knows of: the loss signals, and the expiries (which are read off the cells, not signalled). */
export function lossMarks(state: State): LossMark[] {
  const marks: LossMark[] = [];
  for (const sig of state.signals) {
    if (sig.kind !== 'LOSS') continue;
    const c = splitCellKey(sig.cellKey);
    marks.push({ at: sig.at, cause: sig.cause, issue: sig.issue, agentId: c.agentId, typeId: c.ticketTypeId });
  }
  for (const c of Object.values(state.cells)) if (c.lastLoss && c.lastLoss.cause === 'EXPIRED') marks.push({ at: c.lastLoss.at, cause: 'EXPIRED', issue: null, agentId: c.agentId, typeId: c.ticketTypeId });
  for (const d of state.deployments) if (d.seq > 1) marks.push({ at: d.declaredAt, cause: 'NEW_VERSION', issue: null, agentId: d.agentId });
  return marks;
}

function buildSeries(ctx: BuildContext): SeriesPoint[] {
  const { snapshot, state } = ctx;
  // The chart follows one cell (the first scripted agent, the first ticket type: what the store records); only its own losses label it.
  // T1-FIX4 (SPEC 5.7): on Standard, a loss on a ticket the bound agent never submitted gets the generic cause and no ticket, so no chart caption names it or its spot check.
  // The Demo's fixed spot checks are public and keep their marks.
  const hideUnsubmitted = state.preset.spotCheck.kind !== 'fixed';
  const marks = focusLosses(lossMarks(state), ctx.scriptedActors[0] ?? state.roster[0]?.id, state.ticketTypes[0]?.id).map((m) =>
    hideUnsubmitted && m.issue && !agentSubmittedIssue(state, m.agentId ?? '', m.issue) ? { ...m, cause: HIDDEN_LOSS_CAUSE, issue: null } : m,
  );
  const pts = mergeRuns(snapshot.timeline.filter((p) => p.step !== 'load'), marks);
  const out: SeriesPoint[] = [];
  let prev = null as (typeof pts)[number] | null;
  const focusAgent = ctx.scriptedActors[0] ?? state.roster[0]?.id;
  const agentLabel = (focusAgent ? ctx.names[focusAgent] : undefined) ?? 'Agent';
  for (const p of pts) {
    let caption = ctx.captions?.[p.step] ?? '';
    if (p.step === 'load' || caption === '') caption = '';
    const dCloses = prev ? p.reviewsNoLongerDone - prev.reviewsNoLongerDone : p.reviewsNoLongerDone;
    const dStreak = prev ? p.kestrelVpnStreak - prev.kestrelVpnStreak : p.kestrelVpnStreak;
    const reopenMark = prev !== null ? reopenIn(marks, prev.at, p.at) : null;
    const lossIssue = reopenMark?.issue ?? null;
    // Who the record says reopened it (a requester or a staff reviewer); never an account ID or a person's name.
    // A later reopen of the same ticket replaces the record, so a mismatch in time falls back to "after the reopen".
    const rec = lossIssue ? state.bindings[lossIssue]?.reopen : null;
    // Named by role and ticket, not by person: one account can play several roles on a test site, and the
    // roster and refusal text already say "HELP-164 was reopened by its requester" (Dec 10 live take).
    const role = rec && reopenMark && rec.at === reopenMark.at ? rec.by : null;
    const reopenText =
      role === 'REQUESTER' && lossIssue ? `${lossIssue}'s requester reopens` : role === 'STAFF' && lossIssue ? `a reviewer reopens ${lossIssue}` : 'the reopen';
    caption = caption
      .replace('{closes}', String(dCloses))
      .replace('{approves}', String(dStreak))
      .replace('{agent}', agentLabel)
      .replace('{reopen}', reopenText)
      .replace('{loss}', lossIssue ?? 'A ticket')
      .replace(/^after 1 approvals$/, 'after 1 approval')
      .replace(/^1 Approves$/, '1 Approve')
      .replace(/^1 Trusted closes$/, '1 Trusted close');
    const lossSince = prev !== null && marks.some((m) => m.at <= p.at && m.at > prev!.at && m.cause !== 'EXPIRED');
    out.push({ at: p.at, value: p.needsYou, tone: lossSince ? 'loss' : 'normal', caption });
    prev = p;
  }
  return out.slice(-MAX_SERIES);
}

/** The reopen in this interval, on the charted cell. A reopen outside the interval is never named. */
function reopenIn(marks: readonly LossMark[], from: number, to: number): LossMark | null {
  const inside = marks.filter((m) => (m.cause === 'REOPEN' || m.cause === 'STAFF_REOPEN') && m.issue && m.at > from && m.at <= to);
  return inside.length > 0 ? (inside[inside.length - 1] as LossMark) : null;
}

function whyWaits(ctx: BuildContext, ticketCell: CellState | undefined, t: { spotCheck: boolean; label: string; worker: string; ticketTypeId: string }): string {
  const { state } = ctx;
  const agent = nameOf(ctx, t.worker);
  const typeName = state.ticketTypes.find((x) => x.id === t.ticketTypeId)?.name ?? t.ticketTypeId;
  if (t.label === 'Spot check') return texts.SPOT_CHECK_TEXT;
  if (ticketCell?.lastLoss && ticketCell.status !== 'TRUSTED') {
    const l = ticketCell.lastLoss;
    if (l.issue !== null && !agentSubmittedIssue(state, t.worker, l.issue)) return GENERIC_LOSS_REASON; // T1-FIX3
    return l.cause === 'NEW_VERSION' ? texts.newVersionText(agent, l.version) : texts.lostTrustText(l.issue, l.cause, l.at, ctx.timeZone);
  }
  return texts.notTrustedText(agent, typeName);
}

/**
 * SPEC 5.7 / A13.2: the spot-check flag, its label and styling, and spot-specific history reach the browser only after the bound agent itself submitted.
 * The state says so with `submitted` (false after a reopen or a send-back) and `sentToReview` (a handoff or type change also sets `submitted`, and the state
 * cannot tell that from an agent submission afterwards). Where it cannot tell, hide.
 */
export const agentSubmitted = (t: { submitted: boolean; sentToReview: boolean }): boolean => t.submitted && !t.sentToReview;

/** The one reason a loss gets while the ticket it names has no saved bound-agent decision (T1-FIX2, fix 1): no ticket key, no draw. Same text as the read-only tool. */
export const GENERIC_LOSS_REASON = 'Needs review again: a reviewer sent work back.';
/** A cause outside the engine's list: the roster tile's plain-words switch (format.ts plainLoss) falls to its default, so no cause names a spot check or a reopen. */
const HIDDEN_LOSS_CAUSE = 'SENT_BACK' as LossView['cause'];

/** A fixed-template line whose "Needs review again: ..." sentence names one of these tickets: the sentence becomes the generic one (the status words before it stay). */
function withoutLossDetail(line: string, issues: readonly string[]): string {
  const marker = line.indexOf('Needs review again:');
  const up = line.toUpperCase();
  return marker >= 0 && issues.some((i) => up.includes(i.toUpperCase())) ? `${line.slice(0, marker)}${GENERIC_LOSS_REASON}` : line;
}

/**
 * T1-FIX3 (SPEC 5.7, A13.2): has the bound agent ITSELF submitted this ticket? True only for its own move to review (the state's `submitted`, not a handoff's),
 * a close recorded under its own name (`closer`, not the person who closed what it was bound to), or a saved gate decision under its name. A person's close,
 * approval, handoff, reopen or send-back never counts. Where the record cannot tell, false (hide). One predicate for the panel, the roster and the read-only tool.
 */
export function agentSubmittedIssue(state: State, agentId: string, issue: string, decisions: readonly { issue: string; closer: string | null }[] = []): boolean {
  const t = state.tickets[issue];
  if (t !== undefined && t.worker === agentId && agentSubmitted(t)) return true;
  // The Demo's spot checks are a fixed, public list (rule kind 'fixed'), so there is no secret draw to protect there, and the state cannot show an earlier
  // submission once a reopen has cleared it: a close recorded against the agent's binding still releases the Demo's text, as it did. Standard (a secret HMAC draw) needs the agent's own close.
  const demoFixture = state.preset.spotCheck.kind === 'fixed';
  if (state.evidence.some((e) => e.issue === issue && e.worker === agentId && (demoFixture || e.closer === agentId))) return true;
  return decisions.some((d) => d.issue === issue && d.closer === agentId);
}

export function buildRosterPayload(ctx: BuildContext): RosterPayload {
  const { state, snapshot } = ctx;
  const agents: AgentView[] = state.roster.map((a) => ({
    id: a.id,
    name: a.displayName,
    version: state.deployments.find((d) => d.id === state.currentDeployments[a.id])?.version ?? a.version,
    kind: kindOf(ctx, a.id),
  }));

  const hiddenLossIssues: string[] = [];
  const cells: RosterCellView[] = snapshot.roster.map((row) => {
    const cell = currentCell(state, row.agentId, row.ticketTypeId);
    const dep = state.currentDeployments[row.agentId] ?? '';
    const key = cellKey(row.agentId, dep, row.ticketTypeId);
    const sample =
      state.evidence.some((e) => e.source === 'SEED' && e.worker === row.agentId && e.ticketTypeId === row.ticketTypeId) ||
      cell?.grant?.source === 'SEED';
    void key;
    const loss = cell ? lossText(state, row.agentName, cell, ctx.timeZone) : null;
    // T1-FIX3: a loss naming a ticket the bound agent never submitted carries no ticket and no spot wording, here and in every snapshot line (the roster holds no
    // logged decisions, so only a submission the state shows releases it). The status word stays true.
    const lossHidden = loss !== null && loss.issue !== null && !agentSubmittedIssue(state, row.agentId, loss.issue);
    if (lossHidden && loss.issue !== null) hiddenLossIssues.push(loss.issue);
    return {
      ...row,
      line: lossHidden && loss.issue !== null ? withoutLossDetail(row.line, [loss.issue]) : row.line,
      loss: lossHidden && loss !== null ? { cause: HIDDEN_LOSS_CAUSE, issue: null, at: loss.at, detail: 'a reviewer sent work back', text: GENERIC_LOSS_REASON } : loss,
      grantedBy: cell?.grant ? nameOf(ctx, cell.grant.grantedBy) : null,
      grantedAt: cell?.grant ? cell.grant.at : null,
      sample,
    };
  });

  const queue: QueueItem[] = needsYouQueue(state, snapshot.at).map((q) => {
    const t = state.tickets[q.issue]!;
    const cell = currentCell(state, q.worker, q.ticketTypeId);
    const shown = agentSubmitted(t);
    const label = shown ? q.label : 'Needs review';
    return {
      issue: q.issue,
      ticketTypeId: q.ticketTypeId,
      typeName: state.ticketTypes.find((x) => x.id === q.ticketTypeId)?.name ?? q.ticketTypeId,
      worker: q.worker,
      workerName: nameOf(ctx, q.worker),
      label,
      spotCheck: shown && q.spotCheck,
      spotCheckLabel: shown ? q.spotCheckLabel : null,
      stage: t.stage,
      waitingSince: q.waitingSince,
      waitMs: q.waitMs,
      reason: whyWaits(ctx, cell, { ...q, label }),
    };
  });

  const proposals: ProposalView[] = [];
  for (const row of snapshot.roster) {
    const cell = currentCell(state, row.agentId, row.ticketTypeId);
    if (!cell || !cell.proposal || cell.status === 'TRUSTED') continue;
    proposals.push({
      agentId: row.agentId,
      agentName: row.agentName,
      ticketTypeId: row.ticketTypeId,
      typeName: row.typeName,
      deploymentId: cell.deploymentId,
      n: cell.proposal.n,
      keys: [...cell.proposal.keys],
      acceptedRisk: acceptedRiskText(cell.proposal.n),
      ledgerVersion: ctx.ledgerVersion,
    });
  }

  const shownLines = snapshot.lines.map((l) => withoutLossDetail(l, hiddenLossIssues));

  return {
    schema: SCHEMA,
    source: ctx.source,
    asOf: snapshot.at,
    timeZone: resolveTimeZone(ctx.timeZone),
    viewer: ctx.viewer,
    preset: presetView(state, snapshot),
    agents,
    ticketTypes: state.ticketTypes.map((t) => ({ id: t.id, name: t.name })),
    counters: { ...snapshot.counters },
    series: buildSeries(ctx),
    cells,
    queue,
    proposals,
    lines: shownLines,
    snapshot: { ...snapshot, roster: snapshot.roster.map((r, i) => ({ ...r, line: (cells[i] as RosterCellView).line })), kestrelVpn: { ...snapshot.kestrelVpn, line: withoutLossDetail(snapshot.kestrelVpn.line, hiddenLossIssues) }, lines: shownLines },
  };
}

// ---------------------------------------------------------------- panel

function lossDetail(l: NonNullable<CellState['lastLoss']>, timeZone?: string | null): string {
  // A malformed stored time (outside Date's range) leaves the time out of the line.
  const clock = hasTime(l.at) ? `, ${formatClock(l.at, timeZone)}` : '';
  switch (l.cause) {
    case 'REOPEN':
      return `${l.issue} reopened by requester${clock}`;
    case 'STAFF_REOPEN':
      return `${l.issue} reopened by a reviewer${clock}`;
    case 'RESOLUTION_CHANGE':
      return `A person changed the resolution of ${l.issue}${clock}`;
    case 'SPOT_CHECK_FAILED':
      return `${l.issue} failed a spot check${clock}`;
    case 'NEW_VERSION':
      return `An admin declared a new version${l.version ? ` (${l.version})` : ''}${clock}`;
    case 'EXPIRED':
      return `The grant expired${hasTime(l.at) ? ` on ${formatDate(l.at, timeZone)}` : ''}`;
  }
}

function lossCaption(l: { cause: string; issue: string | null }): string {
  switch (l.cause) {
    case 'REOPEN':
      return `${l.issue} reopened`;
    case 'STAFF_REOPEN':
      return `${l.issue} reopened by a reviewer`;
    case 'RESOLUTION_CHANGE':
      return `Resolution of ${l.issue} changed`;
    case 'SPOT_CHECK_FAILED':
      return `${l.issue} failed a spot check`;
    case 'EXPIRED':
      return 'Grant expired';
    default:
      return 'Trust lost';
  }
}

/** The cell's story, from engine signals, grants and evidence, across all deployments of the agent. */
export function buildCellTimeline(ctx: BuildContext, agentId: string, typeId: string, decided: (issue: string) => boolean = () => true): CellTimelineView {
  const { state } = ctx;
  const agent = nameOf(ctx, agentId);
  const typeName = state.ticketTypes.find((t) => t.id === typeId)?.name ?? typeId;
  const deps = state.deployments.filter((d) => d.agentId === agentId).sort((a, b) => a.seq - b.seq);
  const depIds = new Set(deps.map((d) => d.id));
  const keys = new Set(deps.map((d) => cellKey(agentId, d.id, typeId)));

  type Item = { at: number; rank: number; node: TimelineNode | { kind: 'close' } };
  const items: Item[] = [];

  const voided = new Set<string>();
  for (const s of state.signals) if (s.kind === 'VOID_CREDIT' && keys.has(s.cellKey)) voided.add(`${s.cellKey}|${s.issue}`);
  const credits = state.signals
    .filter((s) => s.kind === 'CREDIT' && keys.has(s.cellKey) && s.finalAt <= state.asOf && !voided.has(`${s.cellKey}|${s.issue}`))
    .sort((a, b) => a.at - b.at || a.seq - b.seq);
  for (const c of credits) if (c.kind === 'CREDIT') items.push({ at: c.at, rank: 0, node: { kind: 'credit', level: 0, at: c.at, issue: c.issue } });
  for (const g of state.grants) if (keys.has(g.cellKey)) items.push({ at: g.at, rank: 1, node: { kind: 'grant', at: g.at, by: nameOf(ctx, g.grantedBy) } });
  for (const e of state.evidence)
    if (e.decisionRow === 5 && e.source !== 'SEED' && e.worker === agentId && e.ticketTypeId === typeId && e.deploymentId && depIds.has(e.deploymentId))
      items.push({ at: e.at, rank: 2, node: { kind: 'close' } });
  for (const s of state.signals)
    if (s.kind === 'LOSS' && keys.has(s.cellKey) && s.cause !== 'NEW_VERSION')
      items.push({ at: s.at, rank: 3, node: s.issue !== null && !decided(s.issue) ? { kind: 'loss', at: s.at, issue: null, caption: 'Trust lost' } : { kind: 'loss', at: s.at, issue: s.issue, caption: lossCaption(s) } });
  for (const d of deps) if (d.seq > 1) items.push({ at: d.declaredAt, rank: 4, node: { kind: 'declared', at: d.declaredAt, version: d.version } });
  items.sort((a, b) => a.at - b.at || a.rank - b.rank);

  const nodes: TimelineNode[] = [];
  let level = 0;
  let run: { count: number; from: number; to: number } | null = null;
  const flush = () => {
    if (run) nodes.push({ kind: 'closes', ...run });
    run = null;
  };
  for (const it of items) {
    const n = it.node;
    if (n.kind === 'close') {
      run = run ? { count: run.count + 1, from: run.from, to: it.at } : { count: 1, from: it.at, to: it.at };
      continue;
    }
    flush();
    if (n.kind === 'credit') {
      level += 1;
      nodes.push({ ...n, level });
    } else {
      if (n.kind === 'loss' || n.kind === 'declared') level = 0;
      nodes.push(n);
    }
  }
  flush();

  const cell = currentCell(state, agentId, typeId);
  const status = cell?.status ?? 'NEEDS_REVIEW';
  return {
    title: `${agent} · ${typeName}`,
    agentName: agent,
    typeName,
    n: state.n,
    streak: cell?.streak ?? 0,
    status,
    nodes,
    endLabel: status === 'TRUSTED' ? 'Trusted' : status === 'PAUSED' ? 'Paused' : status === 'HOLD' ? 'Hold' : 'Needs review',
  };
}

function emptyPanel(ctx: BuildContext, issueKey: string): PanelPayload {
  return {
    schema: SCHEMA,
    source: ctx.source,
    asOf: ctx.snapshot.at,
    timeZone: resolveTimeZone(ctx.timeZone),
    issueKey,
    known: false,
    viewer: ctx.viewer,
    label: null,
    stageText: 'Earned Autonomy has no record for this request. It records a request when an agent first works on it.',
    stage: null,
    binding: null,
    loss: null,
    lastDecision: null,
    decisionHistorical: false,
    decisionHistory: [],
    cellLine: null,
    timeline: null,
    actions: { approve: false, approveWithChanges: false, sendBack: false, closeAfterFixing: false, countAsApproval: false, note: null },
    countLabel: ctx.snapshot.countLabel,
    simulated: ctx.state.presetName === 'Demo',
  };
}

/** `decisions`: every close decision logged for this issue, oldest first. */
export type LoggedDecision = DecisionRecord & { at?: number | null; step?: string | null };

export function buildPanelPayload(ctx: BuildContext, issueKey: string, decisions: readonly LoggedDecision[]): PanelPayload {
  const { state } = ctx;
  const ticket = state.tickets[issueKey];
  const binding = state.bindings[issueKey];
  if (!ticket || !binding) return emptyPanel(ctx, issueKey);

  const agentId = binding.worker;
  const typeId = ticket.ticketTypeId;
  const typeName = state.ticketTypes.find((t) => t.id === typeId)?.name ?? typeId;
  const agentName = nameOf(ctx, agentId);
  const cell = currentCell(state, agentId, typeId);
  const dep = state.deployments.find((d) => d.id === binding.deploymentId);

  // The actual close: a later Done to Done move (decision row 1) is logged too, but it is not who closed the request or on whose approval.
  const issueEvidence = [...state.evidence].reverse().filter((e) => e.issue === issueKey);
  const lastEvidence = issueEvidence.find((e) => e.decisionRow !== 1) ?? issueEvidence[0] ?? null;
  // The agent closed this ticket on its own authority in an earlier cycle and its requester reopened it: the agent's fix failed,
  // so a person's close now repairs it. That close is not an approval of the agent's work and is never offered as one.
  const repairCycle = isRepairCycle(binding);
  const fixFailed = ticket.stage === 'CLOSED' && lastEvidence !== null && lastEvidence.decisionRow !== 5 && repairCycle;
  let label: PanelLabel | null = null;
  let stageText = '';
  switch (ticket.stage) {
    case 'IN_PROGRESS':
      stageText = ticket.submitted ? `${agentName} is working on it again.` : `${agentName} is still working on it. The label appears when it submits.`;
      label = ticket.submitted ? ticket.label : null;
      break;
    case 'READY_FOR_REVIEW':
      stageText = ticket.label === 'Trusted close' ? `${agentName} is Trusted for ${typeName} and may close this itself.` : 'Ready for review. A listed reviewer closes it.';
      label = ticket.label;
      break;
    case 'REOPENED':
      // Who reopened it comes from the record: a reviewer's reopen is not the requester's (seen live, HELP-130, Dec 10).
      stageText = `${binding.reopen?.by === 'STAFF' ? 'Reopened by a reviewer' : binding.reopen?.by === 'REQUESTER' ? 'Reopened by the requester' : 'Reopened'}. A listed reviewer closes it.`;
      label = 'Needs review';
      break;
    case 'CLOSED': {
      const byAgent = lastEvidence?.decisionRow === 5;
      label = byAgent ? 'Trusted close' : 'Needs review';
      stageText = byAgent
        ? `Closed by ${agentName}. Counts as a Trusted close.`
        : fixFailed
          ? `Closed by ${nameOf(ctx, lastEvidence?.closer)}. ${agentName}'s future ${typeName} tickets require review.`
        : // "after review" only when an Approve is behind this close: one the close carried, or a credit the record holds for it.
          lastEvidence?.approvalId !== undefined || state.signals.some((x) => x.kind === 'CREDIT' && x.issue === issueKey && x.cycle === (lastEvidence?.cycle ?? -1))
          ? `Closed by ${nameOf(ctx, lastEvidence?.closer)} after review.`
          : `Closed by ${nameOf(ctx, lastEvidence?.closer)}.`;
      break;
    }
  }

  // T1-FIX2 fix 1, T1-FIX3: a loss that names a ticket shows its specific reason (a key, a spot check) only once the bound agent itself has submitted that ticket
  // (agentSubmittedIssue: its own move to review, a close under its own name, or a logged gate decision under its name; the panel holds the logged decisions of the ticket it shows only).
  const decided = (issue: string): boolean => agentSubmittedIssue(state, agentId, issue, decisions);
  const cellNow = cell;
  let loss: LossBanner | null = null;
  const lossHidden = cellNow?.lastLoss?.issue != null && !decided(cellNow.lastLoss.issue);
  if (cellNow && cellNow.status !== 'TRUSTED' && cellNow.lastLoss && cellNow.reasons.some((r) => r.code !== 'NOT_YET_TRUSTED')) {
    loss = { headline: `${agentName}'s ${typeName} tickets need review again.`, detail: lossHidden ? GENERIC_LOSS_REASON : lossDetail(cellNow.lastLoss, ctx.timeZone) };
  }
  const lossIssue = cellNow?.lastLoss?.issue ?? null;
  const rosterLine = ctx.snapshot.roster.find((r) => r.agentId === agentId && r.ticketTypeId === typeId)?.line ?? null;
  const cellLine = rosterLine !== null && lossHidden && lossIssue !== null ? withoutLossDetail(rosterLine, [lossIssue]) : rosterLine;

  const requester = nameOf(ctx, binding.requesterId);
  const hideSpot = !agentSubmitted(ticket);
  const bindingView: BindingView = {
    workerId: agentId,
    workerName: agentName,
    workerKind: kindOf(ctx, agentId),
    version: dep?.version ?? '',
    ticketTypeId: typeId,
    typeName,
    requesterName: requester,
    cycle: binding.cycle,
    // SPEC 5.7 / A13.2: the spot check shows only once the bound agent itself submits (agentSubmitted). Until then the choice is not sent at all,
    // so no viewer's browser ever holds it: not after a person's close and reopen, a handoff, or a send-back.
    spotCheck: hideSpot ? false : ticket.spotCheck,
    spotCheckLabel: hideSpot ? null : ticket.spotCheckLabel,
  };

  // Reviewer buttons. The viewer's identity comes from the host (Forge context), never from input.
  const v = ctx.viewer;
  const listed = (ctx.config.reviewers[typeId] ?? []).includes(v.accountId);
  const isRequester = v.accountId === binding.requesterId;
  const waiting = ticket.stage === 'READY_FOR_REVIEW' || ticket.stage === 'REOPENED';
  let note: string | null = null;
  if (waiting && !listed) note = 'Only a listed reviewer for this ticket type can approve.';
  if (waiting && listed && isRequester) {
    // On a repair the person's close is not an approval (story loop 3): say what happens next.
    note = repairCycle
      ? 'You filed this request. Another listed reviewer must close it after the fix.'
      : 'You filed this request, so a different reviewer must approve it.';
  }
  const canAct = waiting && listed && !isRequester;
  // The agent's own close failed on this ticket: the person's close repairs it and earns the agent no credit, so Approve is not on offer.
  const repair = waiting && repairCycle;
  const creditedThisCycle = state.signals.some((s) => s.kind === 'CREDIT' && s.issue === issueKey && s.cycle === (lastEvidence?.cycle ?? -1));
  const countAsApproval =
    ticket.stage === 'CLOSED' &&
    !fixFailed &&
    lastEvidence !== null &&
    lastEvidence.decisionRow === 3 &&
    !!lastEvidence.closer &&
    (ctx.config.reviewers[typeId] ?? []).includes(lastEvidence.closer) &&
    listed &&
    !isRequester &&
    !creditedThisCycle;
  const actions: PanelActions = {
    approve: canAct && !repair,
    approveWithChanges: canAct && !repair,
    sendBack: canAct,
    closeAfterFixing: canAct && repair,
    countAsApproval,
    note,
  };

  const mine: DecisionLogEntry[] = decisions
    .filter((d) => d.issue === issueKey && (!hideSpot || (d.code !== 'SPOT_CHECK' && d.decisionRow !== 6)))
    .map((d) => ({ ...d, closerName: nameOf(ctx, d.closer), at: d.at ?? null, step: d.step ?? null }));
  const last = mine[mine.length - 1] ?? null;
  return {
    schema: SCHEMA,
    source: ctx.source,
    asOf: ctx.snapshot.at,
    timeZone: resolveTimeZone(ctx.timeZone),
    issueKey,
    known: true,
    viewer: v,
    label,
    stageText,
    stage: ticket.stage,
    binding: bindingView,
    loss,
    lastDecision: last,
    // A pass for a ticket that is open again is past. So is a refusal for a ticket that was closed after it: the close is the latest fact.
    decisionHistorical: last !== null && (last.pass ? ticket.stage !== 'CLOSED' : ticket.stage === 'CLOSED' && lastEvidence !== null && (last.at === null || lastEvidence.at > last.at)),
    decisionHistory: [...mine].reverse(),
    cellLine,
    timeline: buildCellTimeline(ctx, agentId, typeId, decided),
    actions,
    fixFailed,
    countLabel: ctx.snapshot.countLabel,
    simulated: state.presetName === 'Demo',
  };
}

export { DAY_MS };
