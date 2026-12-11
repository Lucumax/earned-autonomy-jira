import type { Config, EngineEvent, Grant, Source } from './types';
import { bumpsVersion } from './events';
import { deriveState } from './state';

/**
 * The ledger is the append-only event log plus a version. Grants and demotions are written
 * through it (spec 5.5). Any trust-affecting event processed after a proposal was shown
 * bumps the version, so the grant that follows fails with "The record changed. Review again."
 */
export interface Ledger {
  version: number;
  events: readonly EngineEvent[];
  /**
   * The preset active when events are ingested. Required: under Demo every event appended is
   * stamped as sample data (SEED stays SEED, anything else becomes DEMO) at the moment it is
   * written, so a Demo approval or grant can never be mistaken for LIVE later (spec 5.11). A
   * ledger without it (only possible from untyped code) is refused by append, grant, reset and
   * switch: an event nobody can stamp is never trusted.
   */
  presetName: 'Standard' | 'Demo';
  /** False = the original rule (an Approve with changes does not bump the version). Absent = the amended rule. */
  sendBackResets?: boolean;
}

function requirePreset(ledger: Ledger): 'Standard' | 'Demo' {
  const p = ledger.presetName as unknown;
  if (p !== 'Standard' && p !== 'Demo') throw new Error('The ledger has no preset name, so its events cannot be stamped.');
  return p;
}

/** Stamp provenance at ingestion. Under Demo nothing but SEED is live; under Standard nothing is stamped. */
function stamp(presetName: Ledger['presetName'], e: EngineEvent): EngineEvent {
  if (presetName !== 'Demo' || e.source === 'SEED' || e.source === 'DEMO') return e;
  return { ...e, source: 'DEMO' };
}

export const RECORD_CHANGED = 'The record changed. Review again.';

/** A ledger from events that are already stamped. `presetName` is required: later appends are stamped from it. */
export function newLedger(events: readonly EngineEvent[], presetName: 'Standard' | 'Demo', sendBackResets?: boolean): Ledger {
  return {
    version: events.filter((e) => bumpsVersion(e.type, sendBackResets !== false)).length,
    events: [...events], // taken as already stamped; only append() stamps
    presetName,
    ...(sendBackResets === false ? { sendBackResets: false } : {}),
  };
}

/** Append events as they are processed. Trust-affecting kinds bump the version. */
export function append(ledger: Ledger, ...events: EngineEvent[]): Ledger {
  const presetName = requirePreset(ledger);
  let v = ledger.version;
  for (const e of events) if (bumpsVersion(e.type, ledger.sendBackResets !== false)) v += 1;
  return {
    version: v,
    events: [...ledger.events, ...events.map((e) => stamp(presetName, e))],
    presetName,
    ...(ledger.sendBackResets === false ? { sendBackResets: false } : {}),
  };
}

/**
 * Demotion: record a trust-lowering event (reopen, resolution change, send back, declared
 * version, pause). It never fails a version check, because it can only reduce trust,
 * and it bumps the version so a grant in flight fails.
 */
export function demote(ledger: Ledger, event: EngineEvent): Ledger {
  if (!bumpsVersion(event.type, ledger.sendBackResets !== false) || event.type === 'GRANT') {
    throw new Error(`demote: ${event.type} does not lower trust`);
  }
  return append(ledger, event);
}

export interface GrantRequest {
  /** Stable event ID for the grant. */
  id: string;
  at: number;
  by: string;
  agentId: string;
  deploymentId: string;
  ticketTypeId: string;
  source?: Source;
}

export type GrantFailure =
  | 'RECORD_CHANGED'
  | 'NOT_GRANTER'
  | 'AGENT_WRITTEN'
  | 'NO_PROPOSAL'
  | 'HOLD'
  | 'PAUSED'
  | 'ALREADY_TRUSTED'
  | 'NOT_CURRENT_DEPLOYMENT'
  | 'UNKNOWN_AGENT'
  | 'UNKNOWN_TICKET_TYPE'
  | 'PRESET_MISMATCH';

