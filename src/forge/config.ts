// The app's stored configuration and its mapping onto the engine's Config.
// Nothing here is secret: the install key is a Forge secret read only by store.ts.

import {
  DEMO,
  STANDARD,
  demoPreset,
  type Agent,
  type Config,
  type Preset,
  type TicketType,
} from '../engine';

export interface StatusNames {
  /** Names (case-insensitive) of the status an agent moves a ticket to when it submits. */
  ready: string[];
  /** Names of the Done statuses. A move from one to another is a Done to Done move. */
  done: string[];
}

export interface StoredConfig {
  schemaVersion: 1;
  presetName: 'Standard' | 'Demo';
  ticketTypes: TicketType[];
  roster: Agent[];
  /** Listed reviewers by ticket type ID. */
  reviewers: Record<string, string[]>;
  granters: string[];
  admins: string[];
  /** Automation accounts Nora enters. Roster IDs are never kept here (A12b). */
  allowlist: string[];
  rulesVersion: string;
  sampleProjectKey: string;
  lossWindowDays: number;
  staffReopenCounts: boolean;
  statusNames: StatusNames;
  /** Done status IDs, learned from changelog events or entered on the admin page. */
  doneStatusIds: string[];
  /** Roster account IDs that are scripted actors (Kestrel). */
  scriptedActors: string[];
  /** Account ID to display name. */
  names: Record<string, string>;
  /** Service desk (JSM) the sample project belongs to. */
  serviceDeskId: string | null;
  /** Request type ID by sample ticket type ID, when mapped. */
  requestTypeIds: Record<string, string>;
  /** Seed number (HELP-n in the spec's table) to the real issue key on this site. */
  seedKeys: Record<string, string>;
  /** History requests the loader has already closed, so a second press carries on. Absent in older saved settings. */
  seedClosed?: string[];
  /**
   * The immutable Jira issue ID of each SAMPLE request, by seed number, recorded when it was created (Reset deletes by ID, so a key
   * that was moved or reused cannot reach another ticket). Absent in settings saved before this field: Reset then reads the ID from the key.
   */
  seedIds?: Record<string, string>;
  /** Keys of SAMPLE requests that carry their labels (Kestrel finds them by label). Absent in older settings: see seed.ts labelledKeys. */
  seedLabelled?: string[];
  /** Seed numbers whose request was being created when a call ended, so the result is unknown until Jira's search shows it (seed.ts findByMarker). */
  seedPending?: Record<string, { at: number }>;
  /** How far Load got, so a continuation resumes there and never replays earlier steps. Absent: Load starts again from the set-up. */
  seedPhase?: 'create' | 'history' | 'closing' | 'done';
  /** History requests the closing step has already tried in this round, so a continuation moves on instead of retrying the same one. */
  seedCloseTried?: string[];
  /** When the last demo load finished. The chart starts here: points the load itself made are not part of the story. Absent on a record from before this was kept (the chart then starts at demoLoadedAt). */
  demoReadyAt?: number;
  /** When "Prepare the demo workflow" last found the sample workflow ready (or made it so). Absent: not done from this page. */
  workflowReadyAt?: number;
  /** What the Reset in progress has removed so far, across its continuation calls. */
  resetTally?: { issues: number; events: number; skipped: string[]; step?: 'events' | 'bypass' | 'rebuild'; unresolved?: string[] };
  /** The key of this app's own account, put on the automation allowlist so seeding can run. */
  appAccountId: string | null;
  /** A verified second real account that raises the sample requests that are not Leo's (probe 6, F12), or null. */
  seedRequesterId: string | null;
  /** The last storage self-test (mixed transaction, conditional failure), or null if it has not run on this site (F1). */
  storageCheck: { at: number; ok: boolean; detail: string; conflictCode: string | null; status?: 'PASS' | 'AMBER' | 'FAIL'; observedStatus?: number | null } | null;
  /**
   * An admin's confirmation of the failed-condition code the last self-test observed (R3 #1). No Forge page names that code, so
   * an AMBER self-test turns the setup item green only while this names the same code AND the same run (`runAt`). Who and when are kept.
   */
  storageConfirm: { code: string; runAt: number; by: string; at: number } | null;
  /**
   * The ID of the Jira custom field that holds the JSM request type (for example customfield_10010), or null. When set, the validator
   * reads the request type from that field only (one read); when null it asks the Service Management request API (R3 #7).
   */
  requestTypeFieldId: string | null;
  /**
   * The site time zone (an IANA name such as America/New_York): the admin's Jira profile zone, saved when the admin page is
   * used. Server-built text (the validator's refusals, the admin page) prints times in it. Null or absent: UTC, labelled.
   */
  timeZone?: string | null;
  /**
   * Per-path coverage probes (probe 4, F11). The admin names a test ticket for a path, then makes that move; the result is
   * read from the validator's decision log and the bypass log for that ticket, never typed in.
   */
  pathProbes: Record<string, PathProbe>;
  /**
   * Accounts the admin says act in Jira Automation rules (the rule's actor, or "Automation for Jira"), or null if the
   * admin has not listed them yet. Each must be on the allowlist BEFORE its rule runs, or it is found acting and put on the
   * roster at Needs review (R2 #13). No Jira call lists rule actors to an app (I), so this is the admin's list, checked
   * against the allowlist by the setup check.
   */
  ruleActors: string[] | null;
  demoLoadedAt: number | null;
}

