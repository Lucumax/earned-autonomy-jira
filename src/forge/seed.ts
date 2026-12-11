// Seed loader (spec 7, 9.4) and Reset (J5), through Jira REST, code only. Nothing here has
// run against Jira: probes 5 and 6 decide whether each step works, and every step has the
// fallback the spec names (a guided step; a second real account as requester).
//
// V (live docs, read 2026-12-08): POST /rest/servicedeskapi/request takes serviceDeskId,
// requestTypeId, requestFieldValues, raiseOnBehalfOf (scope write:servicedesk-request);
// POST /rest/servicedeskapi/customer takes email and displayName (scope
// manage:servicedesk-customer, needs the Jira Administrator permission); the request type
// API documents only GET (so request types cannot be created by REST, V by absence);
// POST /rest/api/3/project creates a project (manage:jira-configuration).
// I: the Cloud projectTemplateKey (see jira.ts) and every permission an app account has.

import {
  AGENTS,
  PEOPLE,
  SEED_TICKETS,
  issueIdOf,
  seedHistoryEvents,
  type EngineEvent,
} from '../engine';
import { isDoneName, type StoredConfig } from './config';
import type { IssueFacts, JiraLike } from './jira';
import { ConfigConflictError, K, LeaseLostError, MAX_REMOVE, type Store } from './store';

export const SAMPLE_LABEL = 'EA-SAMPLE';
/** Tickets Kestrel works (groups A to F). Kestrel's own app searches by these labels. */
export const KESTREL_LABEL = 'EA-KESTREL';
/** HELP-43 in the seed table: In progress after Start work. */
export const KESTREL_WIP_LABEL = 'EA-KESTREL-WIP';
export const HISTORY_LABEL = 'EA-HISTORY';

export interface SeedDeps {
  store: Store;
  jira: JiraLike;
  now: () => number;
}

export interface SeedResult {
  ok: boolean;
  message: string;
  /** Plain steps for the admin when a part could not run (the spec 9.4 guided fallback). */
  guided: string[];
  created: number;
  /** Stopped only because of the time limit: the admin page carries on by itself. */
  more?: boolean;
  /** One app account that looks like Kestrel, offered to the admin to add (never added without a click). */
  kestrelCandidate?: { accountId: string; displayName: string };
}

const TYPE_NAMES: Record<string, string> = { vpn: 'VPN', hardware: 'Hardware', software: 'Software' };

/** Map the seed's account and key placeholders onto this site. */
export function remapEvents(
  events: readonly EngineEvent[],
  ids: Readonly<Record<string, string>>,
  keys: Readonly<Record<string, string>>,
): EngineEvent[] {
  const mapStr = (v: string): string => {
    const direct = ids[v];
    if (direct !== undefined) return direct;
    const dep = /^(acct-[a-z]+)@(d\d+)$/.exec(v);
    if (dep && ids[dep[1]!] !== undefined) return `${ids[dep[1]!]}@${dep[2]}`;
    const k = keys[v];
    if (k !== undefined) return k;
    return v;
  };
  const walk = (x: unknown): unknown => {
    if (typeof x === 'string') return mapStr(x);
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === 'object') {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(x as Record<string, unknown>)) o[k] = k === 'id' || k === 'changelogId' || k === 'type' ? v : walk(v);
      return o;
    }
    return x;
  };
  return events.map((e) => {
    const m = walk(e) as EngineEvent & { issue?: string };
    if (typeof m.issue === 'string' && 'issueId' in m) (m as { issueId: string }).issueId = issueIdOf(m.issue);
    return m;
  });
}

function labelsFor(group: string, num: number): string[] {
  const l = [SAMPLE_LABEL];
  if (group === 'G') l.push(HISTORY_LABEL);
  else l.push(num === 43 ? KESTREL_WIP_LABEL : KESTREL_LABEL);
  return l;
}

/** A Forge resolver call is cut off after 25 s, so one press works for about this long, saves its place and asks for another press. */
export const LOAD_BUDGET_MS = 12_000;
/** A Load or Reset holds the lease for this long at most. A call ends within 25 s, so a call that died frees it by itself. */
export const LEASE_MS = 30_000;

const markerOf = (seedKey: string, ticketTypeId: string): string => `SAMPLE: ${TYPE_NAMES[ticketTypeId]} request ${Number(seedKey.slice(5))}`;
const markerFor = (seedKey: string): string => markerOf(seedKey, SEED_TICKETS.find((t) => t.key === seedKey)?.ticketTypeId ?? '');

// ---- one Load or Reset at a time ---------------------------------------------------------------------------------------

