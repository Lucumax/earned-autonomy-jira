// The gate record: everything the validator needs except the ticket's own binding, in one
// small value (spec 9.1: one storage read). It is rebuilt from engine state after every
// processed event, so the validator never folds a log.

import {
  closeDecisionResolved,
  type AccountLookup,
  effectiveAllowlist,
  type Binding,
  type CellState,
  type Closer,
  type Decision,
  type DecisionFlags,
  type Grant,
  type Preset,
  type State,
  type TicketType,
} from '../engine';
import type { StoredConfig } from './config';
import { presetFor } from './config';

/** A signal Jira has not yet said the author or direction of. The cell acts as Needs review until a complete history read settles it (5.6). */
export interface Hold {
  issue: string;
  at: number;
  reason: string;
}

export interface GateRecord {
  v: 1;
  builtAt: number;
  preset: Preset;
  roster: string[];
  /** Display names of roster agents, so refusal text says "Kestrel" and not an account ID. */
  agentNames: Record<string, string>;
  allowlist: string[];
  paused: boolean;
  lastReconcileAt: number | null;
  currentDeployments: Record<string, string>;
  cells: Record<string, CellState>;
  grants: Grant[];
  sampleProjectKey: string;
  ticketTypes: TicketType[];
  doneStatusIds: string[];
  /** JSM request type ID to ticket type ID, so the validator can map a ticket's CURRENT request type (F2). */
  requestTypeIds: Record<string, string>;
  /** The configured request-type field ID, or absent/null: the validator then asks the Service Management request API (R3 #7). */
  requestTypeFieldId?: string | null;
  /** The site time zone (IANA name) refusal text prints times in, or absent/null for UTC. Text only. */
  timeZone?: string | null;
  /** Open Holds by cell key. */
  holds: Record<string, Hold>;
  ledgerVersion: number;
}

/** Documented value limit is 240 KiB (V). The gate stays under this; see pruneForSize. */
export const GATE_SOFT_LIMIT_BYTES = 200 * 1024;

export function gateSize(g: GateRecord): number {
  return JSON.stringify(g).length;
}

/**
 * Keep only what a decision can use. Cells of older deployments are kept only while they
 * carry the version text a refusal prints; if the record would pass the soft limit, they go
 * first (an old deployment is always refused as NEW_VERSION from the deployment ID alone).
 */
export function buildGate(state: State, cfg: StoredConfig, ledgerVersion: number, now: number, holds: Record<string, Hold> = {}): GateRecord {
  const current = new Set(Object.values(state.currentDeployments));
  const live = state.grants.filter((g) => g.revokedAt === null);
  const gate: GateRecord = {
    v: 1,
    builtAt: now,
    preset: presetFor(cfg),
    roster: state.roster.map((a) => a.id),
    agentNames: Object.fromEntries(state.roster.map((a) => [a.id, a.displayName])),
    allowlist: effectiveAllowlist(cfg.allowlist, state.roster),
    paused: state.paused,
    lastReconcileAt: state.lastReconcileAt,
    currentDeployments: { ...state.currentDeployments },
    cells: state.cells,
    grants: live,
    sampleProjectKey: cfg.sampleProjectKey,
    ticketTypes: cfg.ticketTypes,
    doneStatusIds: cfg.doneStatusIds,
    requestTypeIds: Object.fromEntries(Object.entries(cfg.requestTypeIds).map(([type, rt]) => [rt, type])),
    requestTypeFieldId: cfg.requestTypeFieldId ?? null,
    timeZone: cfg.timeZone ?? null,
    holds,
    ledgerVersion,
  };
  if (gateSize(gate) > GATE_SOFT_LIMIT_BYTES) {
    const kept: Record<string, CellState> = {};
    for (const [k, c] of Object.entries(state.cells)) if (current.has(c.deploymentId)) kept[k] = c;
    gate.cells = kept;
  }
  return gate;
}

export interface GateTicket {
  issue: string;
  /** From the stored binding, because the validator payload does not carry the request type (V). */
  ticketTypeId: string;
  doneToDone: boolean;
}

/** The 5.3 table over a gate record: one call into the engine's closeDecision. */
export async function decideFromGate(
  gate: GateRecord | null,
  cachedRoster: readonly string[],
  binding: Binding | null,
  closer: Closer,
  ticket: GateTicket,
  now: number,
  lookup: AccountLookup,
): Promise<Decision> {
  const readable = gate !== null;
  const types = gate?.ticketTypes ?? [];
  const tid = binding?.ticketTypeId ?? ticket.ticketTypeId;
  const typeName = types.find((t) => t.id === tid)?.name ?? tid;
  const flags: DecisionFlags = {
    preset: (gate?.preset as Preset | undefined) ?? FALLBACK_PRESET,
    storageReadable: readable,
    roster: gate?.roster ?? [],
    cachedRoster,
    allowlist: gate?.allowlist ?? [],
    paused: gate?.paused ?? false,
    lastReconcileAt: gate?.lastReconcileAt ?? null,
    currentDeployments: gate?.currentDeployments ?? {},
    sampleProjectKey: gate?.sampleProjectKey ?? '',
    timeZone: gate?.timeZone ?? null,
  };
  return closeDecisionResolved(
    { issue: ticket.issue, ticketTypeId: tid, ticketTypeName: typeName, doneToDone: ticket.doneToDone },
    binding,
    closer,
    gate?.cells ?? {},
    gate?.grants ?? [],
    flags,
    now,
    lookup,
  );
}

import { STANDARD } from '../engine';
const FALLBACK_PRESET: Preset = STANDARD;
