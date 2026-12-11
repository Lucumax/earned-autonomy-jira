// A thin storage interface over Forge KVS (@forge/kvs). The real adapter is the only place
// that imports @forge/kvs; everything else (and every test) uses KvLike.
//
// Live facts (read 2026-12-09, see docs/reports/FORGE_REPORT.md):
//  V  kvs.transact() takes set/delete on plain KVS keys, all or nothing, at most 25 operations,
//     each key once, 4 MB.
//  V  A conditional write (set with `conditions`, or `check`) exists only for Custom Entity Store
//     records (an `entityName` is required in the typings and on the entities transaction page).
//  V  The Forge REST transaction page (rest/v1/api-group-transaction, read 2026-12-09) describes "Key-Value Store and/or
//     Custom Entity Store operations that must all succeed or fail together". The entity transaction page says "Each condition
//     is checked and must be true; if any condition is not met, the entire transaction will fail".
//  I  Neither page names the error code or status of a failed condition, and no page shows a plain set and a conditional
//     entity set in one @forge/kvs transaction. `selfTest()` proves both on the real site (reading BOTH records back after
//     a success and after a refusal, and requiring a recognisable condition-failure error) before the setup check can turn green.
// So the ledger head is one entity record. Every commit sets it with a condition on `seq`, in the
// same transaction as the event, the gate record and the touched bindings: they land together or not at all.

import { kvs, Filter, FilterConditions } from '@forge/kvs';
import { createHash } from 'node:crypto';

/** The ledger head: the one record every commit is conditional on. */
export interface Head {
  /**
   * The monotonic revision. Up by exactly one per commit, including a commit that only deletes (R2 #1). It is the
   * compare-and-set token: a commit lands only if the stored head still has the revision the writer read.
   */
  seq: number;
  /** The ledger version shown with a grant proposal (5.5): up by one per commit that lowers or changes trust. */
  version: number;
  /** Events committed and not deleted. Informational: a listing is judged by `digest`, never by this count alone. */
  count: number;
  /**
   * SHA-256 of the sorted event keys this revision holds. A listing (query is eventually consistent, V) is current only
   * if it hashes to this: a stale listing that still has the same number of events (one deleted, one added) differs.
   * Absent on a head written before R2; the count is used for such a head.
   */
  digest?: string;
}
export const EMPTY_HEAD: Head = { seq: 0, version: 0, count: 0 };

/** The digest of a set of event keys (order does not matter). */
export function listingDigest(keys: readonly string[]): string {
  return createHash('sha256').update([...keys].sort().join('\n')).digest('hex');
}

export type TxOp = { op: 'set'; key: string; value: unknown } | { op: 'delete'; key: string };
export const MAX_TX_OPS = 25;

/**
 * PASS: the refusal carried a code a Forge page documents for a failed condition (R3 #1). No page does (V, read 2026-12-09:
 * the KVS and entity error-handling pages and the transaction pages name no such code), so PASS cannot be reached today.
 * AMBER: the stale write was refused, both records read back unchanged, the code is not one a page documents for something
 * else, and no page documents a condition code: the code is recorded and an admin must confirm it. FAIL: anything else.
 */
export type SelfTestStatus = 'PASS' | 'AMBER' | 'FAIL';

export interface SelfTestResult {
  /** True only for PASS. */
  ok: boolean;
  status: SelfTestStatus;
  /** A transaction of one plain key and one conditional entity record committed, and BOTH reads back as written. */
  mixedTransaction: boolean;
  /** A stale condition was refused with a documented condition-failure code, and BOTH records read back unchanged (PASS only). */
  conditionBlocksStaleWrite: boolean;
  /** The error code storage gave for the refused stale write, verbatim (I: no page names it; this records what the site returns). */
  conflictCode: string | null;
  /** The HTTP status storage gave for it. */
  observedStatus: number | null;
  detail: string;
}

/** Error codes a Forge page documents for a failed condition or transaction. Empty: none does (V, 2026-12-09). */
export const DOCUMENTED_CONDITION_CODES: ReadonlySet<string> = new Set<string>();

/**
 * Codes the storage error-handling page documents for something OTHER than a failed condition (V, read 2026-12-09:
 * developer.atlassian.com/platform/forge/storage-reference/entities-errorhandling/ and the transaction pages). No page
 * names a code for a failed condition (the transaction page says only that the whole transaction fails). So a failed
 * condition is identified by exclusion: a client-side storage error (4xx, not 429) that carries a code none of these names.
 */
