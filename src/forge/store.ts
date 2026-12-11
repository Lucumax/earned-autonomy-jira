// The storage adapter (spec 9.2). Everything the app keeps is in app-only Forge storage,
// every value is small, and nothing is read from issue or project properties.
//
// Layout (each value well under the 240 KiB limit, V: limits-kvs-ce page). Every key is a prefix
// plus the SHA-256 hex of an identity string, so it is always inside the live key alphabet and length (V).
//   cfg            StoredConfig, a few KB
//   tz             legacy (version 2.16.0): the site time zone. Read into cfg.timeZone and deleted by the next settings change
//   gate           GateRecord, kept under a 200 KiB soft limit and pruned (gate.ts)
//   hl             open Holds by cell (a signal whose author or direction Jira has not yet said)
//   bd#<h>         one Binding, under 1 KB
//   ev#<h>#r|u     one engine event, under 1 KB; the log is one key per event, never one big value
//   ul#<h>         cached Jira account type of a user
//   dl#<h>         the last refusal for a ticket (the panel repeats refusals, 5.3)
//   dg#<h>#<at>#t  every validator decision (F8): people, automation, outage passes, refusals
//   bp#<h>         a Done entry with no validator decision, or a pass past a refusal (probe 4 evidence)
//   pp#<h>         a per-path probe armed by an admin (setup check, F11)
//   tl             timeline points for the roster chart, at most 120 points
//   (entity) ledger-head / head   { seq, version, count, digest }: the one record every commit is conditional on (F1);
//                                  seq is the monotonic revision, up by one on EVERY commit including deletions
//   (secret) installKey           Forge secret store, never returned to a resolver or to Kestrel
//
// Commit protocol (F1). Every change to the log, the gate or a binding goes through `mutate`:
// read the head (strongly consistent), list the log, require the listing to hash to `head.digest`
// (query is eventually consistent, V; a count cannot see a delete plus an add), fold, and commit event + gate + touched bindings + new head in
// ONE transaction that is conditional on `head.seq`. A writer that lost the race re-reads and tries again.

import {
  TRUST_AFFECTING,
  authorOf,
  cellKey,
  dedupKey,
  deriveState,
  type AccountType,
  type Binding,
  type DecisionRecord,
  type EngineEvent,
  type State,
} from '../engine';
import { defaultConfig, engineConfig, type StoredConfig } from './config';
import { buildGate, type GateRecord, type Hold } from './gate';
import { EMPTY_HEAD, MAX_TX_OPS, keyHash, listingDigest, type Head, type KvLike, type TxOp } from './kv';
import { randomBytes } from 'node:crypto';

export const K = {
  cfg: 'cfg',
  zone: 'tz',
  /** The one lease that keeps a demo Load and a demo Reset from running together (seed.ts). */
  lease: 'ls',
  gate: 'gate',
  holds: 'hl',
  tl: 'tl',
  installKey: 'installKey',
  binding: (issue: string) => `bd#${keyHash(issue)}`,
  event: (e: EngineEvent) => `ev#${keyHash(dedupKey(e))}#${authorOf(e) === null ? 'u' : 'r'}`,
  user: (accountId: string) => `ul#${keyHash(accountId)}`,
  decision: (issue: string) => `dl#${keyHash(issue)}`,
  /** Decisions of one ticket sort by time under one prefix, so a trigger can find the one for a close. */
  decisionPrefix: (issue: string) => `dg#${keyHash(issue)}#`,
  decisionRow: (issue: string, at: number, tag: string) => `dg#${keyHash(issue)}#${String(at).padStart(14, '0')}#${tag}`,
  bypass: (issue: string, changelogId: string) => `bp#${keyHash(`${issue}|${changelogId}`)}`,
  probe: (path: string) => `pp#${keyHash(path)}`,
  audit: (at: number, tag: string) => `au#${String(at).padStart(14, '0')}#${tag}`,
};

export interface UserCache {
  accountType: AccountType;
  at: number;
}

/** One validator decision, as kept in storage and printed to the log (F8). */
export interface DecisionLog {
  issue: string;
  closer: string | null;
  pass: boolean;
  code: string;
  row: number;
  text: string;
  at: number;
  /** The close passed on a failed user lookup (engine reason). */
  reason?: 'LOOKUP_FAILED_PASSED';
  /** Set once a Jira history entry or the panel has taken this decision as its own. */
  consumedBy?: string;
}

