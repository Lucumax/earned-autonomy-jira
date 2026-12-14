// Write-free reads for the two Rovo / MCP tools (amendment A4, boundary lines 1, 2 and 4).
//
// Why a separate file: the existing read paths can write (Store.installKey's first-run write, scrub, takeDecision, cacheUser,
// ensureViewerName, logDecision, putDecision, roster auto-add) and Store.readState folds a stale listing. None of that may be
// reachable from a tool. This file has no function that writes, and it narrows the real storage adapter to four reads.
//
// Jira is read with `asUser()` only: the caller's own permission decides what they may see. Only GET requests are made.

import api, { route } from '@forge/api';
import { deriveState, normalizeEvents, type State } from '../engine';
import { defaultConfig, engineConfig, type StoredConfig } from './config';
import { forgeKv, listingDigest, type Head, type KvLike } from './kv';
import type { Hold } from './gate';
import { K } from './store';

/** The only storage calls a tool may make. */
export type ReadKv = Pick<KvLike, 'get' | 'list' | 'getSecret' | 'getHead'>;

/** The real storage adapter, narrowed so that no write method exists on the object a tool receives. */
export function forgeReadKv(): ReadKv {
  const kv = forgeKv();
  return {
    get: (key) => kv.get(key),
    list: (prefix) => kv.list(prefix),
    getSecret: (key) => kv.getSecret(key),
    getHead: () => kv.getHead(),
  };
}

/** The record could not be read whole, or setup is unfinished. A tool answers with its failure line and nothing else. */
export class RecordUnreadable extends Error {}

export interface LatestDecision {
  closer: string;
  pass: boolean;
  text: string;
  at: number | null;
}

export interface ReadRecord {
  state: State;
  cfg: StoredConfig;
  /** The saved gate Holds, read in the same revision as the log. */
  holds: Record<string, Hold>;
  /** The latest saved gate decision for `opts.issue`, read in the same revision; null if there is none or none was asked for. */
  decision: LatestDecision | null;
}

/** Is this listing the log the head describes? Only a digest can say: a count cannot tell one stale listing from another of the same size. */
function listingCurrent(head: Head, records: ReadonlyArray<{ key: string }>): boolean {
  if (head.digest === undefined) return false;
  if (records.length !== head.count) return false;
  return listingDigest(records.map((r) => r.key)) === head.digest;
}

const sameHead = (a: Head, b: Head | undefined): boolean => b !== undefined && a.seq === b.seq && a.version === b.version && a.count === b.count && a.digest === b.digest;

/** An event value the engine could fold: an object that names its type. Anything else means the listing cannot be trusted. */
const isEventValue = (v: unknown): boolean => v !== null && typeof v === 'object' && !Array.isArray(v) && typeof (v as { type?: unknown }).type === 'string';

const sleep = (ms: number) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());

/**
 * Fold the log into state without writing anything. Fail closed (RecordUnreadable): no settings, no install key, no gate record
 * or no ledger head (setup unfinished); a head without a key digest; a listing that does not hash to the head's digest; a record that is
 * not an event; or a head that moved while the other records were read. One retry, then the failure.
 *
 * Freshness (A13.6). The head (revision `seq`, strongly consistent) is read before and after every other read and must be unchanged, and the
 * listing must hash to the head's key digest, so the events read are exactly the events committed at that revision. Events carry no
 * sequence number of their own, so "contiguous up to head.seq" is checked as this exact digest of the committed keys, which a count cannot give.
 *
 * The install key is read here and only here, and only because the engine needs it to fold the same state the Agents page folds (a
 * spot-check loss changes a status). It goes straight into the fold: never returned, logged or inspected.
 */