interface Lease {
  op: 'load' | 'reset';
  /** The owner token: only the holder can release it. */
  id: string;
  until: number;
}
/** Stop starting Jira writes when less than this much of the lease is left: a write that runs past the lease could overlap the next holder's. */
export const LEASE_SAFETY_MS = 8_000;
/**
 * Take the lease, or null when another Load or Reset holds it. The lease is a plain key, so taking it, taking over an expired one and
 * releasing it are all conditional writes on the ledger head (Store.casWrite): of two callers that both see an expired lease, one commits
 * and the other reads again, sees the new lease and gives way. Nothing deletes a lease it did not read as its own.
 */
async function takeLease(deps: SeedDeps, op: Lease['op']): Promise<Lease | null> {
  const now = deps.now();
  const lease: Lease = { op, id: `${op}-${now}-${Math.random().toString(36).slice(2, 10)}`, until: now + LEASE_MS };
  try {
    const r = await deps.store.casWrite(async () => {
      const cur = await deps.store.kv.get<Lease>(K.lease);
      if (cur && typeof cur.until === 'number' && cur.until > now) return null;
      return [{ op: 'set', key: K.lease, value: lease }];
    });
    return r === 'written' ? lease : null;
  } catch (err) {
    if (err instanceof ConfigConflictError) return null;
    throw err;
  }
}
async function dropLease(deps: SeedDeps, lease: Lease): Promise<void> {
  await deps.store.casWrite(async () => ((await deps.store.kv.get<Lease>(K.lease))?.id === lease.id ? [{ op: 'delete', key: K.lease }] : null));
}
/** Thrown by the guard when too little lease is left to start another Jira write. The call saves nothing more and asks for another press. */
class LeaseLow extends Error {}
const LEASE_PAUSE = 'Paused so that a call never outlasts its lease. Press the button again to carry on.';
const LEASE_LOST = 'Another demo load or reset took over, so this call stopped. Wait about 30 seconds and press the button again.';
/** The one guard: every Jira write goes through it, so the lease time is checked immediately before the write. */
const guardFor = (deps: SeedDeps, lease: Lease) => async <T>(write: () => Promise<T>): Promise<T> => {
  if (deps.now() > lease.until - LEASE_SAFETY_MS) throw new LeaseLow();
  return write();
};
const BUSY_TEXT = 'A demo load or reset is already running (in another tab, or one that has just stopped). Wait about 30 seconds, then press the button again.';

// ---- what is stored, and how old settings read ---------------------------------------------------------------------------

type Phase = NonNullable<StoredConfig['seedPhase']> | 'setup';
/** Where Load resumes. A record with no phase starts again from the set-up, which only fills in what is missing. */
export const seedPhaseOf = (cfg: StoredConfig): Phase => cfg.seedPhase ?? 'setup';
/** Keys known to carry their labels. Settings from before this was kept: a finished load's requests were labelled by the older code (seen live), a partial one's are checked again. */
function labelledKeys(cfg: StoredConfig): Set<string> {
  if (cfg.seedLabelled) return new Set(cfg.seedLabelled);
  return new Set(cfg.demoLoadedAt !== null ? Object.values(cfg.seedKeys) : []);
}
export const demoHasData = (cfg: StoredConfig): boolean =>
  cfg.demoLoadedAt !== null || Object.keys(cfg.seedKeys).length > 0 || Object.keys(cfg.seedPending ?? {}).length > 0 || cfg.resetTally !== undefined; // an unfinished Reset keeps Reset open

/** Put the labels on a created request, check the answer, and say whether it now has them all. A failed call is never taken as done. */
async function ensureLabels(deps: SeedDeps, jw: Guard, key: string, labels: readonly string[]): Promise<boolean> {
  try {
    const have = (await deps.jira.getIssue(key))?.labels ?? [];
    for (const l of labels) {
      if (have.includes(l)) continue;
      if (!(await jw(() => deps.jira.addLabel(key, l)))) return false;
    }
    const now = (await deps.jira.getIssue(key))?.labels ?? [];
    return labels.every((l) => now.includes(l));
  } catch (err) {
    if (err instanceof LeaseLow) throw err;
    return false;
  }
}
type Guard = ReturnType<typeof guardFor>;

export async function loadDemo(deps: SeedDeps, viewerId: string, viewerName: string): Promise<SeedResult> {
  const lease = await takeLease(deps, 'load');
  if (!lease) return { ok: false, created: 0, message: BUSY_TEXT, guided: [] };
  try {
    return await loadDemoLocked(deps, viewerId, viewerName, lease);
  } catch (err) {
    if (err instanceof ConfigConflictError) return { ok: false, created: 0, message: err.message, guided: [] };
    if (err instanceof LeaseLow) return { ok: false, created: 0, message: LEASE_PAUSE, guided: [], more: true };
    if (err instanceof LeaseLostError) return { ok: false, created: 0, message: LEASE_LOST, guided: [] };
    throw err;
  } finally {
    await dropLease(deps, lease).catch(() => undefined);
  }
}

