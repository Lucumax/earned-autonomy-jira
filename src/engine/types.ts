// Types for the Earned Autonomy decision engine (spec v3.1, sections 5 and 10).
// All time values are epoch milliseconds UTC and are always passed in.

export type Status = 'NEEDS_REVIEW' | 'TRUSTED' | 'HOLD' | 'PAUSED';
export type AccountType = 'atlassian' | 'customer' | 'app';
export type Source = 'LIVE' | 'SEED' | 'DEMO';
export type Stage = 'IN_PROGRESS' | 'READY_FOR_REVIEW' | 'REOPENED' | 'CLOSED';

export interface TicketType {
  id: string;
  name: string;
}

export interface Agent {
  id: string; // exact account ID
  displayName: string;
  /** Declared version string of the first deployment. */
  version: string;
}

/** A fresh ID per declaration, including a rollback to an old version string. */
export interface Deployment {
  id: string;
  agentId: string;
  version: string;
  declaredAt: number;
  seq: number; // 1 for the first declaration of this agent
}

export type SpotCheckRule =
  | { kind: 'hmac'; belowOf256: number }
  | { kind: 'fixed'; issues: readonly string[]; label: string };

export interface Preset {
  name: 'Standard' | 'Demo';
  /** N credits to propose. */
  n: number;
  /** W days with no counted reopen. */
  wDays: number;
  /** Grant expiry in days, or null for none. */
  expiryDays: number | null;
  spotCheck: SpotCheckRule;
  scope: 'any' | 'sample';
  /** Trusted cells act as Needs review when the last reconcile is older than this; null = no rule. */
  reconcileStaleHours: number | null;
  reviewerMayBeRequester: boolean;
  /**
   * Amendment Wed Dec 9 2026 (owner decision), spec 5.4 and 5.5: Send back and Approve with changes are
   * failures that reset the streak of a cell that is not Trusted (and, on a spot-checked ticket of a
   * Trusted cell, lose trust like a failed spot check). Absent or true = the rule applies;
   * false = the original rule (a send back is not a failure), kept only so the preregistered replay arm can run.
   */
  sendBackResets?: boolean;
}

export interface Config {
  preset: Preset;
  ticketTypes: readonly TicketType[];
  roster: readonly Agent[];
  /** Listed reviewers by ticket type ID. */
  reviewers: Readonly<Record<string, readonly string[]>>;
  /** Accounts that may grant, pause and resume. */
  granters: readonly string[];
  /** Accounts that may declare versions. */
  admins: readonly string[];
  /** Automation allowlist. Roster IDs are never honoured here. */
  allowlist: readonly string[];
  /** Private install key. Never copied into state, decisions or explain output. */
  installKey: string;
  rulesVersion: string;
  /** Counted-reopen window after a close (spec 5.6: 30 elapsed days). */
  lossWindowDays: number;
  /** Probe 3: a listed reviewer's reopen counts like a requester's, labelled "staff reopen". */
  staffReopenCounts: boolean;
  /** Project key of the sample project (Demo scope). */
  sampleProjectKey: string;
}

export interface CellKey {
  agentId: string;
  deploymentId: string;
  ticketTypeId: string;
}

export interface Approval {
  reviewer: string;
  at: number;
  panelActionId: string;
  cycle: number;
  /** Set when this Approve is the one-click confirmation of an earlier native close: the close's changelog ID. */
  closeId?: string;
  /** The confirmation came after the close it names (spec 5.4 "Count this as an approval?"). */
  afterTheFact?: boolean;
}

/**
 * What a close recorded about the ticket at the moment it happened (spec 5.6, 5.8). A later
 * reopen or resolution change is judged against this record, not against the issue's current
 * fields, so a type change or handoff after the close cannot hide it.
 */