export async function readRecord(kv: ReadKv, now: number, opts: { issue?: string; lagMs?: number } = {}): Promise<ReadRecord> {
  const lagMs = opts.lagMs ?? 150;
  for (let attempt = 0; attempt < 2; attempt++) {
    const retry = async (why: string): Promise<'again'> => {
      if (attempt === 1) throw new RecordUnreadable(why);
      await sleep(lagMs);
      return 'again';
    };
    const head = await kv.getHead();
    if (!head) throw new RecordUnreadable('no ledger head');
    const listed = await kv.list<unknown>('ev#');
    if (!listingCurrent(head, listed)) {
      await retry('stale, partial or unverifiable listing');
      continue;
    }
    if (!listed.every((r) => isEventValue(r.value))) throw new RecordUnreadable('a stored record is not an event');
    // The engine's own validation (T1-FIX2, fix 3): an event it would reject or drop (a GRANT with missing fields, no id, an unknown type) would
    // make the folded status differ from the record's, so the tool answers with its failure line, never a status computed without it.
    if (normalizeEvents(listed.map((r) => r.value)).rejected.length > 0) throw new RecordUnreadable('a stored event the engine rejects');
    const [stored, zone, key, gate, holds, decision] = await Promise.all([
      kv.get<StoredConfig>(K.cfg),
      kv.get<unknown>(K.zone),
      kv.getSecret<string>(K.installKey),
      kv.get<unknown>(K.gate),
      kv.get<unknown>(K.holds),
      opts.issue === undefined ? Promise.resolve(null) : readLatestDecision(kv, opts.issue),
    ]);
    if (!sameHead(head, await kv.getHead())) {
      await retry('the record changed while it was read');
      continue;
    }
    if (!stored || typeof key !== 'string' || key.length === 0 || !gate) throw new RecordUnreadable('setup is unfinished');
    if (holds !== undefined && (holds === null || typeof holds !== 'object' || Array.isArray(holds))) throw new RecordUnreadable('the saved holds are unreadable');
    const cfg: StoredConfig = { ...defaultConfig(), ...stored };
    if (typeof zone === 'string') cfg.timeZone = zone;
    const state = deriveState(
      listed.map((r) => r.value),
      engineConfig(cfg, key),
      now,
    );
    return { state, cfg, holds: (holds ?? {}) as Record<string, Hold>, decision };
  }
  throw new RecordUnreadable('unreachable');
}

/** The governed project's key, from the settings alone (one plain read), so the caller's project check can run before the log is read. */
export async function readProjectKey(kv: ReadKv): Promise<string | null> {
  const stored = await kv.get<StoredConfig>(K.cfg);
  if (!stored || typeof stored !== 'object') return null;
  const key = (stored as Partial<StoredConfig>).sampleProjectKey ?? defaultConfig().sampleProjectKey;
  return typeof key === 'string' && /^[A-Z][A-Z0-9_]*$/.test(key) ? key : null;
}

/** The latest saved gate decision for a ticket, or null if there is none. A plain read of one key. */
export async function readLatestDecision(kv: ReadKv, issue: string): Promise<LatestDecision | null> {
  const v = await kv.get<Record<string, unknown>>(K.decision(issue));
  if (!v || typeof v !== 'object') return null;
  return {
    closer: typeof v.closer === 'string' ? v.closer : '',
    pass: v.pass === true,
    text: typeof v.text === 'string' ? v.text : '',
    at: typeof v.at === 'number' ? v.at : null,
  };
}

/**
 * What the caller (and only the caller) may do. Anything other than a clean HTTP 200 (401, 403, 404, 429, 5xx, a throw, a body that
 * does not say what was asked) is "no".
 */
export interface Browse {
  /** The account the `asUser()` session is (one GET of `myself`), or null. A tool compares it with the Forge context's principal. */
  myself(): Promise<string | null>;
  project(key: string): Promise<boolean>;
  /** The canonical key Jira returns for an issue the caller can browse, or null. A moved issue comes back under its new key. */
  issue(key: string): Promise<string | null>;
}

/**
 * The real caller-scoped check (probe 7b): GETs as the invoking user, of the smallest thing that proves access. An app-side
 * permission check is refused by Jira for a Forge app (HTTP 403), so it is not used. No session, an error or a throw is "no".
 */
export function forgeBrowse(): Browse {
  const read = async (path: () => Promise<{ status: number; json(): Promise<unknown> }>): Promise<Record<string, unknown> | null> => {
    try {
      const r = await path();
      if (r.status !== 200) return null;
      const body = await r.json();
      return body !== null && typeof body === 'object' ? (body as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  return {
    myself: async () => {
      const b = await read(() => api.asUser().requestJira(route`/rest/api/3/myself`));
      return typeof b?.accountId === 'string' && b.accountId.length > 0 ? b.accountId : null;
    },
    project: async (key) => (await read(() => api.asUser().requestJira(route`/rest/api/3/project/${key}`))) !== null,
    issue: async (key) => {
      const b = await read(() => api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=status`));
      return typeof b?.key === 'string' ? b.key : null;
    },
  };
}