/**
 * What a path probe must see to count (R2 #11): a validator decision on THIS ticket, after arming, from this closer, with
 * this outcome and this table row. Anything else on the ticket verifies nothing.
 */
export interface PathProbe {
  issue: string;
  armedAt: number;
  armedBy: string;
  expect: { closer: string; pass: boolean; row: number };
}

export const DEFAULT_STATUS_NAMES: StatusNames = {
  ready: ['Ready for review'],
  done: ['Done', 'Closed', 'Resolved'],
};

export const DEFAULT_TYPES: TicketType[] = [
  { id: 'vpn', name: 'VPN' },
  { id: 'hardware', name: 'Hardware' },
  { id: 'software', name: 'Software' },
];

export function defaultConfig(): StoredConfig {
  return {
    schemaVersion: 1,
    presetName: 'Standard',
    ticketTypes: DEFAULT_TYPES.map((t) => ({ ...t })),
    roster: [],
    reviewers: {},
    granters: [],
    admins: [],
    allowlist: [],
    rulesVersion: 'rules-v3',
    sampleProjectKey: 'HELP',
    lossWindowDays: 30,
    staffReopenCounts: true,
    statusNames: { ready: [...DEFAULT_STATUS_NAMES.ready], done: [...DEFAULT_STATUS_NAMES.done] },
    doneStatusIds: [],
    scriptedActors: [],
    names: {},
    serviceDeskId: null,
    requestTypeIds: {},
    seedKeys: {},
    appAccountId: null,
    seedRequesterId: null,
    storageCheck: null,
    storageConfirm: null,
    requestTypeFieldId: null,
    timeZone: null,
    pathProbes: {},
    ruleActors: null,
    demoLoadedAt: null,
  };
}

/** The Demo preset with its six fixed spot checks mapped to this site's real issue keys. */
export function presetFor(cfg: StoredConfig): Preset {
  if (cfg.presetName === 'Standard') return STANDARD;
  const rule = DEMO.spotCheck;
  if (rule.kind !== 'fixed') return DEMO;
  return demoPreset(rule.issues.map((k) => cfg.seedKeys[k] ?? k));
}

export function engineConfig(cfg: StoredConfig, installKey: string): Config {
  return {
    preset: presetFor(cfg),
    ticketTypes: cfg.ticketTypes,
    roster: cfg.roster,
    reviewers: cfg.reviewers,
    granters: cfg.granters,
    admins: cfg.admins,
    allowlist: cfg.allowlist,
    installKey,
    rulesVersion: cfg.rulesVersion,
    lossWindowDays: cfg.lossWindowDays,
    staffReopenCounts: cfg.staffReopenCounts,
    sampleProjectKey: cfg.sampleProjectKey,
  };
}

export function isDoneName(cfg: StoredConfig, name: string | null | undefined): boolean {
  if (!name) return false;
  const n = name.trim().toLowerCase();
  return cfg.statusNames.done.some((d) => d.trim().toLowerCase() === n);
}
export function isReadyName(cfg: StoredConfig, name: string | null | undefined): boolean {
  if (!name) return false;
  const n = name.trim().toLowerCase();
  return cfg.statusNames.ready.some((d) => d.trim().toLowerCase() === n);
}