export interface CloseRecord {
  at: number;
  /** The changelog entry of the close. A resolution item in the same entry is part of the close. */
  changelogId: string;
  cycle: number;
  closer: string | null;
  decisionRow: number;
  worker: string;
  deploymentId: string;
  ticketTypeId: string;
  requesterId: string;
  /** Set when the close passed on a failed lookup: it never earns credit, even if confirmed later. */
  reason?: CloseReason;
}

export interface Binding {
  issue: string; // issue key, e.g. HELP-41
  issueId: string;
  worker: string;
  deploymentId: string;
  ticketTypeId: string;
  requesterId: string;
  boundAt: number;
  /** Closure cycle: up by one per reopen. */
  cycle: number;
  /** Spot-check choice, fixed at binding. */
  spotCheck: boolean;
  spotCheckLabel: string | null;
  /** Set by a handoff or a type change: the ticket goes to review. */
  voided: { reason: 'HANDOFF' | 'TYPE_CHANGE'; at: number } | null;
  /** Time of the latest close in the current cycle, null while open. */
  closedAt: number | null;
  closedBy: string | null;
  /** Approvals made in the current cycle, not yet matched to a close. */
  approvals: Approval[];
  /** A loss was already charged for the close of the current cycle. */
  lossCharged: boolean;
  /** An old deployment's in-flight ticket after a version declaration. */
  toReview: 'NEW_VERSION' | null;
  source: Source;
  /** The latest close of the current cycle as it was recorded; cleared by a reopen. */
  lastClose?: CloseRecord | null;
  /** The reopen that began the current closure cycle (null in cycle 0). Judged against the close it reopened, at the time of the reopen. */
  reopen?: ReopenRecord | null;
}

/** Who reopened, and whether the close they reopened was the agent's own (decision row 5). Drives `isRepairCycle`. */
export interface ReopenRecord {
  at: number;
  /** The account that reopened, or null while Jira has not said who. */
  author: string | null;
  by: 'REQUESTER' | 'STAFF' | 'AGENT' | 'OTHER' | 'UNKNOWN';
  /** The close it reopened was the agent's own close on its own authority. */
  afterAgentClose: boolean;
  /** The changelog entry of the reopen, so a live check can tell that the stored cycle is still the latest. */
  changelogId: string;
  /** The reopen counted against the agent: the requester's, or a staff reviewer's while `staffReopenCounts` is on (read from the config at the fold). */
  failure: boolean;
}

export interface EvidenceRow {
  issue: string;
  worker: string | null;
  deploymentId: string | null;
  ticketTypeId: string | null;
  requesterId: string | null;
  cycle: number;
  closer: string | null;
  decisionRow: number;
  at: number;
  source: Source;
  /** The panel Approve that caused this close (its changelog ID), when the close carried the link. */
  approvalId?: string;
  /** Set when the close passed on a failed user lookup with healthy storage (no credit; verified at reconcile). */
  reason?: CloseReason;
  /**
   * CLOSE_AFTER_LOSS: an agent close that landed after the cell had already lost trust (a reopen was not yet processed).
   * CLOSER_IS_AGENT: a close that passed on a failed lookup, by an account that is on the roster as an agent.
   */
  flag?: 'CLOSE_AFTER_LOSS' | 'CLOSER_IS_AGENT';
}

/** Why a person-row close carries no credit even though it passed. */
export type CloseReason = 'LOOKUP_FAILED_PASSED';

// ---------------------------------------------------------------- signals

export type LossCause =
  | 'REOPEN'
  | 'STAFF_REOPEN'
  | 'RESOLUTION_CHANGE'
  | 'SPOT_CHECK_FAILED'
  | 'NEW_VERSION'
  | 'EXPIRED';