export interface TimelinePointStored {
  step: string;
  at: number;
  needsYou: number;
  reviewsNoLongerDone: number;
  kestrelVpn: 'NEEDS_REVIEW' | 'TRUSTED' | 'HOLD' | 'PAUSED';
  kestrelVpnStreak: number;
}

export interface Rebuilt {
  state: State;
  ledgerVersion: number;
  gate: GateRecord;
  cfg: StoredConfig;
  /** The events the state was folded from (readState only), so a caller that needs both does not list the log twice. */
  events?: EngineEvent[];
}

export interface MutateCtx {
  events: EngineEvent[];
  head: Head;
  cfg: StoredConfig;
  installKey: string;
  now: number;
}
export interface MutatePlan {
  /** Events to add. Duplicates (same dedup identity) are dropped. */
  add?: EngineEvent[];
  /** Refuse the whole mutation with this message (a grant that no longer holds). */
  veto?: string;
  /** Events to delete (at most MAX_REMOVE per commit). */
  remove?: (e: EngineEvent) => boolean;
  /** At most this many removals in this commit (default MAX_REMOVE). */
  removeLimit?: number;
  /** Replace the open Holds: receives the current ones. */
  holds?: (cur: Record<string, Hold>) => Record<string, Hold>;
  /** Also rewrite the bindings of these issues. */
  touch?: string[];
  /** New settings, written in the same conditional commit as the rebuilt gate (updateConfig). Built from ctx.cfg, the settings read in this attempt. */
  cfg?: StoredConfig;
}
export interface MutateResult {
  ok: boolean;
  veto?: string;
  fresh: EngineEvent[];
  removed: number;
  rebuilt: Rebuilt | null;
}
export interface MutateOpts {
  /** Rewrite every binding (and delete bindings no longer in state), in several commits if needed. */
  full?: boolean;
}

export class StaleLogError extends Error {
  constructor() {
    super('The record could not be read completely. Try again shortly.');
  }
}
export class LeaseLostError extends Error {
  constructor() {
    super('Another demo load or reset holds the lease now.');
  }
}
export class ConfigConflictError extends Error {
  constructor() {
    super('Someone else changed this at the same time. Try again.');
  }
}
export class CommitConflictError extends Error {
  constructor() {
    super('The record kept changing. Try again.');
  }
}

export const MAX_ADD = 10;
export const MAX_REMOVE = 20;
const MAX_ATTEMPTS = 8;
const CONFIG_ATTEMPTS = 5;

/** The settings the gate record and the engine are built from. A change to any of them is committed with the rebuilt gate. */
const GATE_FIELDS = ['presetName', 'ticketTypes', 'roster', 'reviewers', 'granters', 'admins', 'allowlist', 'rulesVersion', 'lossWindowDays', 'staffReopenCounts', 'sampleProjectKey', 'doneStatusIds', 'requestTypeIds', 'requestTypeFieldId', 'timeZone'] as const;
const gateInputs = (c: StoredConfig): string => JSON.stringify(GATE_FIELDS.map((k) => c[k] ?? null));

let eventCounter = 0;
/** IDs sort in processing order: time first, then a counter (the engine breaks ties by ID). */
export function eventId(at: number, tag: string): string {
  eventCounter = (eventCounter + 1) % 1_000_000;
  return `${String(at).padStart(14, '0')}-${tag}-${String(eventCounter).padStart(6, '0')}`;
}

/**
 * Is this listing the log the head describes? (R2 #1.) The count alone cannot tell: after a delete and an add the count
 * is unchanged, yet an old listing still shows the deleted event and lacks the new one. The head's digest of event keys can.
 * A head written before R2 has no digest: the count is the only check there is.
 */
function listingCurrent(head: Head, records: ReadonlyArray<{ key: string }>): boolean {
  if (head.digest === undefined) return records.length >= head.count;
  return records.length === head.count && listingDigest(records.map((r) => r.key)) === head.digest;
}

const cloneJson = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const sleep = (ms: number) => (ms > 0 ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());