export type GrantResult =
  | { ok: true; ledger: Ledger; grant: Grant }
  | { ok: false; code: GrantFailure; message: string };

const MESSAGES: Record<GrantFailure, string> = {
  RECORD_CHANGED,
  NOT_GRANTER: 'Only a person on the may-grant list can grant.',
  AGENT_WRITTEN: 'An agent cannot grant.',
  NO_PROPOSAL: 'There is no proposal to grant yet.',
  HOLD: 'This cell is on Hold until the next check.',
  PAUSED: 'Autonomy is paused.',
  ALREADY_TRUSTED: 'This cell is already Trusted.',
  NOT_CURRENT_DEPLOYMENT: 'That is not the current deployment.',
  UNKNOWN_AGENT: 'That agent is not on the roster.',
  UNKNOWN_TICKET_TYPE: 'That ticket type is not mapped.',
  PRESET_MISMATCH: 'This grant does not belong to the active preset. Switch presets first.',
};

/**
 * grant(ledger, expectedVersion, request): atomic with a version check. Fails with
 * "The record changed. Review again." if anything trust-affecting was processed since the
 * proposal was shown. Otherwise the rules of 5.5 decide (granter listed, a proposal exists).
 */
export function grant(ledger: Ledger, expectedVersion: number, req: GrantRequest, config: Config): GrantResult {
  if (ledger.version !== expectedVersion) return { ok: false, code: 'RECORD_CHANGED', message: RECORD_CHANGED };
  // Provenance comes from the active preset, never from the caller: a Demo grant is DEMO and a
  // Standard grant is LIVE. A request that claims the other kind, or a ledger that belongs to a
  // different preset, is refused.
  const provenance: Source = config.preset.name === 'Demo' ? 'DEMO' : 'LIVE';
  const claimed = req.source;
  const mismatch =
    (claimed !== undefined && claimed !== provenance) ||
    (ledger.presetName as unknown) !== config.preset.name; // a ledger with no preset name never matches
  if (mismatch) return { ok: false, code: 'PRESET_MISMATCH', message: MESSAGES.PRESET_MISMATCH };
  const event: EngineEvent = {
    type: 'GRANT',
    id: req.id,
    at: req.at,
    by: req.by,
    agentId: req.agentId,
    deploymentId: req.deploymentId,
    ticketTypeId: req.ticketTypeId,
    source: provenance,
  };
  const next = append(ledger, event);
  const st = deriveState(next.events, config, req.at);
  const g = st.grants.find((x) => x.id === `grant:${req.id}`);
  if (g) return { ok: true, ledger: next, grant: g };
  const rej = st.rejected.find((r) => r.id === req.id && r.type === 'GRANT');
  const code = (rej && rej.reason in MESSAGES ? rej.reason : 'NO_PROPOSAL') as GrantFailure;
  return { ok: false, code, message: MESSAGES[code] };
}

/**
 * Reset demo (J5): delete only SAMPLE items, that is the SEED and DEMO events, with their
 * bindings, evidence and Demo grants. LIVE events stay. A switch to Standard does the same.
 */
export function resetDemo(ledger: Ledger): Ledger {
  return newLedger(
    ledger.events.filter((e) => e.source !== 'SEED' && e.source !== 'DEMO'),
    requirePreset(ledger),
    ledger.sendBackResets,
  );
}

/**
 * Switch the active preset (J5, spec 5.11). Going to Standard deletes every Demo grant, evidence
 * and binding first, so nothing Demo can be revived. Going to Demo keeps the live events and
 * starts stamping new ones as sample data.
 */
export function switchPreset(ledger: Ledger, to: 'Standard' | 'Demo'): Ledger {
  requirePreset(ledger);
  const base = to === 'Standard' ? resetDemo(ledger) : ledger;
  return newLedger(base.events, to, ledger.sendBackResets);
}
