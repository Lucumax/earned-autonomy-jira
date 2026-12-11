// The resolver payload contract between the Forge backend worker and this UI.
// The backend resolvers `getRoster`, `getPanel` and `panelAction` return exactly these shapes.
// Engine types are imported by relative path, never copied, so they cannot drift.
// Builders for these payloads live in ./payload.ts and take only engine output, so the
// backend (and the local preview) build them from the same engine state.

import type {
  DecisionRecord,
  LossCause,
  QueueRow,
  RosterRow,
  Snapshot,
  Stage,
  Status,
  TicketView,
} from '../../../src/engine';

export type { DecisionRecord, LossCause, QueueRow, RosterRow, Snapshot, Stage, Status, TicketView };

export const SCHEMA = 'ea.ui.v1' as const;

export type AgentKind = 'SCRIPTED ACTOR' | 'SAMPLE' | 'LIVE';

export interface ViewerView {
  accountId: string;
  name: string;
  /** A listed reviewer for at least one ticket type. */
  canReview: boolean;
  /** On the may-grant list. */
  canGrant: boolean;
}

export interface AgentView {
  id: string;
  name: string;
  version: string;
  kind: AgentKind;
}

export interface LossView {
  cause: LossCause;
  issue: string | null;
  /** Epoch ms UTC. */
  at: number;
  /** Short form for tiles and banners, for example "HELP-41 reopened by requester, 9:02". */
  detail: string;
  /** Fixed-template engine text, for example "Needs review again: HELP-41 was reopened by its requester at 9:02." */
  text: string;
}

/** One cell of the roster grid: the engine row plus the facts the tile needs. */
export interface RosterCellView extends RosterRow {
  loss: LossView | null;
  grantedBy: string | null;
  grantedAt: number | null;
  /** The cell's evidence includes seeded (SAMPLE) rows. */
  sample: boolean;
}

export interface QueueItem {
  issue: string;
  ticketTypeId: string;
  typeName: string;
  worker: string;
  workerName: string;
  label: QueueRow['label'];
  spotCheck: boolean;
  spotCheckLabel: string | null;
  stage: Stage;
  waitingSince: number;
  waitMs: number;
  /** Fixed-template reason the ticket waits. */
  reason: string;
}

export interface ProposalView {
  agentId: string;
  agentName: string;
  ticketTypeId: string;
  typeName: string;
  deploymentId: string;
  n: number;
  keys: string[];
  /** The accepted-risk sentence the grant record keeps (spec 5.5). */
  acceptedRisk: string;
  /** Pass back to panelAction `grant` as `ledgerVersion` (the 5.5 version check). */
  ledgerVersion: number;
}

export interface SeriesPoint {
  at: number;
  value: number;
  /** `loss` when a loss of trust or a declared version happened since the previous point. */
  tone: 'normal' | 'loss';
  /** Short caption of what moved the number, for the chart axis. */
  caption: string;
}

export interface PresetView {
  name: 'Standard' | 'Demo';
  n: number;
  countLabel: string;
  /** Standard, for the tile: "about 1 in 5". */
  spotCheckText: string;
  simulated: boolean;
}

export interface RosterPayload {
  schema: typeof SCHEMA;
  source: 'FORGE' | 'PREVIEW';
  asOf: number;
  /** The zone every time in this payload's text is printed in (IANA name, or UTC). The Agents page formats its own times in it too. */
  timeZone: string;
  viewer: ViewerView;
  preset: PresetView;
  agents: AgentView[];
  ticketTypes: { id: string; name: string }[];
  counters: { needsYou: number; reviewsNoLongerDone: number };
  /** Needs-you series from engine snapshots, oldest first. */
  series: SeriesPoint[];
  cells: RosterCellView[];
  queue: QueueItem[];
  proposals: ProposalView[];
  /** Fixed-template engine lines, the same text every surface prints. */
  lines: string[];
  /** The raw engine snapshot this payload was built from. */
  snapshot: Snapshot;
}