export class Store {
  /** Wait between listing retries while a listing is shorter than the head says (ms per attempt). */
  listLagMs = 150;
  constructor(public readonly kv: KvLike) {}

  // ------------------------------------------------------------ config and key

  /**
   * The settings. A site that ran version 2.16.0 may hold the time zone under its own key (`tz`); that value is read into
   * `timeZone` and the key is deleted by the next settings change (updateConfig), so an older site needs no migration step.
   */
  async getConfig(): Promise<StoredConfig> {
    return (await this.readConfig()).cfg;
  }
  private async readConfig(): Promise<{ cfg: StoredConfig; zoneKey: boolean }> {
    const [c, zone] = await Promise.all([this.kv.get<StoredConfig>(K.cfg), this.kv.get<unknown>(K.zone)]);
    const cfg = c ? { ...defaultConfig(), ...c } : defaultConfig();
    if (typeof zone === 'string') cfg.timeZone = zone;
    return { cfg, zoneKey: zone !== undefined };
  }
  /**
   * Write settings as they are, with no check. For setting up a store (tests, first install) only: every change made while the
   * app runs goes through updateConfig, which cannot write back an older copy of a list another admin just changed.
   */
  async saveConfig(cfg: StoredConfig): Promise<void> {
    await this.kv.set(K.cfg, cfg);
  }

  /**
   * The one way the settings change (LIVEFIX R2 A). `op` receives a fresh copy of the settings as stored NOW and applies one operation
   * (add X, remove X, set a field); it returns a message to refuse, or nothing. The copy is written in a transaction that is
   * conditional on the ledger head's revision (the same conditional write every event commit uses; the live stale-write check proved
   * it), so a change another writer committed in between makes this write fail, and the operation is applied again to the newer
   * settings. After a few conflicts it throws ConfigConflictError ("someone else changed this, try again").
   * A change to anything the gate record is built from is committed together with the rebuilt gate (mutate), so a gate is never
   * built from settings older than the ones stored; other changes (progress of a demo load, a viewer's name) write the settings alone
   * and still advance the revision, so a gate built before them is rejected and rebuilt from the newer settings.
   */
  async updateConfig(op: (cfg: StoredConfig) => string | void, now: number = Date.now(), step = 'config', owns?: { key: string; id: string }): Promise<{ ok: boolean; message?: string; cfg: StoredConfig }> {
    for (let attempt = 0; attempt < CONFIG_ATTEMPTS; attempt++) {
      const headRaw = (await this.kv.getHead()) ?? null;
      const { cfg: cur, zoneKey } = await this.readConfig(); // read AFTER the revision it is written under
      if (owns) await this.requireOwner(owns);
      const next = cloneJson(cur);
      const refusal = op(next);
      if (typeof refusal === 'string') return { ok: false, message: refusal, cfg: cur };
      if (JSON.stringify(next) === JSON.stringify(cur) && !zoneKey) return { ok: true, cfg: cur };
      if (gateInputs(cur) !== gateInputs(next)) {
        let said: string | undefined;
        try {
          const r = await this.mutate(now, step, async (c) => {
            if (owns) await this.requireOwner(owns);
            const n = cloneJson(c.cfg);
            const m = op(n);
            if (typeof m === 'string') {
              said = m;
              return { veto: m };
            }
            return { cfg: n };
          });
          return r.ok ? { ok: true, cfg: (r.rebuilt as Rebuilt).cfg } : { ok: false, message: said, cfg: cur };
        } catch (err) {
          if (err instanceof CommitConflictError) throw new ConfigConflictError();
          throw err;
        }
      }
      const head = headRaw ?? EMPTY_HEAD;
      const ops: TxOp[] = [{ op: 'set', key: K.cfg, value: next }];
      if (zoneKey) ops.push({ op: 'delete', key: K.zone });
      if (await this.kv.commit(ops, headRaw, { ...head, seq: head.seq + 1 })) return { ok: true, cfg: next };
    }
    throw new ConfigConflictError();
  }

  /** Refuse (LeaseLostError) unless the record under `owns.key` still names `owns.id`. Read under the revision the write is conditional on. */
  private async requireOwner(owns: { key: string; id: string }): Promise<void> {
    if (((await this.kv.get<{ id?: string }>(owns.key)) ?? {}).id !== owns.id) throw new LeaseLostError();
  }