/** The display name the Kestrel app's account has on a site (live, Dec 10). Anything else is not taken to be it. */
export const KESTREL_ACCOUNT_NAME = 'Kestrel scripted actor';

/** Look for the Kestrel app among Jira's users: exactly one app account with exactly that name. Otherwise say why not. */
export async function findKestrel(deps: { jira: JiraLike }): Promise<{ id: string | null; why: string }> {
  const r = await deps.jira.searchUsers('Kestrel').catch((err: unknown) => ({ ok: false as const, status: 0, message: err instanceof Error ? err.message : 'the call did not finish' }));
  if (!r.ok) return { id: null, why: `Could not search Jira's users for Kestrel (${r.message}).` };
  const apps = r.data.filter((u) => u.accountType === 'app' && u.displayName === KESTREL_ACCOUNT_NAME);
  if (apps.length === 1) return { id: apps[0]!.accountId, why: '' };
  return { id: null, why: apps.length === 0 ? `No app account named "${KESTREL_ACCOUNT_NAME}" was found in Jira's users.` : `${apps.length} app accounts named "${KESTREL_ACCOUNT_NAME}" were found, so none was chosen.` };
}

/** The working copy of the settings for one call: every change is one operation on the settings as stored now (Store.updateConfig). */
interface Settings {
  cfg: StoredConfig;
  /** Save progress. Only while this call still holds the lease: the check is part of the same conditional write. */
  upd(fn: (c: StoredConfig) => void): Promise<void>;
  /** Run a Jira write only if enough lease is left (see guardFor). */
  jw: Guard;
  /** Throws LeaseLow when too little lease is left. Given to a Jira call that makes more than one POST, to run just before each. */
  check(): void;
}
const settingsOf = async (deps: SeedDeps, lease: Lease): Promise<Settings> => {
  const st: Settings = {
    cfg: await deps.store.getConfig(),
    async upd(fn) {
      st.cfg = (await deps.store.updateConfig(fn, deps.now(), 'config', { key: K.lease, id: lease.id })).cfg;
    },
    jw: guardFor(deps, lease),
    check() {
      if (deps.now() > lease.until - LEASE_SAFETY_MS) throw new LeaseLow();
    },
  };
  return st;
};