export interface CreditSignal {
  kind: 'CREDIT';
  seq: number;
  at: number; // close time
  cellKey: string;
  issue: string;
  cycle: number;
  reviewer: string;
  /** The panel Approve that caused the close this credit rests on. */
  panelActionId?: string;
  /** Credit counts once this time has passed with no counted reopen (close + W days). */
  finalAt: number;
}
export interface VoidSignal {
  kind: 'VOID_CREDIT';
  seq: number;
  at: number;
  cellKey: string;
  issue: string;
  cause: 'AGENT_REOPEN' | 'OTHER_REOPEN' | 'HANDOFF' | 'TYPE_CHANGE';
}
export interface LossSignal {
  kind: 'LOSS';
  seq: number;
  at: number;
  cellKey: string;
  issue: string | null;
  cause: LossCause;
  version?: string;
}
export interface HoldSignal {
  kind: 'HOLD';
  seq: number;
  at: number;
  cellKey: string;
  issue: string;
  dedupKey: string;
}
/**
 * A person's Send back or Approve with changes on a ticket: no credit, and the streak of the cell that
 * is not Trusted starts again from zero (amendment Wed Dec 9 2026). It is not a loss of trust, and it
 * does nothing to a cell that holds a live grant (a spot-checked ticket there is a LOSS instead).
 */
/** Pause and Resume entries in time order (who is not needed to judge a cell). */
export type PauseLog = readonly { at: number; action: 'PAUSE' | 'RESUME' }[];

export interface ResetSignal {
  kind: 'RESET';
  seq: number;
  at: number;
  cellKey: string;
  issue: string;
  cause: 'SEND_BACK' | 'APPROVE_WITH_CHANGES';
}
export type Signal = CreditSignal | VoidSignal | LossSignal | HoldSignal | ResetSignal;

// ---------------------------------------------------------------- grants

export interface Grant {
  id: string;
  cellKey: string;
  agentId: string;
  deploymentId: string;
  ticketTypeId: string;
  grantedBy: string;
  at: number;
  seq: number;
  /** The issue keys whose credits earned this grant. */
  keys: string[];
  n: number;
  rulesVersion: string;
  acceptedRisk: string;
  expiresAt: number | null;
  revokedAt: number | null;
  revokedCause: LossCause | null;
  source: Source;
}

// ---------------------------------------------------------------- cell state

export interface Reason {
  code:
    | 'NOT_YET_TRUSTED'
    | 'LOST_TRUST'
    | 'NEW_VERSION'
    | 'EXPIRED'
    | 'HOLD_AUTHOR'
    | 'HOLD_STALE'
    | 'PAUSED';
  cause?: LossCause;
  issue?: string | null;
  at?: number;
  version?: string;
}

export interface Proposal {
  n: number;
  keys: string[];
}

export interface CellState {
  key: string;
  agentId: string;
  deploymentId: string;
  ticketTypeId: string;
  status: Status;
  streak: number;
  /** Credits earned but still inside the W-day window. */
  pending: number;
  proposal: Proposal | null;
  reasons: Reason[];
  /** Latest loss, kept so a refusal can name the ticket. */
  lastLoss: { cause: LossCause; issue: string | null; at: number; version?: string } | null;
  /** The send back or Approve with changes that started the streak again, while no credit has come since. */
  lastReset: { cause: 'SEND_BACK' | 'APPROVE_WITH_CHANGES'; issue: string; at: number } | null;
  grant: Grant | null;
  /** True when a newer deployment of the agent exists. */
  superseded: boolean;
  /** Trusted closes (row 5) recorded for this cell, excluding SEED rows. */
  trustedCloses: number;
}

// ---------------------------------------------------------------- events

interface BaseEvent {
  /** Stable ID. Duplicates share it. */
  id: string;
  at: number;
  source?: Source;
}

/** The actor that writes verified system discovery events. */
export const SYSTEM_ACTOR = 'system';

/**
 * A roster write is accepted only from (a) verified system discovery: `by` is SYSTEM_ACTOR and
 * `discovered.accountType` is `app` (a user lookup says so), or (b) an admin acting under their
 * own account ID. Anything else, including an agent or a person's account, is refused.
 */