  /**
   * One conditional write of plain keys. `decide` reads what it needs and returns the operations, or null to stop; they land only
   * if the ledger head is unchanged since just before `decide` ran, otherwise it reads and decides again. Used where a plain key
   * needs a compare-and-set (the demo lease).
   */
  async casWrite(decide: () => Promise<TxOp[] | null>): Promise<'written' | 'declined'> {
    for (let attempt = 0; attempt < CONFIG_ATTEMPTS; attempt++) {
      const headRaw = (await this.kv.getHead()) ?? null;
      const ops = await decide();
      if (ops === null) return 'declined';
      const head = headRaw ?? EMPTY_HEAD;
      if (await this.kv.commit(ops, headRaw, { ...head, seq: head.seq + 1 })) return 'written';
    }
    throw new ConfigConflictError();
  }

  /**
   * The install key is generated once, on first use, and kept in the Forge secret store.
   * It is returned only to backend code that builds the engine Config. No resolver output and
   * nothing Kestrel can reach contains it (A12).
   */
  async installKey(): Promise<string> {
    if (this.keyCache) return this.keyCache;
    const have = await this.kv.getSecret<string>(K.installKey);
    if (have) return (this.keyCache = have);
    const fresh = randomBytes(32).toString('hex');
    await this.kv.setSecretIfAbsent(K.installKey, fresh);
    const now = await this.kv.getSecret<string>(K.installKey);
    if (!now) throw new Error('The install key could not be stored.');
    return (this.keyCache = now);
  }
  /** The key never changes once stored, so one Store (one function call) reads it from storage once. */
  private keyCache: string | null = null;

  // ------------------------------------------------------------ the validator's read

  /**
   * One request for the gate record, the ticket's binding and the closer's cached lookup (V: batch get).
   * A failed key makes the whole read fail (KvPartialReadError): a partial read is never used (F7).
   * `gate` null with a successful read means the record has never been written (missing, not failed).
   */
  async readForValidator(
    issue: string,
    accountId: string,
  ): Promise<{ gate: GateRecord | null; binding: Binding | null; user: UserCache | null }> {
    const keys = [K.gate, K.binding(issue), K.user(accountId)];
    const m = await this.kv.batchGet<unknown>(keys);
    return {
      gate: (m.get(K.gate) as GateRecord | undefined) ?? null,
      binding: (m.get(K.binding(issue)) as Binding | undefined) ?? null,
      user: (m.get(K.user(accountId)) as UserCache | undefined) ?? null,
    };
  }

  async cacheUser(accountId: string, accountType: AccountType, at: number): Promise<void> {
    await this.kv.set(K.user(accountId), { accountType, at } satisfies UserCache);
  }

  async putDecision(rec: DecisionRecord & { at: number }): Promise<void> {
    await this.kv.set(K.decision(rec.issue), rec);
  }
  async getDecision(issue: string): Promise<(DecisionRecord & { at: number }) | null> {
    return (await this.kv.get<DecisionRecord & { at: number }>(K.decision(issue))) ?? null;
  }

  // ------------------------------------------------------------ the decision log (F8)