async function loadDemoLocked(deps: SeedDeps, viewerId: string, viewerName: string, lease: Lease): Promise<SeedResult> {
  const now = deps.now();
  const leaseLow = () => deps.now() > lease.until - LEASE_SAFETY_MS;
  const outOfTime = () => deps.now() - now > LOAD_BUDGET_MS || leaseLow();
  const st = await settingsOf(deps, lease);
  const guided: string[] = [];
  if (st.cfg.resetTally) return { ok: false, created: 0, message: 'A reset is not finished. Press Reset demo until it says it is done, then load again.', guided };
  // A roster entry named Kestrel counts only when Jira says that account is an app: a person who happens to be called Kestrel is not it.
  let kestrel: { id: string } | undefined;
  let why = '';
  for (const a of st.cfg.roster.filter((x) => x.displayName.toLowerCase() === 'kestrel')) {
    const u = await deps.jira.getUser(a.id).catch(() => null);
    if (u?.accountType === 'app') {
      kestrel = a;
      break;
    }
    why = `The roster entry named Kestrel (${a.id}) is not an app account in Jira, so it is not used.`;
  }
  if (!kestrel) {
    // Never added silently: the admin is asked, and the add happens on the admin's click (admin.ts addFoundKestrel).
    const found = await findKestrel(deps);
    if (found.id && !why) {
      return {
        ok: false,
        created: 0,
        message: `Found ${KESTREL_ACCOUNT_NAME} (${found.id}). Add it to the roster?`,
        guided: [],
        kestrelCandidate: { accountId: found.id, displayName: KESTREL_ACCOUNT_NAME },
      };
    }
    return {
      ok: false,
      created: 0,
      message: 'Kestrel is not on the roster yet.',
      guided: [why || found.why, 'Install the Kestrel app, copy its account ID from the user list, and add it on this page as an agent named Kestrel (scripted actor). Then press Load demo data again.'],
    };
  }

  // A continuation resumes at the step the last call finished: the earlier steps are never replayed (LIVEFIX 7).
  let phase = seedPhaseOf(st.cfg);
  if (phase !== 'setup' && (!st.cfg.serviceDeskId || !st.cfg.seedRequesterId)) phase = 'setup';
  let created = 0;
  // The step that has not yet done anything in this call always gets to act once, so every call advances even when the work before it was slow.
  let acted = 0;
  const history = SEED_TICKETS.filter((x) => x.group === 'G');

  if (phase === 'setup') {
    const early = await setupStep(deps, st, kestrel, viewerId, viewerName, guided);
    if (early) return early;
    phase = 'create';
    await st.upd((c) => { c.seedPhase = 'create'; });
  }
  const sd = st.cfg.serviceDeskId as string;
  const linId = st.cfg.seedRequesterId as string;

  if (phase === 'create') {
    // 5. Create the 60 requests in seed order, resumable: each is mapped and labelled separately and the result saved before the next.
    const labelled = labelledKeys(st.cfg);
    const pause = (): SeedResult => ({ ok: false, created, message: `${Object.keys(st.cfg.seedKeys).length} of ${SEED_TICKETS.length} SAMPLE requests are in so far.`, guided, more: true });
    const unlabelled: string[] = [];
    for (const t of SEED_TICKETS) {
      const seedKey = t.key;
      const num = Number(seedKey.slice(5));
      if (st.cfg.seedKeys[seedKey] && labelled.has(st.cfg.seedKeys[seedKey] as string)) continue;
      if (leaseLow() || (acted > 0 && outOfTime())) return pause();
      acted += 1;
      if (!st.cfg.seedKeys[seedKey]) {
        // A creation that ended without an answer may have made a request that the app never learned of. The app does not guess:
        // it stops, and says which title may now exist twice (LIVEFIX R3 4).
        if (st.cfg.seedPending?.[seedKey]) {
          guided.push(`A call that made "${markerFor(seedKey)}" did not finish, so Jira may already hold a request with that title. Open the matches in the sample project and check that each is a SAMPLE ticket made by this app (it carries the SAMPLE label), then press Reset demo and load again.`);
          return { ok: false, created, message: 'Loading stopped: a request may exist twice.', guided };
        }
      }
      if (!st.cfg.seedKeys[seedKey]) {
        const requester = t.requesterId === PEOPLE.leo ? viewerId : linId;
        await st.upd((c) => { c.seedPending = { ...(c.seedPending ?? {}), [seedKey]: { at: now } }; }); // before the call: if this call ends mid-way, the next one knows to look for the request
        let r: Awaited<ReturnType<JiraLike['createRequest']>>;
        try {
          r = await st.jw(() => deps.jira.createRequest({
            serviceDeskId: sd,
            requestTypeId: st.cfg.requestTypeIds[t.ticketTypeId] as string,
            summary: markerOf(seedKey, t.ticketTypeId),
            description: 'SAMPLE ticket created by Earned Autonomy for the demo. Reset demo deletes it.',
            raiseOnBehalfOf: requester,
            beforePost: st.check,
          }));
        } catch (err) {
          if (err instanceof LeaseLow) {
            await st.upd((c) => { delete c.seedPending?.[seedKey]; }); // nothing was sent
            throw err;
          }
          r = { ok: false, key: null, message: 'The call to Jira did not finish.', maybeCreated: true };
        }
        if (!r.ok || !r.key) {
          if (!r.maybeCreated) await st.upd((c) => { delete c.seedPending?.[seedKey]; }); // Jira said no: nothing was made
          guided.push(`Stopped at ${seedKey}: ${r.message}${r.maybeCreated ? ` Jira may already hold a request titled "${markerFor(seedKey)}": open the matches in the sample project and check that each is a SAMPLE ticket made by this app (it carries the SAMPLE label), then press Reset demo and load again.` : ' Press Load again to continue.'}`);
          return { ok: false, created, message: 'Not all sample requests could be created.', guided };
        }
        const key = r.key;
        let id = r.id ?? null;
        if (!id) id = (await deps.jira.getIssue(key).catch(() => null))?.id ?? null;
        created += 1;
        await st.upd((c) => { // saved one by one, so a cut-off call never makes a request twice
          c.seedKeys[seedKey] = key;
          if (id) c.seedIds = { ...(c.seedIds ?? {}), [seedKey]: id };
          delete c.seedPending?.[seedKey];
        });
      }
      const key = st.cfg.seedKeys[seedKey] as string;
      if (await ensureLabels(deps, st.jw, key, labelsFor(t.group, num))) {
        labelled.add(key);
        await st.upd((c) => { c.seedLabelled = [...new Set([...(c.seedLabelled ?? [...labelledKeys(c)]), key])]; });
      } else unlabelled.push(seedKey);
    }
    if (unlabelled.length > 0) {
      guided.push(`${unlabelled.length} request(s) exist but Jira did not accept their labels (${unlabelled.slice(0, 5).join(', ')}${unlabelled.length > 5 ? ', ...' : ''}). Kestrel finds tickets by label, so press Load again to retry; nothing is created twice.`);
      return { ok: false, created, message: 'The sample requests are not all labelled yet.', guided };
    }
    phase = 'history';
    await st.upd((c) => { c.seedPhase = 'history'; });
    if (outOfTime()) return pauseAfterCreate(st.cfg, created, guided);
  }

  if (phase === 'history') {
    // 6. Seed history events (Kestrel Software, Heron VPN, Wren reopen), remapped to this site, source SEED.
    const idMap: Record<string, string> = {
      [PEOPLE.maya]: viewerId,
      [PEOPLE.nora]: viewerId,
      [PEOPLE.leo]: viewerId,
      [PEOPLE.lin]: linId,
      [AGENTS.kestrel]: kestrel.id,
    };
    const events = remapEvents(seedHistoryEvents(), idMap, st.cfg.seedKeys);
    await st.upd((c) => { c.demoLoadedAt = now; });
    await deps.store.appendEvents(events, now, 'load');
    await deps.store.rebuild(now, [], 'load', true);
    phase = 'closing';
    await st.upd((c) => { c.seedPhase = 'closing'; });
    if (outOfTime()) return pauseAfterCreate(st.cfg, created, guided);
  }

  if (phase === 'done') {
    // Pressed again after a finished load: only history requests that are still open are tried again.
    const closed = new Set(st.cfg.seedClosed ?? []);
    if (st.cfg.appAccountId !== null && history.some((t) => !closed.has(st.cfg.seedKeys[t.key] as string))) {
      phase = 'closing';
      await st.upd((c) => { c.seedPhase = 'closing'; c.seedCloseTried = []; });
    }
  }

  if (phase === 'closing') {
    // 7. Close the history tickets as the app (row 2, allowlisted), so the board matches the seed table. Each press tries each
    // ticket once and remembers which; a ticket that cannot be closed never holds up the ones after it.
    const closed = new Set(st.cfg.seedClosed ?? []);
    const tried = new Set(st.cfg.seedCloseTried ?? []);
    if (st.cfg.appAccountId === null) guided.push('Could not read the app account. Seeded history stays open until you close it by hand.');
    else {
      let attempts = 0;
      for (const t of history) {
        const key = st.cfg.seedKeys[t.key] as string;
        if (closed.has(key) || tried.has(key)) continue;
        if (leaseLow() || (attempts > 0 && outOfTime())) {
          return { ok: false, created, message: `All SAMPLE requests are in. ${closed.size} of ${history.length} history requests are closed so far.`, guided, more: true };
        }
        attempts += 1;
        const move = (id: string) => st.jw(() => deps.jira.transition(key, id, 'app').catch(() => undefined));
        const findDone = async () => (await deps.jira.getTransitions(key).catch(() => [])).find((x) => isDoneName(st.cfg, x.toName));
        let done = await findDone();
        if (!done) {
          // Many workflows have no move from the first status straight into Done: start the work first.
          const start = (await deps.jira.getTransitions(key).catch(() => [])).find((x) => x.toName.trim().toLowerCase() === 'in progress');
          if (start && (await move(start.id))?.ok) done = await findDone();
        }
        const moved = done ? await move(done.id) : undefined;
        tried.add(key);
        if (moved?.ok) closed.add(key);
        await st.upd((c) => {
          c.seedCloseTried = [...new Set([...(c.seedCloseTried ?? []), key])];
          if (moved?.ok) c.seedClosed = [...new Set([...(c.seedClosed ?? []), key])];
        });
      }
      if (closed.size < history.length) guided.push(`${history.length - closed.size} of ${history.length} history requests could not be closed. Check that the workflow has a move from In Progress into Done, then press Load again.`);
    }
    await st.upd((c) => { c.seedCloseTried = []; c.seedPhase = 'done'; if (c.demoReadyAt === undefined) c.demoReadyAt = deps.now(); });
  }
  return { ok: true, created, message: `Demo data loaded: ${Object.keys(st.cfg.seedKeys).length} SAMPLE requests.`, guided };
}