export const NON_CONDITION_CODES: ReadonlySet<string> = new Set([
  'RATE_LIMIT_EXCEEDED', 'TOO_MANY_REQUESTS', 'EMPTY_KEY', 'INVALID_KEY', 'INVALID_KEY_FORMAT', 'KEY_TOO_SHORT', 'KEY_TOO_LONG', 'NOT_FOUND', 'MAX_SIZE', 'MAX_DEPTH',
  'INVALID_FILTER_CONDITION', 'INVALID_FILTER_VALUES', 'LIST_QUERY_LIMIT_EXCEEDED', 'QUERY_WHERE_INVALID', 'QUERY_WHERE_FIELD_INVALID',
  'ENTITY_TYPE_TOO_SHORT', 'ENTITY_TYPE_TOO_LARGE', 'INVALID_ENTITY_TYPE', 'INVALID_ENTITY_VALUE', 'INVALID_ENTITY_ATTRIBUTE',
  'INVALID_ENTITY_INDEX', 'COMPLEX_QUERY_PAGE_LIMIT_NOT_IN_RANGE', 'EMPTY_FILTER_OPERATOR', 'INVALID_FILTER_OPERATORS_COMBINATION',
  'INSUFFICIENT_FILTER_VALUES', 'INTERNAL_SERVER_ERROR', 'UNAUTHORIZED', 'FORBIDDEN',
]);

/** The storage error a refused condition must look like: a ForgeKvsAPIError with a status 400 to 499 (not 429) and a code from outside the documented non-condition codes. */
export function conditionFailureCode(err: unknown): string | null {
  const e = err as { code?: unknown; responseDetails?: { status?: unknown } } | null;
  const code = typeof e?.code === 'string' && e.code.length > 0 ? e.code : null;
  const status = e?.responseDetails?.status;
  if (code === null || typeof status !== 'number') return null;
  if (status < 400 || status > 499 || status === 429) return null;
  if (NON_CONDITION_CODES.has(code)) return null;
  return code;
}

/** One or more keys of a batch read failed. The read is not trusted as a whole (spec 5.3 row 8). */
export class KvPartialReadError extends Error {
  constructor(public readonly failedKeys: readonly string[], why = '') {
    super(`storage could not read ${failedKeys.length} key(s)${why ? `: ${why}` : ''}`);
  }
}

/**
 * Forge lists a key that was never written under `failedKeys` with the code KEY_NOT_FOUND (seen live on walter-dev,
 * Dec 9 2026; the docs do not say so). Only that exact code means missing. Any other code, or none, is a failed read.
 */
export function refuseFailedKeys(failed: ReadonlyArray<{ key: string; error?: { code?: string; message?: string } }>): void {
  const bad = failed.filter((f) => f.error?.code !== 'KEY_NOT_FOUND');
  if (bad.length === 0) return;
  throw new KvPartialReadError(
    bad.map((f) => f.key),
    bad.map((f) => `${f.key.split('#')[0]} ${JSON.stringify(f.error ?? null)}`).join('; ').slice(0, 400),
  );
}

export interface KvLike {
  get<T>(key: string): Promise<T | undefined>;
  /** Plain last-write-wins set. With `ttlSeconds` Forge deletes the key by itself after that long. */
  set(key: string, value: unknown, opts?: { ttlSeconds?: number }): Promise<void>;
  /** Write only if the key does not exist (a conditional create: of two callers one gets true). Returns true when this call created it. */
  setIfAbsent(key: string, value: unknown, opts?: { ttlSeconds?: number }): Promise<boolean>;
  delete(key: string): Promise<void>;
  /** All entries whose key begins with the prefix, in key order. Eventually consistent (V). */
  list<T>(prefix: string): Promise<Array<{ key: string; value: T }>>;
  /**
   * One request for several keys. Missing keys are simply absent from the map. If any key FAILED
   * (as opposed to being missing) this throws KvPartialReadError: a partial read is never used.
   */
  batchGet<T>(keys: readonly string[]): Promise<Map<string, T>>;
  getSecret<T>(key: string): Promise<T | undefined>;
  /** Create the secret only if absent. Returns true when this call created it. */
  setSecretIfAbsent(key: string, value: unknown): Promise<boolean>;
  /** The ledger head, strongly consistent (entity get, V). Undefined before the first commit. */
  getHead(): Promise<Head | undefined>;
  /**
   * Commit the operations and the new head in ONE transaction, only if the head's `seq` is still
   * `expected.seq` (null: no head exists yet). Returns false ONLY when storage refused the condition
   * (a condition-failure error); nothing was written then. Throws on every other failure, including an
   * error that is not recognisably a failed condition, and nothing is assumed written then.
   */
  commit(ops: readonly TxOp[], expected: Head | null, next: Head): Promise<boolean>;
  /** Run the two live checks the design rests on (mixed transaction, conditional failure). */
  selfTest(): Promise<SelfTestResult>;
}