  async logDecision(rec: DecisionLog): Promise<string> {
    const key = K.decisionRow(rec.issue, rec.at, randomBytes(3).toString('hex'));
    await this.kv.set(key, rec);
    return key;
  }
  /** Decisions for one ticket, oldest first (a listing, so a very recent row can be missing). */
  async decisionsFor(issue: string): Promise<Array<{ key: string; value: DecisionLog }>> {
    return this.kv.list<DecisionLog>(K.decisionPrefix(issue));
  }
  /**
   * Take the validator's pass for a close made by `closer` at `at`: the latest unconsumed pass at or
   * before the history entry's time (a small skew allowed) and not older than ten minutes. One taker wins.
   */
  async takeDecision(issue: string, closer: string, at: number, takenBy: string): Promise<DecisionLog | null> {
    const pick = await this.findDecision(issue, closer, at, takenBy);
    if (!pick) return null;
    if (pick.value.consumedBy === takenBy) return pick.value;
    const claimed = await this.kv.setIfAbsent(`dc#${keyHash(pick.key)}`, takenBy);
    if (!claimed && (await this.kv.get(`dc#${keyHash(pick.key)}`)) !== takenBy) return null;
    await this.kv.set(pick.key, { ...pick.value, consumedBy: takenBy });
    return pick.value;
  }
  /** The same choice as takeDecision, without taking it (the panel reads the row; the history entry's owner takes it). */
  async findDecision(issue: string, closer: string, at: number, id: string): Promise<{ key: string; value: DecisionLog } | null> {
    const rows = (await this.decisionsFor(issue)).filter((r) => r.value.pass && r.value.closer === closer && (r.value.consumedBy === undefined || r.value.consumedBy === id));
    const fits = rows.filter((r) => r.value.at <= at + 60_000 && r.value.at >= at - 600_000);
    return fits[fits.length - 1] ?? null;
  }
  async pruneDecisions(before: number): Promise<number> {
    let n = 0;
    for (const r of await this.kv.list<DecisionLog>('dg#')) {
      if (r.value.at < before) {
        await this.kv.delete(r.key);
        await this.kv.delete(`dc#${keyHash(r.key)}`);
        n += 1;
      }
    }
    return n;
  }

  // ------------------------------------------------------------ reading the log

  async loadEvents(): Promise<EngineEvent[]> {
    return (await this.kv.list<EngineEvent>('ev#')).map((r) => r.value);
  }

  async ledgerVersion(): Promise<number> {
    return ((await this.kv.getHead()) ?? EMPTY_HEAD).version;
  }

  /** The head and the whole log, with the listing checked against the head's key digest (R2 #1). */
  async readLog(retries = 4): Promise<{ head: Head; headRaw: Head | null; records: Array<{ key: string; value: EngineEvent }>; stale: boolean }> {
    let last: { head: Head; headRaw: Head | null; records: Array<{ key: string; value: EngineEvent }> } | null = null;
    for (let i = 0; i <= retries; i++) {
      const headRaw = (await this.kv.getHead()) ?? null;
      const head = headRaw ?? EMPTY_HEAD;
      const records = await this.kv.list<EngineEvent>('ev#');
      last = { head, headRaw, records };
      if (listingCurrent(head, records)) return { ...last, stale: false };
      await sleep(this.listLagMs * (i + 1));
    }
    return { ...(last as NonNullable<typeof last>), stale: true };
  }

  /** Read-only fold for resolvers: no writes. A stale listing is folded as it is (the UI lags; no decision rests on it). */
  async readState(now: number): Promise<Rebuilt> {
    const cfg = await this.getConfig();
    const key = await this.installKey();
    const { head, records } = await this.readLog(2);
    const state = deriveState(records.map((r) => r.value), engineConfig(cfg, key), now);
    const holds = await this.getHolds();
    return { state, ledgerVersion: head.version, gate: buildGate(state, cfg, head.version, now, holds), cfg, events: records.map((r) => r.value) };
  }

  async getHolds(): Promise<Record<string, Hold>> {
    return (await this.kv.get<Record<string, Hold>>(K.holds)) ?? {};
  }

  // ------------------------------------------------------------ the one write path

  /**
   * Apply a plan to the log, the gate and the bindings in one conditional transaction (F1).
   * `build` runs on a consistent read and may be called again if another writer commits first,
   * so it must be a pure function of its input.
   */
  async mutate(
    now: number,
    step: string,
    build: (c: MutateCtx) => MutatePlan | Promise<MutatePlan>,
    opts: MutateOpts = {},
  ): Promise<MutateResult> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const key = await this.installKey();
      // The settings are read AFTER the revision (head) the commit is conditional on: a settings change committed in between moves the
      // head, so this commit fails and the attempt is made again on the newer settings (LIVEFIX R3 1).
      const { head, headRaw, records, stale } = await this.readLog();
      if (stale) throw new StaleLogError();
      const { cfg: cfg0, zoneKey } = await this.readConfig();
      let cfg = cfg0;
      const events = records.map((r) => r.value);
      const plan = await build({ events, head, cfg, installKey: key, now });
      if (plan.veto !== undefined) return { ok: false, veto: plan.veto, fresh: [], removed: 0, rebuilt: null };
      if (plan.cfg) cfg = plan.cfg;