function pauseAfterCreate(cfg: StoredConfig, created: number, guided: string[]): SeedResult {
  return { ok: false, created, message: `All SAMPLE requests are in. ${(cfg.seedClosed ?? []).length} history requests are closed so far.`, guided, more: true };
}

/** Steps 1 to 4: roles, the app's own account, the project and its request types, the sample requester. Returns a result when the load cannot go on. */
async function setupStep(deps: SeedDeps, st: Settings, kestrel: { id: string }, viewerId: string, viewerName: string, guided: string[]): Promise<SeedResult | null> {
  const me = await deps.jira.myself().catch(() => null);
  // 1 and 2. Roles: the installing user plays Maya (reviewer, granter), Nora (admin) and Leo (requester of HELP-41); the app's own
  // account is on the automation allowlist so it can close the seeded history (not an agent, so not an exemption for one).
  await st.upd((c) => {
    c.presetName = 'Demo';
    c.names[viewerId] = viewerName;
    c.admins = uniq([...c.admins, viewerId]);
    c.granters = uniq([...c.granters, viewerId]);
    for (const t of c.ticketTypes) c.reviewers[t.id] = uniq([...(c.reviewers[t.id] ?? []), viewerId]);
    if (!c.scriptedActors.includes(kestrel.id)) c.scriptedActors = [kestrel.id, ...c.scriptedActors];
    for (const [id, name, version] of [[AGENTS.heron, 'Heron', 'Model B 2.1'], [AGENTS.wren, 'Wren', 'Model C 1.0']] as const) {
      if (!c.roster.some((a) => a.id === id)) c.roster = [...c.roster, { id, displayName: name, version }];
    }
    c.allowlist = c.allowlist.filter((id) => !c.roster.some((a) => a.id === id));
    if (me) {
      c.appAccountId = me.accountId;
      if (!c.roster.some((a) => a.id === me.accountId)) c.allowlist = uniq([...c.allowlist, me.accountId]);
    }
  });
  if (!me) guided.push('Could not read the app account. Seeded history stays open until you close it by hand.');

  // 3. Project and request types (probe 5).
  const proj = await st.jw(() => deps.jira.createProjectIfAbsent(st.cfg.sampleProjectKey, 'Employee Help', viewerId, st.check).catch((err) => {
    if (err instanceof LeaseLow) throw err;
    return { ok: false, message: 'The project call failed.' };
  }));
  if (!proj.ok) guided.push(`Create a company-managed Jira Service Management project with the key ${st.cfg.sampleProjectKey} (name: Employee Help), then press Load again. ${proj.message}`);
  const sd = st.cfg.serviceDeskId ?? (await deps.jira.getServiceDeskId(st.cfg.sampleProjectKey).catch(() => null));
  if (!sd) return { ok: false, created: 0, message: 'The sample project is not ready.', guided };
  const rts = await deps.jira.listRequestTypes(sd).catch(() => []);
  const types: Record<string, string> = {};
  const missing: string[] = [];
  for (const [id, name] of Object.entries(TYPE_NAMES)) {
    const found = rts.find((r) => r.name.trim().toLowerCase() === name.toLowerCase());
    if (found) types[id] = found.id;
    else missing.push(name);
  }
  await st.upd((c) => { c.serviceDeskId = sd; Object.assign(c.requestTypeIds, types); });
  if (missing.length > 0) {
    guided.push(`Add these request types in Project settings, Request types, then press Load again: ${missing.join(', ')}. (Atlassian's create call for request types is experimental and leaves them off the portal, so this step stays by hand.)`);
    return { ok: false, created: 0, message: 'The request types are not all there.', guided };
  }

  // 4. Seeded customer Lin (probe 6), else a verified second real account chosen by an admin. Never the installer (F12).
  let linId = st.cfg.seedRequesterId;
  if (!linId) {
    const c = await st.jw(() => deps.jira.createCustomer('lin.sample@example.com', 'Lin (SAMPLE)').catch(() => ({ ok: false, accountId: null, message: '' })));
    if (c.ok && c.accountId) {
      const lin = c.accountId;
      linId = lin;
      await st.upd((x) => { x.seedRequesterId = lin; x.names[lin] = 'Lin (SAMPLE)'; });
    }
  }
  if (!linId) {
    guided.push(
      'No seeded customer could be created. Choose a second real account as the requester ("Seed requester" on this page), or create the sample requests by hand and adopt them. A reviewer is never credited for a request they filed, so you are not used as the requester of the other sample tickets (spec section 7).',
    );
    return { ok: false, created: 0, message: 'The sample requester is missing.', guided };
  }
  // The requester must be able to raise requests in this service desk (best effort; the request call reports a refusal).
  await st.jw(() => deps.jira.addCustomerToServiceDesk(sd, linId).catch(() => false));
  return null;
}