export interface RosterAddEvent extends BaseEvent {
  type: 'ROSTER_ADD';
  accountId: string;
  displayName: string;
  version: string;
  by: string | null;
  discovered?: { accountType: AccountType };
}
export interface AgentActionEvent extends BaseEvent {
  type: 'AGENT_ACTION';
  issue: string;
  issueId: string;
  changelogId: string;
  actor: string | null;
  ticketTypeId: string;
  requesterId: string;
}
export interface ReadyEvent extends BaseEvent {
  type: 'READY_FOR_REVIEW';
  issue: string;
  changelogId: string;
  actor: string | null;
}
export interface ApproveEvent extends BaseEvent {
  type: 'APPROVE';
  issue: string;
  changelogId: string; // panel action ID
  reviewer: string | null;
  cycle?: number;
  /**
   * "Count this as an approval?" (spec 5.4): the changelog ID of an earlier native close this Approve
   * confirms. The one-click confirmation creates the causal link a native close lacks.
   */
  closeId?: string;
}
export interface SendBackEvent extends BaseEvent {
  type: 'SEND_BACK';
  issue: string;
  changelogId: string;
  reviewer: string | null;
}
export interface CloseEvent extends BaseEvent {
  type: 'CLOSE';
  issue: string;
  changelogId: string;
  closer: string | null;
  /** The 5.3 row that let the close through. Row 1 = Done to Done (logged only). */
  decisionRow: number;
  /**
   * The changelog ID of the panel Approve that triggered this close. This explicit link is the only
   * thing that can give a person close credit (spec 5.4): a timestamp never links an Approve to a close.
   */
  approvalId?: string;
  /** The close passed on a failed user lookup with healthy storage: no credit, verified at reconcile. */
  reason?: CloseReason;
}
export interface ReopenEvent extends BaseEvent {
  type: 'REOPEN';
  issue: string;
  changelogId: string;
  author: string | null;
}
export interface ResolutionChangeEvent extends BaseEvent {
  type: 'RESOLUTION_CHANGE';
  issue: string;
  changelogId: string;
  author: string | null;
}
export interface HandoffEvent extends BaseEvent {
  type: 'HANDOFF';
  issue: string;
  changelogId: string;
  author: string | null;
  to: string | null;
}
export interface TypeChangeEvent extends BaseEvent {
  type: 'TYPE_CHANGE';
  issue: string;
  changelogId: string;
  author: string | null;
  newTicketTypeId: string;
}
export interface VersionDeclaredEvent extends BaseEvent {
  type: 'VERSION_DECLARED';
  agentId: string;
  version: string;
  by: string | null;
}
export interface GrantEvent extends BaseEvent {
  type: 'GRANT';
  agentId: string;
  deploymentId: string;
  ticketTypeId: string;
  by: string | null;
}
export interface PauseEvent extends BaseEvent {
  type: 'PAUSE';
  by: string | null;
}
export interface ResumeEvent extends BaseEvent {
  type: 'RESUME';
  by: string | null;
}
export interface ReconcileEvent extends BaseEvent {
  type: 'RECONCILE';
}
/** Comments and field edits are accepted into the log and never read as evidence (attack 2). */
export interface NoiseEvent extends BaseEvent {
  type: 'COMMENT' | 'FIELD_CHANGE' | 'APPROVE_WITH_CHANGES';
  issue: string;
  changelogId: string;
  author: string | null;
  text?: string;
}

export type EngineEvent =
  | RosterAddEvent
  | AgentActionEvent
  | ReadyEvent
  | ApproveEvent
  | SendBackEvent
  | CloseEvent
  | ReopenEvent
  | ResolutionChangeEvent
  | HandoffEvent
  | TypeChangeEvent
  | VersionDeclaredEvent
  | GrantEvent
  | PauseEvent
  | ResumeEvent
  | ReconcileEvent
  | NoiseEvent;

// ---------------------------------------------------------------- state