// ---------------------------------------------------------------- issue panel

/** A logged close decision with the facts a reader needs to place it in time. */
export interface DecisionLogEntry extends DecisionRecord {
  /** Display name of the closer. */
  closerName: string;
  /** Epoch ms UTC of the decision, or null when the log carries none. */
  at: number | null;
  /** Golden-path step (preview only), else null. */
  step: string | null;
}

export type PanelLabel = 'Needs review' | 'Spot check' | 'Trusted close';

export interface BindingView {
  workerId: string;
  workerName: string;
  workerKind: AgentKind;
  version: string;
  ticketTypeId: string;
  typeName: string;
  requesterName: string;
  cycle: number;
  spotCheck: boolean;
  spotCheckLabel: string | null;
}

export interface LossBanner {
  headline: string;
  detail: string;
}

export type TimelineNode =
  | { kind: 'credit'; level: number; at: number; issue: string }
  | { kind: 'grant'; at: number; by: string }
  | { kind: 'closes'; count: number; from: number; to: number }
  | { kind: 'loss'; at: number; issue: string | null; caption: string }
  | { kind: 'declared'; at: number; version: string };

export interface CellTimelineView {
  title: string;
  agentName: string;
  typeName: string;
  n: number;
  streak: number;
  status: Status;
  nodes: TimelineNode[];
  /** Text at the right end of the line: "Needs review", "Trusted". */
  endLabel: string;
}

export interface PanelActions {
  approve: boolean;
  approveWithChanges: boolean;
  sendBack: boolean;
  /** The agent's own close of this ticket was reopened: the person closes it after fixing, as themselves, and the agent earns no approval credit. */
  closeAfterFixing: boolean;
  /** Spec 5.4: a native close without the panel Approve; one click counts it. */
  countAsApproval: boolean;
  /** Why the buttons are off, in plain words, or null. */
  note: string | null;
}

export interface PanelPayload {
  schema: typeof SCHEMA;
  source: 'FORGE' | 'PREVIEW';
  asOf: number;
  /** The zone every time in this payload's text is printed in (IANA name, or UTC). The Agents page formats its own times in it too. */
  timeZone: string;
  issueKey: string;
  /** False when the engine has no record for this key. */
  known: boolean;
  viewer: ViewerView;
  label: PanelLabel | null;
  /** Plain words under the label, for example "Waiting for a reviewer". */
  stageText: string;
  stage: Stage | null;
  binding: BindingView | null;
  loss: LossBanner | null;
  lastDecision: DecisionLogEntry | null;
  /** True when the last decision no longer describes the ticket (an allowed close, then a reopen). */
  decisionHistorical: boolean;
  /** Every logged decision for this ticket, newest first. */
  decisionHistory: DecisionLogEntry[];
  /** The cell's current engine line. */
  cellLine: string | null;
  timeline: CellTimelineView | null;
  actions: PanelActions;
  /** A person closed a ticket the agent had closed itself and its requester reopened: the agent's fix failed. "Count it" is never offered. */
  fixFailed?: boolean;
  countLabel: string;
  simulated: boolean;
}

export type PanelActionRequest =
  | { action: 'approve' | 'approveWithChanges' | 'sendBack' | 'closeAfterFixing' | 'countAsApproval'; issueKey: string }
  | { action: 'grant'; agentId: string; ticketTypeId: string; ledgerVersion: number };

export type PanelActionResult =
  | { ok: true; message: string }
  | { ok: false; message: string };

// ---------------------------------------------------------------- the data boundary

export interface PreviewControl {
  steps: { id: string; label: string; title: string }[];
  step: string;
  setStep(id: string): void;
}

export interface DataSource {
  readonly kind: 'FORGE' | 'PREVIEW';
  getRoster(): Promise<RosterPayload>;
  getPanel(issueKey: string): Promise<PanelPayload>;
  panelAction(req: PanelActionRequest): Promise<PanelActionResult>;
  /** Present only in the local preview. */
  readonly preview?: PreviewControl;
}