const uniq = (a: string[]): string[] => [...new Set(a)];

export interface ResetResult {
  ok: boolean;
  message: string;
  deletedIssues: number;
  deletedEvents: number;
  more?: boolean;
}

type Removal = 'deleted' | 'gone' | 'skipped' | 'unclear' | 'failed';

/**
 * Remove one SAMPLE request, by its immutable issue ID (the one recorded when it was made; for a request loaded before IDs were
 * recorded, the ID its key resolves to now). Immediately before the delete, read it again. It is deleted only if ALL hold: the ID is
 * resolved, the title is the one this app gave it, it is in the sample project, it carries the SAMPLE label, and the app's record holds it.
 * A request that positively is not ours (another title or project, or a label somebody removed after we saw it) is left alone
 * ('skipped'). One we cannot decide about (no title or ID in Jira's answer, or a label we never saw land) is kept in the list, to be
 * named ('unclear'). A failed read or delete is 'failed' and is kept for a retry; a 404 is 'gone'.
 *
 * What remains: Jira has no conditional delete, so a person who removes the label and takes the ticket in the moment between that
 * read and the DELETE request (one request, normally well under a second) can still lose it.
 */
async function removeSample(deps: SeedDeps, jw: Guard, cfg: StoredConfig, seedKey: string, key: string): Promise<Removal> {
  const recorded = cfg.seedIds?.[seedKey];
  // No recorded ID: this app never saw the immutable ID of what it made, so it does not delete by a key that could now name another ticket.
  if (!recorded) return 'skipped';
  let facts: IssueFacts | null;
  try {
    facts = await deps.jira.getIssue(recorded);
  } catch {
    return 'failed';
  }
  if (!facts) return 'gone';
  if (!facts.id || typeof facts.summary !== 'string' || facts.summary === '') return 'unclear';
  if (facts.summary !== markerFor(seedKey) || facts.projectKey !== cfg.sampleProjectKey || facts.id !== recorded) return 'skipped';
  if (!facts.labels.includes(SAMPLE_LABEL)) return labelledKeys(cfg).has(key) ? 'skipped' : 'unclear';
  const id = facts.id;
  const ok = await jw(() => deps.jira.deleteIssue(id).catch(() => false));
  return ok ? 'deleted' : 'failed';
}