export interface TicketView {
  issue: string;
  ticketTypeId: string;
  stage: Stage;
  worker: string;
  deploymentId: string;
  /** Panel label per ticket: Needs review, Spot check or Trusted close. */
  label: 'Needs review' | 'Spot check' | 'Trusted close';
  spotCheck: boolean;
  spotCheckLabel: string | null;
  /** The panel shows the label only once the agent has submitted. */
  submitted: boolean;
  /** Sent to review by a handoff, a type change or a new version. */
  sentToReview: boolean;
  /** When the ticket began waiting for a person (Ready for review or reopened), else null. */
  waitingSince: number | null;
}

export interface RejectedItem {
  id: string;
  type: string;
  reason: string;
}

export interface State {
  asOf: number;
  presetName: Preset['name'];
  preset: Preset;
  n: number;
  ticketTypes: TicketType[];
  roster: Agent[];
  deployments: Deployment[];
  currentDeployments: Record<string, string>;
  bindings: Record<string, Binding>;
  tickets: Record<string, TicketView>;
  evidence: EvidenceRow[];
  signals: Signal[];
  grants: Grant[];
  cells: Record<string, CellState>;
  paused: boolean;
  pauseLog: { at: number; by: string; action: 'PAUSE' | 'RESUME' }[];
  lastReconcileAt: number | null;
  counters: { needsYou: number; reviewsNoLongerDone: number };
  rejected: RejectedItem[];
}

// ---------------------------------------------------------------- decisions

export type DecisionCode =
  | 'DONE_TO_DONE'
  | 'AUTOMATION'
  | 'PERSON'
  | 'TRUSTED_CLOSE'
  | 'NOT_WORKER'
  | 'SPOT_CHECK'
  | 'NEEDS_REVIEW'
  | `LOST_TRUST:${string}`
  | 'NEW_VERSION'
  | 'PAUSED'
  | 'HOLD'
  | 'STORAGE_UNREADABLE'
  | 'UNKNOWN_CLOSER'
  | 'LOOKUP_FAILED_PASSED';

export interface TicketCtx {
  issue: string;
  ticketTypeId: string;
  ticketTypeName: string;
  /** Done to Done move, from the transition payload. */
  doneToDone: boolean;
}

export interface Closer {
  accountId: string | null;
  displayName?: string;
  /** From a cached or live user lookup. Undefined = the lookup failed or is missing. */
  accountType?: AccountType;
  /** True when a live lookup was tried and failed (as opposed to a cache miss not yet resolved). */
  lookupFailed?: boolean;
}

/** A live user lookup that resolves a cache miss. Throws or returns undefined on failure. */
export type AccountLookup = (accountId: string) => Promise<AccountType | undefined> | AccountType | undefined;

export interface DecisionFlags {
  preset: Preset;
  storageReadable: boolean;
  /** The per-ticket record is missing although the ticket has agent activity. */
  recordMissing?: boolean;
  roster: readonly string[];
  cachedRoster: readonly string[];
  allowlist: readonly string[];
  paused: boolean;
  lastReconcileAt: number | null;
  /** Current deployment per agent, from state. */
  currentDeployments: Readonly<Record<string, string>>;
  sampleProjectKey?: string;
  /** IANA zone the refusal text prints times in (the site zone). Absent or unknown: UTC, labelled. Text only: no decision reads it. */
  timeZone?: string | null;
}

export interface Decision {
  pass: boolean;
  code: DecisionCode;
  text: string;
  /** The 5.3 row that decided. */
  decisionRow: number;
  /** The evidence row to write if the close goes ahead. */
  row: EvidenceRow;
  /** A discovered app account to add to the roster at Needs review. */
  rosterAdd?: string;
  /** The closer's account type is not known yet: resolve the cache miss with a lookup, then decide again. */
  needsLookup?: true;
  /** The account to verify at the next reconcile (a close that passed on a failed lookup). */
  verify?: string;
}