      const known = new Set(records.map((r) => r.key));
      const fresh: EngineEvent[] = [];
      for (const e of plan.add ?? []) {
        const k = K.event(e);
        if (known.has(k) || (await this.kv.get(k)) !== undefined) continue; // a duplicate is a no-op (5.9)
        known.add(k);
        fresh.push(e);
      }
      const gone = plan.remove ? records.filter((r) => plan.remove!(r.value)).slice(0, plan.removeLimit ?? MAX_REMOVE) : [];
      const goneKeys = new Set(gone.map((r) => r.key));
      const kept = events.filter((_, i) => !goneKeys.has(records[i]!.key));
      const all = [...kept, ...fresh];

      const curHolds = await this.getHolds();
      const holds = plan.holds ? plan.holds(curHolds) : curHolds;
      const bump = fresh.some((e) => TRUST_AFFECTING.has(e.type)) || gone.length > 0;
      const nextKeys = [...records.filter((r) => !goneKeys.has(r.key)).map((r) => r.key), ...fresh.map((e) => K.event(e))];
      const next: Head = { seq: head.seq + 1, version: head.version + (bump ? 1 : 0), count: nextKeys.length, digest: listingDigest(nextKeys) };
      const state = deriveState(all, engineConfig(cfg, key), now);
      const gate = buildGate(state, cfg, next.version, now, holds);

      const ops: TxOp[] = [];
      for (const e of fresh) ops.push({ op: 'set', key: K.event(e), value: e });
      for (const r of gone) ops.push({ op: 'delete', key: r.key });
      ops.push({ op: 'set', key: K.gate, value: gate });
      if (plan.cfg) {
        ops.push({ op: 'set', key: K.cfg, value: plan.cfg });
        if (zoneKey) ops.push({ op: 'delete', key: K.zone });
      }
      if (plan.holds) ops.push({ op: 'set', key: K.holds, value: holds });

      // Bindings: the issues the new events name (always), or all of them on a full projection.
      const touched = new Set<string>(plan.touch ?? []);
      for (const e of fresh) if ('issue' in e) touched.add(e.issue);
      const extra: TxOp[] = [];
      if (opts.full) {
        const have = await this.kv.list<Binding>('bd#');
        const want = new Map(Object.values(state.bindings).map((b) => [K.binding(b.issue), b] as const));
        for (const [k, b] of want) extra.push({ op: 'set', key: k, value: b });
        for (const r of have) if (!want.has(r.key)) extra.push({ op: 'delete', key: r.key });
      } else {
        for (const issue of touched) {
          const b = state.bindings[issue];
          extra.push(b ? { op: 'set', key: K.binding(issue), value: b } : { op: 'delete', key: K.binding(issue) });
        }
      }