/** Delete only SAMPLE items: the seed and Demo events, their bindings and evidence, Demo grants, and issues that carry the SAMPLE label. */
export async function resetDemo(deps: SeedDeps): Promise<ResetResult> {
  const lease = await takeLease(deps, 'reset');
  if (!lease) return { ok: false, message: BUSY_TEXT, deletedIssues: 0, deletedEvents: 0 };
  try {
    return await resetDemoLocked(deps, lease);
  } catch (err) {
    if (err instanceof ConfigConflictError) return { ok: false, message: err.message, deletedIssues: 0, deletedEvents: 0 };
    if (err instanceof LeaseLow) return { ok: false, message: LEASE_PAUSE, deletedIssues: 0, deletedEvents: 0, more: true };
    if (err instanceof LeaseLostError) return { ok: false, message: LEASE_LOST, deletedIssues: 0, deletedEvents: 0 };
    throw err;
  } finally {
    await dropLease(deps, lease).catch(() => undefined);
  }
}

async function resetDemoLocked(deps: SeedDeps, lease: Lease): Promise<ResetResult> {
  const now = deps.now();
  const leaseLow = () => deps.now() > lease.until - LEASE_SAFETY_MS;
  const outOfTime = () => deps.now() - now > LOAD_BUDGET_MS || leaseLow();
  const st = await settingsOf(deps, lease);
  const tally = st.cfg.resetTally ?? { issues: 0, events: 0, skipped: [] };
  let acted = 0;
  const result = (ok: boolean, message: string, more?: boolean): ResetResult => ({ ok, message, deletedIssues: tally.issues, deletedEvents: tally.events, ...(more ? { more } : {}) });
  /** Save how far this call got: slots removed, and the tally. One operation on the settings as stored now. */
  const removed: Array<[string, string]> = [];
  const persist = async (): Promise<void> => {
    await st.upd((c) => {
      for (const [sk, key] of removed) {
        delete c.seedKeys[sk];
        if (c.seedIds) delete c.seedIds[sk];
        c.seedLabelled = (c.seedLabelled ?? []).filter((k) => k !== key);
        c.seedClosed = (c.seedClosed ?? []).filter((k) => k !== key);
      }
      c.resetTally = tally;
    });
    removed.length = 0;
  };
  const pause = async (left: string): Promise<ResetResult> => {
    await persist();
    return result(false, left, true);
  };

  if (tally.step === undefined) {
    // A request whose creation ended without an answer is never searched for or touched: Reset has no ID for it. It is named at the end.
    tally.unresolved ??= Object.keys(st.cfg.seedPending ?? {}).filter((k) => !st.cfg.seedKeys[k]).map(markerFor);
    const unsure: string[] = [];
    let failed = 0;
    for (const [seedKey, key] of Object.entries(st.cfg.seedKeys)) {
      if (leaseLow() || (acted > 0 && outOfTime())) return pause(`${Object.keys(st.cfg.seedKeys).length - removed.length} SAMPLE requests are left to delete.`);
      acted += 1;
      let r: Removal;
      try {
        r = await removeSample(deps, st.jw, st.cfg, seedKey, key);
      } catch (err) {
        if (err instanceof LeaseLow) return pause(`${Object.keys(st.cfg.seedKeys).length - removed.length} SAMPLE requests are left to delete.`);
        throw err;
      }
      if (r === 'failed') {
        failed += 1; // kept in the list, so another Reset tries it again
        continue;
      }
      if (r === 'unclear') {
        unsure.push(key);
        continue;
      }
      if (r === 'deleted') tally.issues += 1;
      if (r === 'skipped') tally.skipped.push(key);
      await deps.store.kv.delete(K.decision(key)).catch(() => undefined);
      removed.push([seedKey, key]);
    }
    await persist();
    if (failed > 0 || unsure.length > 0) {
      // Nothing else is reset while a request is still there: Reset stays available and says what is left.
      return result(
        false,
        `${failed + unsure.length} SAMPLE request(s) are still there. ${failed > 0 ? `${failed} could not be deleted yet (Jira did not answer). ` : ''}${unsure.length > 0 ? `${unsure.length} could not be confirmed as sample requests, so they were kept: ${unsure.slice(0, 8).join(', ')}. ` : ''}Press Reset demo again, or check them in Jira.${tally.skipped.length > 0 ? ` ${tally.skipped.length} other request(s) were left alone.` : ''}`,
      );
    }
    tally.step = 'events';
  }

  // The demo records, a slice at a time: each call removes what it can before the time limit and the next one carries on.
  if (tally.step === 'events') {
    for (let more = true; more; ) {
      if (leaseLow() || (acted > 0 && outOfTime())) return pause(`${tally.events} sample records removed so far. Press Reset demo again to finish.`);
      acted += 1;
      const r = await deps.store.mutate(now, 'reset', () => ({ remove: (e: EngineEvent) => e.source === 'SEED' || e.source === 'DEMO' }));
      tally.events += r.removed;
      more = r.removed >= MAX_REMOVE;
    }
    tally.step = 'bypass';
    await persist();
  }
  // Then the evidence log, a slice at a time, and the chart's points.
  if (tally.step === 'bypass') {
    for (const b of await deps.store.kv.list('bp#')) {
      if (leaseLow() || (acted > 0 && outOfTime())) return pause('Clearing the evidence log. Press Reset demo again to finish.');
      acted += 1;
      await deps.store.kv.delete(b.key);
    }
    await deps.store.resetTimeline();
    tally.step = 'rebuild';
    await persist();
  }
  if (leaseLow() || (acted > 0 && outOfTime())) return pause('Almost done. Press Reset demo again to finish.');
  const skipped = tally.skipped;
  const orphans = tally.unresolved ?? [];
  const done = result(
    true,
    `Demo reset: ${tally.events} sample records and ${tally.issues} SAMPLE requests deleted.${orphans.length > 0 ? ` ${orphans.length} create call(s) did not answer, so a request with each of these titles may still be in Jira. Open any ticket with one of these titles and check that it is a SAMPLE ticket made by this app before you touch it: ${orphans.slice(0, 8).join('; ')}.` : ''}${skipped.length > 0 ? ` ${skipped.length} request(s) were left alone because they have no recorded ID, no longer carry the SAMPLE label, are in another project or have another title: ${skipped.slice(0, 8).join(', ')}.` : ''} Your own data was not touched.`,
  );
  await deps.store.rebuild(now, [], 'reset', true);
  await st.upd((c) => {
    c.seedKeys = {};
    c.seedIds = {};
    c.seedLabelled = [];
    c.seedPending = {};
    c.seedClosed = [];
    c.seedCloseTried = [];
    delete c.seedPhase;
    delete c.demoReadyAt;
    delete c.resetTally;
    c.demoLoadedAt = null;
  });
  return done;
}

/** Events with source SEED or DEMO, their close claims and the bypass log. LIVE events stay. */
export async function deleteDemoRecords(store: Store): Promise<number> {
  const n = await store.deleteEvents((e) => e.source === 'SEED' || e.source === 'DEMO');
  await store.clearBypass();
  await store.resetTimeline();
  return n;
}

/** Switching to Standard deletes Demo grants and evidence (5.11). */
export async function switchPreset(deps: SeedDeps, to: StoredConfig['presetName']): Promise<string> {
  const cfg = await deps.store.getConfig();
  if (cfg.presetName === to) return `Already on ${to}.`;
  if (to === 'Standard') await deleteDemoRecords(deps.store);
  await deps.store.updateConfig((c) => { c.presetName = to; }, deps.now());
  return to === 'Standard' ? 'Standard preset on. Demo grants and evidence were deleted.' : 'Demo ladder on (SIMULATED). It runs only in the sample project.';
}