const PAGE = 100;
export const HEAD_ENTITY = 'ledger-head';
export const HEAD_KEY = 'head';
const SELFTEST_KEY = 'selftest';
const SELFTEST_PLAIN = 'st#selftest';

/** The shape the condition is typed against (the digest attribute is optional and never part of a condition). */
type HeadShape = { seq: number; version: number; count: number };
const seqIs = (seq: number | null) =>
  seq === null ? new Filter<HeadShape>().and('seq', FilterConditions.notExists()) : new Filter<HeadShape>().and('seq', FilterConditions.equalTo(seq));

const codeOf = (err: unknown): string | null => {
  const c = (err as { code?: unknown } | null)?.code;
  return typeof c === 'string' ? c : null;
};
const statusOf = (err: unknown): number | null => {
  const st = (err as { responseDetails?: { status?: unknown } } | null)?.responseDetails?.status;
  return typeof st === 'number' ? st : null;
};
/** The stale self-test write carries a sentinel far outside the counter the test steps through. */
const STALE_SENTINEL = 1_000_000_000;

/** Forge KVS. V: kvs.get/set/delete/query/batchGet/getSecret/setSecret/transact exist in @forge/kvs 2.1.4 typings. */
export function forgeKv(): KvLike {
  const headEntity = () => kvs.entity<Head>(HEAD_ENTITY);
  const readHead = async (): Promise<Head | undefined> => (await headEntity().get(HEAD_KEY)) ?? undefined;
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return (await kvs.get<T>(key)) ?? undefined;
    },
    async set(key, value, opts) {
      await kvs.set(key, value, opts?.ttlSeconds ? { ttl: { value: opts.ttlSeconds, unit: 'SECONDS' } } : undefined);
    },
    async setIfAbsent(key, value, opts) {
      try {
        await kvs.set(key, value, { keyPolicy: 'FAIL_IF_EXISTS', ...(opts?.ttlSeconds ? { ttl: { value: opts.ttlSeconds, unit: 'SECONDS' as const } } : {}) });
        return true;
      } catch (err) {
        // The error code for an existing key is not documented (I). Confirm by reading the key:
        // if it is there, this call lost the race; otherwise it is a real failure.
        if ((await kvs.get(key)) !== undefined) return false;
        throw err;
      }
    },
    async delete(key) {
      await kvs.delete(key);
    },
    async list<T>(prefix: string) {
      const out: Array<{ key: string; value: T }> = [];
      let cursor: string | undefined;
      for (;;) {
        let q = kvs.query().where('key', { condition: 'BEGINS_WITH', values: [prefix] }).limit(PAGE);
        if (cursor) q = q.cursor(cursor);
        const page = await q.getMany();
        for (const r of page.results) out.push({ key: r.key, value: r.value as T });
        if (!page.nextCursor) break;
        cursor = page.nextCursor;
      }
      return out;
    },
    async batchGet<T>(keys: readonly string[]) {
      const m = new Map<string, T>();
      // V: at most 25 keys per batch (kvs-batch page).
      for (let i = 0; i < keys.length; i += 25) {
        const res = await kvs.batchGet<T>(keys.slice(i, i + 25).map((key) => ({ key })));
        refuseFailedKeys(res.failedKeys);
        for (const r of res.successfulKeys) m.set(r.key, r.value);
      }
      return m;
    },
    async getSecret<T>(key: string) {
      return (await kvs.getSecret<T>(key)) ?? undefined;
    },
    async setSecretIfAbsent(key, value) {
      try {
        await kvs.setSecret(key, value, { keyPolicy: 'FAIL_IF_EXISTS' });
        return true;
      } catch (err) {
        if ((await kvs.getSecret(key)) !== undefined) return false;
        throw err;
      }
    },
    getHead: readHead,
    async commit(ops, expected, next) {
      if (ops.length + 1 > MAX_TX_OPS) throw new Error('A commit carries at most 24 operations.');
      let tx = kvs.transact();
      for (const o of ops) tx = o.op === 'set' ? tx.set(o.key, o.value) : tx.delete(o.key);
      tx = tx.set<HeadShape>(HEAD_KEY, next, { entityName: HEAD_ENTITY, conditions: seqIs(expected?.seq ?? null) });
      try {
        await tx.execute();
        return true;
      } catch (err) {
        // Only an error that is recognisably a refused condition means "someone else committed first".
        // Anything else (a quota, a bad key, an outage) is thrown: it must never be taken for a lost race.
        if (conditionFailureCode(err) !== null) return false;
        throw err;
      }
    },
    async selfTest() {
      // The self-test uses its own entity record and plain key, never the real head.
      const readPlain = async () => (await kvs.get<{ seq: number }>(SELFTEST_PLAIN)) ?? undefined;
      const readEnt = async () => (await kvs.entity<Head>(HEAD_ENTITY).get(SELFTEST_KEY)) ?? undefined;
      const write = (seq: number, cond: ReturnType<typeof seqIs>) =>
        kvs.transact().set(SELFTEST_PLAIN, { seq }).set<HeadShape>(SELFTEST_KEY, { seq, version: 0, count: 0 }, { entityName: HEAD_ENTITY, conditions: cond }).execute();
      const both = async () => JSON.stringify([await readPlain(), await readEnt()]);
      let mixed = false;
      let status: SelfTestStatus = 'FAIL';
      let conflictCode: string | null = null;
      let observedStatus: number | null = null;
      let detail = '';
      try {
        const probe = await readEnt();
        const n = (probe?.seq ?? 0) + 1;
        // 1. A mixed transaction commits, and BOTH records read back as written.
        await write(n, seqIs(probe ? probe.seq : null));
        const a = [await readPlain(), await readEnt()];
        if (a[0]?.seq !== n || a[1]?.seq !== n) {
          detail = 'The mixed transaction did not leave both records as written.';
        } else {
          // 2. A second commit with the now-correct condition also lands (the condition works in the positive direction).
          await write(n + 1, seqIs(n));
          const b = [await readPlain(), await readEnt()];
          if (b[0]?.seq !== n + 1 || b[1]?.seq !== n + 1) {
            detail = 'A write with the correct condition did not leave both records as written.';
          } else {
            mixed = true;
            // 3. A stale write (expects n, the record is at n + 1) must be refused, and must leave BOTH records exactly as they were.
            // It writes a sentinel no earlier step used (R3 #1), so a record that changed shows up whatever the refusal looked like.
            const before = await both();
            let refusal: unknown = null;
            let accepted = false;
            try {
              await write(STALE_SENTINEL + n, seqIs(n));
              accepted = true;
            } catch (err) {
              refusal = err;
            }
            const unchanged = (await both()) === before;
            conflictCode = codeOf(refusal);
            observedStatus = statusOf(refusal);
            const seen = `code ${conflictCode ?? 'none'}, HTTP ${observedStatus ?? 'none'}`;
            if (accepted) detail = 'A write with a stale condition was accepted.';
            else if (!unchanged) detail = `The stale write was refused (${seen}) but one of the two records changed.`;
            else if (conflictCode !== null && DOCUMENTED_CONDITION_CODES.has(conflictCode) && conditionFailureCode(refusal) !== null) {
              status = 'PASS';
            } else if (conditionFailureCode(refusal) === null || DOCUMENTED_CONDITION_CODES.size > 0) {
              detail = `The stale write was refused with ${seen}, which is not a documented failed-condition error.`;
            } else {
              status = 'AMBER';
              detail = `The stale write was refused (${seen}) and both records read back unchanged, but no Forge page names a failed-condition code. An admin must confirm this code before the check can turn green.`;
            }
          }
        }
      } catch (err) {
        detail = `The storage self-test failed: ${err instanceof Error ? err.message : 'unknown error'}`;
        conflictCode = codeOf(err);
        observedStatus = statusOf(err);
      }
      const ok = status === 'PASS';
      return {
        ok,
        status,
        mixedTransaction: mixed,
        conditionBlocksStaleWrite: ok,
        conflictCode,
        observedStatus,
        detail: detail || (ok ? 'Mixed transaction and conditional failure both behaved; both records read back as expected.' : 'A check did not behave as designed.'),
      };
    },
  };
}

/** SHA-256 hex of an identity string: 64 characters from [0-9a-f], inside the live key alphabet and length (V, limits page). */
export function keyHash(identity: string): string {
  return createHash('sha256').update(identity).digest('hex');
}

/** The live key rule (V: limits-kvs-ce page, read 2026-12-09): a key matches this and is at most 500 characters. */
export const KEY_RE = /^(?!\s+$)[a-zA-Z0-9:._\s\-#]+$/;
export const KEY_MAX = 500;
export function isValidKey(key: string): boolean {
  return key.length > 0 && key.length <= KEY_MAX && KEY_RE.test(key);
}