      // Chunks of at most 24 operations (25 with the head). The first chunk carries the events and the
      // gate, so trust changes at once; later chunks only finish the binding projection and are
      // conditional on the previous chunk's head, so they can never write over a newer commit.
      const room = MAX_TX_OPS - 1;
      if (ops.length > room) throw new Error('A commit carries too many events at once.');
      const first = [...ops, ...extra.slice(0, room - ops.length)];
      const rest = extra.slice(room - ops.length);
      let expected: Head | null = headRaw;
      let cur = next;
      let ok = await this.kv.commit(first, expected, cur);
      let lost = !ok;
      for (let i = 0; ok && i < rest.length; i += room) {
        expected = cur;
        cur = { ...cur, seq: cur.seq + 1 };
        ok = await this.kv.commit(rest.slice(i, i + room), expected, cur);
        if (!ok) lost = true;
      }
      if (!ok) {
        if (lost && attempt < MAX_ATTEMPTS - 1) continue;
        throw new CommitConflictError();
      }
      await this.pushTimeline(state, cfg, now, step).catch(() => undefined);
      return { ok: true, fresh, removed: gone.length, rebuilt: { state, ledgerVersion: next.version, gate, cfg } };
    }
    throw new CommitConflictError();
  }

  /** Append events (a duplicate is a no-op). Returns the events that were new. At most MAX_ADD per commit; more are split. */
  async appendEvents(events: readonly EngineEvent[], now: number = Date.now(), step = 'event'): Promise<EngineEvent[]> {
    const fresh: EngineEvent[] = [];
    for (let i = 0; i < events.length; i += MAX_ADD) {
      const chunk = events.slice(i, i + MAX_ADD);
      const r = await this.mutate(now, step, () => ({ add: chunk }));
      fresh.push(...r.fresh);
    }
    return fresh;
  }

  /** Delete events (for example Demo records). Several commits if there are many; each keeps the head's count right. */
  async deleteEvents(match: (e: EngineEvent) => boolean, now: number = Date.now()): Promise<number> {
    let n = 0;
    for (;;) {
      const r = await this.mutate(now, 'reset', () => ({ remove: match }));
      n += r.removed;
      if (r.removed < MAX_REMOVE) return n;
    }
  }

  /** Refresh the gate (and, with `full`, every binding) from the log. `extra` events are appended in the same commit. */
  async rebuild(now: number, extra: readonly EngineEvent[] = [], step = 'event', full = false): Promise<Rebuilt> {
    if (extra.length > MAX_ADD) {
      await this.appendEvents(extra.slice(MAX_ADD), now, step);
    }
    const r = await this.mutate(now, step, () => ({ add: extra.slice(0, MAX_ADD) }), { full });
    return r.rebuilt as Rebuilt;
  }

  // ------------------------------------------------------------ bypass log (A3 evidence)

  /** A Done entry that got past a refusal, or that the validator never saw: the validator was not on that path. */
  async logBypass(b: { issue: string; closer: string; row: number; at: number; changelogId: string; kind?: 'PAST_REFUSAL' | 'NO_DECISION' }): Promise<void> {
    await this.kv.set(K.bypass(b.issue, b.changelogId), { kind: 'PAST_REFUSAL', ...b });
  }
  async listBypass(): Promise<Array<{ issue: string; closer: string; row: number; at: number; changelogId: string; kind: 'PAST_REFUSAL' | 'NO_DECISION' }>> {
    return (await this.kv.list<{ issue: string; closer: string; row: number; at: number; changelogId: string; kind: 'PAST_REFUSAL' | 'NO_DECISION' }>('bp#')).map((r) => r.value);
  }
  async clearBypass(): Promise<void> {
    for (const r of await this.kv.list('bp#')) await this.kv.delete(r.key);
  }

  // ------------------------------------------------------------ audit

  async audit(at: number, entry: Record<string, unknown>): Promise<void> {
    await this.kv.set(K.audit(at, randomBytes(3).toString('hex')), { at, ...entry });
  }

  // ------------------------------------------------------------ timeline

  async getTimeline(): Promise<TimelinePointStored[]> {
    return (await this.kv.get<TimelinePointStored[]>(K.tl)) ?? [];
  }

  private async pushTimeline(state: State, cfg: StoredConfig, now: number, step: string): Promise<void> {
    const focus = cfg.scriptedActors[0] ?? cfg.roster[0]?.id ?? '';
    const dep = state.currentDeployments[focus] ?? '';
    const typeId = cfg.ticketTypes[0]?.id ?? '';
    const cell = state.cells[cellKey(focus, dep, typeId)];
    const point: TimelinePointStored = {
      step,
      at: now,
      needsYou: state.counters.needsYou,
      reviewsNoLongerDone: state.counters.reviewsNoLongerDone,
      kestrelVpn: cell?.status ?? 'NEEDS_REVIEW',
      kestrelVpnStreak: cell?.streak ?? 0,
    };
    const tl = await this.getTimeline();
    const last = tl[tl.length - 1];
    if (last && last.needsYou === point.needsYou && last.reviewsNoLongerDone === point.reviewsNoLongerDone && last.kestrelVpn === point.kestrelVpn && last.kestrelVpnStreak === point.kestrelVpnStreak) return;
    tl.push(point);
    while (tl.length > 120) tl.splice(1, 1); // keep the first point and the newest
    await this.kv.set(K.tl, tl);
  }

  async resetTimeline(): Promise<void> {
    await this.kv.set(K.tl, []);
  }
}
