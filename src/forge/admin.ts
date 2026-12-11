// Backend for the UI Kit admin page: setup check, roster and declared versions, reviewer and
// may-grant lists, automation allowlist, preset, demo data. Every write needs an admin whose
// identity is the Forge context accountId, never the payload.

import { addToAllowlist, addToRoster, parseTimeZone, resolveTimeZone, type EngineEvent } from '../engine';
import type { PathProbe, StoredConfig } from './config';
import { demoHasData, findKestrel, loadDemo, resetDemo, switchPreset } from './seed';
import { ConfigConflictError, eventId } from './store';
import { runReconcile } from './reconcile';
import { sourceFor, type ResolverContext, type ResolverDeps } from './resolvers';
import { prepareWorkflow } from './workflow';

export const VERSION_LINE = 'Versions are known only when you record them. Ask your vendors to tell you.';
export const COVERAGE_OK = 'Validator active on every path into Done';
export const COVERAGE_PATHS = ['Native Jira transition', 'REST transition as the actor', 'Bulk transition'] as const;
const BULK_PATH = 'Bulk transition';

export type PathResult = 'not started' | 'waiting for the move' | 'validator ran' | 'got past the validator' | 'unexpected decision';

export interface SetupCheck {
  /** True only when every item passed, the storage self-test passed, and every path has a recorded probe result. */
  coverageVerified: boolean;
  headline: string;
  items: Array<{ ok: boolean; text: string }>;
  paths: Array<{ path: string; issue: string | null; result: PathResult }>;
}

export interface AdminView {
  viewerId: string;
  isAdmin: boolean;
  setup: SetupCheck;
  versionLine: string;
  preset: StoredConfig['presetName'];
  ticketTypes: Array<{ id: string; name: string; reviewers: Array<{ id: string; name: string }> }>;
  granters: Array<{ id: string; name: string }>;
  admins: Array<{ id: string; name: string }>;
  allowlist: Array<{ id: string; name: string }>;
  roster: Array<{ id: string; name: string; declaredVersion: string; scripted: boolean; discovered: boolean }>;
  statusNames: StoredConfig['statusNames'];
  demoLoaded: boolean;
  bypassCount: number;
  paths: readonly string[];
  seedRequester: { id: string; name: string } | null;
  /** The failed-condition code the last self-test saw and no page names, while it awaits an admin's confirmation; else null. */
  storageAwaitingCode: string | null;
  requestTypeFieldId: string | null;
  /** The zone refusals and this page print times in (the site zone), "UTC" while none is known. */
  timeZone: string;
  /** True when that zone came from an admin's Jira profile; false means it is the UTC fallback. */
  timeZoneKnown: boolean;
  /** The sample project is known to exist (the demo loader found or made it): the "Prepare the demo workflow" button is shown. */
  helpProjectExists: boolean;
  quickStart: QuickStep[];
}

export interface QuickStep {
  n: 1 | 2 | 3 | 4;
  title: string;
  detail: string;
  /** done, next (the one to do now), or waiting. */
  state: 'done' | 'next' | 'waiting';
  status: string;
}

const TYPE_IDS = ['vpn', 'hardware', 'software'] as const;

/** The four setup steps and where this site is in them, from the stored settings only (no Jira call). */
export function quickStart(cfg: StoredConfig, viewerId: string): QuickStep[] {
  const loaded = cfg.seedPhase === 'done';
  const projectMade = cfg.serviceDeskId !== null;
  const typesOk = TYPE_IDS.every((t) => Boolean(cfg.requestTypeIds[t]));
  const isMaya = viewerId !== '' && cfg.ticketTypes.length > 0 && cfg.ticketTypes.every((t) => (cfg.reviewers[t.id] ?? []).includes(viewerId)) && cfg.granters.includes(viewerId);
  const workflowOk = cfg.workflowReadyAt !== undefined;
  const raw: Array<Omit<QuickStep, 'state'> & { done: boolean; forOrder: boolean }> = [
    {
      n: 1,
      title: 'Load demo data',
      detail: 'Creates the Employee Help project and the sample tickets. Press it once to make the project, and again after step 2 to make the tickets.',
      status: loaded ? 'Done' : projectMade ? (typesOk ? 'Project made. Press it again to make the tickets' : 'Project made. Tickets wait for step 2') : 'Not started',
      done: loaded,
      // Once the project exists and the request types are missing, the next thing to do is step 2, not this.
      forOrder: loaded || (projectMade && !typesOk),
    },
    {
      n: 2,
      title: 'Add three request types: VPN, Hardware, Software',
      detail: 'Project settings, Request types. About 2 minutes by hand: Jira has no public call for this.',
      status: typesOk ? 'Done' : projectMade ? 'Not done' : 'Waits for step 1',
      done: typesOk,
      forOrder: typesOk,
    },
    {
      n: 3,
      title: 'Prepare the demo workflow',
      detail: 'Adds Ready for review and puts the close gate on every move into Done.',
      status: workflowOk ? 'Done' : projectMade ? 'Not done' : 'Waits for step 1',
      done: workflowOk,
      forOrder: workflowOk,
    },
    {
      n: 4,
      title: 'Make yourself Maya: reviewer for all three types and on the may-grant list',
      detail: 'One click below.',
      status: isMaya ? 'Done' : 'Not done',
      done: isMaya,
      forOrder: isMaya,
    },
  ];
  const next = raw.find((s) => !s.forOrder)?.n;
  return raw.map((s) => ({ n: s.n, title: s.title, detail: s.detail, status: s.status, state: s.done ? 'done' : s.n === next ? 'next' : 'waiting' }));
}

const nm = (cfg: StoredConfig, id: string): { id: string; name: string } => ({ id, name: cfg.names[id] ?? id });

/** The effective roster: the configured agents plus those the event log added (discovered app accounts). */
async function effectiveRoster(deps: ResolverDeps, cfg: StoredConfig): Promise<Array<{ id: string; displayName: string; version: string; discovered: boolean }>> {
  const base = cfg.roster.map((a) => ({ id: a.id, displayName: a.displayName, version: a.version, discovered: false }));
  let live: Array<{ id: string; displayName: string; version: string }> = [];
  try {
    live = (await deps.store.readState(deps.now())).state.roster;
  } catch {
    live = [];
  }
  const have = new Set(base.map((a) => a.id));
  return [...base, ...live.filter((a) => !have.has(a.id)).map((a) => ({ id: a.id, displayName: a.displayName, version: a.version, discovered: true }))];
}

/**
 * The result of each armed path (R2 #11). The validator payload does not say which path a move took (V by absence), so
 * a path is only as good as its own ticket: the decision must be ON that ticket, after arming, from the closer the probe
 * expects, with the outcome and table row it expects. A decision on the ticket that does not match (another closer, a
 * refusal where a pass was expected) verifies nothing and is shown as such. A bypass on the ticket fails the path.
 */
async function pathResults(deps: ResolverDeps, cfg: StoredConfig): Promise<SetupCheck['paths']> {
  const bypass = await deps.store.listBypass();
  const out: SetupCheck['paths'] = [];
  for (const path of COVERAGE_PATHS) {
    const probe = cfg.pathProbes[path];
    if (!probe) {
      out.push({ path, issue: null, result: 'not started' });
      continue;
    }
    // The bulk path counts only by a REFUSAL of the scripted agent on its ticket (R3 #4): a pass there verifies nothing. A probe
    // armed with any other expectation is not trusted and must be armed again.
    if (path === BULK_PATH && (probe.expect.pass !== false || probe.expect.row !== 4)) {
      out.push({ path, issue: probe.issue, result: 'not started' });
      continue;
    }
    if (bypass.some((b) => b.issue === probe.issue && b.at >= probe.armedAt)) {
      out.push({ path, issue: probe.issue, result: 'got past the validator' });
      continue;
    }
    const seen = (await deps.store.decisionsFor(probe.issue).catch(() => [])).filter((r) => r.value.at >= probe.armedAt);
    const matches = seen.some((r) => r.value.closer === probe.expect.closer && r.value.pass === probe.expect.pass && r.value.row === probe.expect.row);
    out.push({ path, issue: probe.issue, result: matches ? 'validator ran' : seen.length > 0 ? 'unexpected decision' : 'waiting for the move' });
  }
  return out;
}

/**
 * What a path's probe expects. REST as the actor uses the scripted agent when there is one (refused on a ticket it never worked:
 * row 4). The bulk path REQUIRES the scripted agent's refusal (R3 #4); with no scripted agent there is no expectation, so it cannot be armed.
 */
function expectationFor(cfg: StoredConfig, path: string, armedBy: string): PathProbe['expect'] | null {
  const agent = cfg.scriptedActors[0];
  if (path === BULK_PATH) return agent ? { closer: agent, pass: false, row: 4 } : null;
  if (path === 'REST transition as the actor' && agent) return { closer: agent, pass: false, row: 4 };
  return { closer: armedBy, pass: true, row: 3 };
}

/** The self-test status the setup check goes by. A result stored before R3 has none: it counts as AMBER (it was accepted by exclusion) when it passed, FAIL otherwise. */
function storageStatus(storage: NonNullable<StoredConfig['storageCheck']>): 'PASS' | 'AMBER' | 'FAIL' {
  return storage.status ?? (storage.ok ? 'AMBER' : 'FAIL');
}
/** Is the stored AMBER result covered by an admin confirmation of the same code, for the same run? */
function storageConfirmed(cfg: StoredConfig): boolean {
  const s = cfg.storageCheck;
  const c = cfg.storageConfirm;
  return s !== null && c !== null && storageStatus(s) === 'AMBER' && s.conflictCode !== null && c.code === s.conflictCode && c.runAt === s.at;
}
function storageItem(cfg: StoredConfig): { ok: boolean; text: string } {
  const s = cfg.storageCheck;
  if (s === null) return { ok: false, text: 'Storage self-test not run on this site yet. Run it before the first live use.' };
  const st = storageStatus(s);
  if (st === 'PASS') return { ok: true, text: 'Storage self-test passed (mixed transaction, stale write refused with a documented failed-condition code).' };
  if (st === 'AMBER') {
    const code = s.conflictCode ?? 'none';
    if (storageConfirmed(cfg)) return { ok: true, text: `Storage self-test: the stale write was refused with code ${code}, which no Forge page names; confirmed by ${cfg.names[cfg.storageConfirm!.by] ?? cfg.storageConfirm!.by}.` };
    return { ok: false, text: `Storage self-test AMBER: the stale write was refused with code ${code} (HTTP ${s.observedStatus ?? 'unknown'}), which no Forge page names. An admin must confirm that code on this page.` };
  }
  return { ok: false, text: `Storage self-test failed: ${s.detail}` };
}

/** Rule actors must be allowlisted before their rules run (R2 #13). Unlisted means unknown: not ok. */
function ruleActorItem(cfg: StoredConfig): { ok: boolean; text: string } {
  if (cfg.ruleActors === null) {
    return { ok: false, text: 'Automation rule actors are not listed yet. Name the account each Jira Automation rule runs as (including "Automation for Jira") and add it to the allowlist BEFORE the rule is switched on; an unlisted app account that acts is put on the roster at Needs review.' };
  }
  const missing = cfg.ruleActors.filter((id) => !cfg.allowlist.includes(id));
  if (missing.length > 0) {
    return { ok: false, text: `${missing.length} automation rule actor(s) are not on the allowlist: ${missing.map((id) => cfg.names[id] ?? id).join(', ')}. Add each before its rule runs.` };
  }
  return { ok: true, text: cfg.ruleActors.length === 0 ? 'The admin lists no automation rule actors.' : `Every listed automation rule actor (${cfg.ruleActors.length}) is on the allowlist.` };
}

export async function setupCheck(deps: ResolverDeps, cfg: StoredConfig): Promise<SetupCheck> {
  const gate = await deps.store.kv.get<unknown>('gate');
  const bypass = await deps.store.listBypass();
  const roster = await effectiveRoster(deps, cfg);
  const unconfirmed = roster.filter((a) => a.discovered);
  const paths = await pathResults(deps, cfg);
  const items: SetupCheck['items'] = [
    { ok: gate !== undefined, text: gate !== undefined ? 'The record is readable.' : 'The record has not been written yet. It is created when the first agent acts or you load demo data.' },
    { ok: roster.length > 0, text: roster.length > 0 ? `${roster.length} agent(s) on the roster.` : 'No agent is on the roster yet.' },
    { ok: unconfirmed.length === 0, text: unconfirmed.length === 0 ? 'Every agent on the roster is confirmed.' : `${unconfirmed.length} app account(s) were found acting and put on the roster at Needs review (${unconfirmed.map((a) => a.displayName).join(', ')}). Confirm each as an agent, or release it to the automation allowlist.` },
    ruleActorItem(cfg),
    { ok: Object.values(cfg.reviewers).some((l) => l.length > 0), text: Object.values(cfg.reviewers).some((l) => l.length > 0) ? 'Reviewers are listed.' : 'No reviewer is listed. Nobody can approve.' },
    { ok: cfg.granters.length > 0, text: cfg.granters.length > 0 ? 'A granter is listed.' : 'No one is on the may-grant list. Nobody can grant trust.' },
    { ok: cfg.doneStatusIds.length > 0, text: cfg.doneStatusIds.length > 0 ? 'Done statuses are known.' : 'No Done status has been seen yet. It is learned from the first close, so Done to Done moves are not recognised until then.' },
    { ok: bypass.length === 0, text: bypass.length === 0 ? 'No close has got past a refusal or the validator.' : `${bypass.length} close(s) got past a refusal or have no validator decision: the validator is not on that path.` },
    storageItem(cfg),
    ...paths.map((p) => ({
      ok: p.result === 'validator ran',
      text: `${p.path}: ${p.result}${p.issue ? ` (test ticket ${p.issue})` : ''}.`,
    })),
  ];
  const verified = items.every((i) => i.ok);
  return {
    coverageVerified: verified,
    headline: verified ? COVERAGE_OK : 'Not yet verified: ' + items.filter((i) => !i.ok).map((i) => i.text).join(' '),
    items,
    paths,
  };
}

/**
 * Admin means BOTH (R2 #7): Jira says this user holds ADMINISTER (asked server-side, as this user, on every call), AND the
 * user is on the app's admin list. While that list is empty, the first user to open the admin page with ADMINISTER becomes
 * its first entry. The app's list alone never suffices: a listed admin whose Jira permission was removed is not an admin.
 */
async function resolveAdmin(deps: ResolverDeps, ctx: ResolverContext, cfg: StoredConfig): Promise<boolean> {
  const who = ctx.accountId ?? '';
  if (!who) return false;
  if (!(await deps.jira.hasAdminPermission(who).catch(() => false))) return false;
  if (cfg.admins.length === 0) return ctx.extension?.type === 'jira:adminPage';
  return cfg.admins.includes(who);
}

export async function adminView(deps: ResolverDeps, ctx: ResolverContext): Promise<AdminView> {
  let cfg = await deps.store.getConfig();
  const who = ctx.accountId ?? '';
  // Bootstrap: with no app admin set, the first person to open the admin page becomes one only if Jira itself says they
  // hold the ADMINISTER permission (F10): the page context alone is not proof. Like every settings change it is applied to the
  // settings as stored now, and only while the list is still empty.
  const adminNow = who ? await resolveAdmin(deps, ctx, cfg) : false;
  if (cfg.admins.length === 0 && adminNow) {
    cfg = (await deps.store.updateConfig((c) => { if (c.admins.length === 0) c.admins = [who]; }, deps.now())).cfg;
  }
  // Controls come from the COMMITTED list: of two people opening the page at once with no admin yet, only the one the write named sees them.
  const isAdmin = adminNow && cfg.admins.includes(who);
  // One user lookup serves two things: the viewer's name (kept once) and, for an admin, the site time zone. The zone is the
  // admin's Jira profile zone, saved when it changes so the validator (which reads the gate record, not Jira) can print times in it.
  if (who && (!cfg.names[who] || isAdmin)) {
    const u = await deps.jira.getUser(who).catch(() => null);
    if (u) {
      const zone = isAdmin ? parseTimeZone(u.timeZone) : null;
      const zoneChanged = zone !== null && zone !== (cfg.timeZone ?? null);
      if (!cfg.names[who] || zoneChanged) {
        cfg = (
          await deps.store.updateConfig((c) => {
            if (!c.names[who]) c.names[who] = u.displayName;
            if (zoneChanged && c.admins.includes(who)) c.timeZone = zone;
          }, deps.now())
        ).cfg;
      }
    }
  }
  const bypass = await deps.store.listBypass();
  return {
    viewerId: who,
    isAdmin,
    setup: await setupCheck(deps, cfg),
    versionLine: VERSION_LINE,
    preset: cfg.presetName,
    ticketTypes: cfg.ticketTypes.map((t) => ({ id: t.id, name: t.name, reviewers: (cfg.reviewers[t.id] ?? []).map((r) => nm(cfg, r)) })),
    granters: cfg.granters.map((g) => nm(cfg, g)),
    admins: cfg.admins.map((g) => nm(cfg, g)),
    allowlist: cfg.allowlist.map((g) => nm(cfg, g)),
    roster: (await effectiveRoster(deps, cfg)).map((a) => ({ id: a.id, name: a.displayName, declaredVersion: a.version, scripted: cfg.scriptedActors.includes(a.id), discovered: a.discovered })),
    statusNames: cfg.statusNames,
    // Reset is open whenever anything was loaded, including a load that stopped part way (LIVEFIX 6).
    demoLoaded: demoHasData(cfg),
    bypassCount: bypass.length,
    paths: COVERAGE_PATHS,
    seedRequester: cfg.seedRequesterId ? nm(cfg, cfg.seedRequesterId) : null,
    storageAwaitingCode: cfg.storageCheck && storageStatus(cfg.storageCheck) === 'AMBER' && !storageConfirmed(cfg) ? cfg.storageCheck.conflictCode : null,
    requestTypeFieldId: cfg.requestTypeFieldId ?? null,
    timeZone: resolveTimeZone(cfg.timeZone),
    timeZoneKnown: parseTimeZone(cfg.timeZone) !== null,
    helpProjectExists: cfg.serviceDeskId !== null,
    quickStart: quickStart(cfg, who),
  };
}

export interface AdminResult {
  ok: boolean;
  message: string;
  guided?: string[];
  /** The time limit stopped a long job: call the same action again. */
  more?: boolean;
  /** The result lists changes that are not made yet: the page shows a button that sends this action again with `confirm: true`. */
  confirmOp?: 'prepareWorkflow';
  /** With confirmOp: the server-issued token the confirm button sends back. */
  confirmToken?: string;
  /** Load demo data found one app that is probably Kestrel and asks the admin before adding it. */
  kestrelCandidate?: { accountId: string; displayName: string };
}

export type AdminRequest =
  | { op: 'addAgent'; accountId: string; displayName: string; version: string; scripted?: boolean }
  | { op: 'removeAgent'; accountId: string }
  | { op: 'addReviewer' | 'removeReviewer'; ticketTypeId: string; accountId: string }
  | { op: 'addGranter' | 'removeGranter' | 'addAllowlist' | 'removeAllowlist'; accountId: string }
  | { op: 'setPreset'; preset: 'Standard' | 'Demo' }
  | { op: 'setStatusNames'; ready: string; done: string }
  | { op: 'declareVersion'; agentId: string; version: string }
  | { op: 'armPathProbe'; path: string; issue: string }
  | { op: 'declareRuleActors'; accountIds: string[] }
  | { op: 'storageSelfTest' }
  | { op: 'confirmConditionCode'; code: string }
  | { op: 'setRequestTypeField'; fieldId: string | null }
  | { op: 'setSeedRequester'; accountId: string }
  | { op: 'confirmAgent' | 'releaseDiscoveredApp'; accountId: string }
  | { op: 'prepareWorkflow'; confirmToken?: string }
  | { op: 'addFoundKestrel'; accountId: string }
  | { op: 'makeMeReviewer' }
  | { op: 'loadDemo' | 'resetDemo' | 'reconcileNow' };

const ID_RE = /^[A-Za-z0-9:_.\-]{3,128}$/;

const NOT_ADMIN = 'Only an app admin can change these settings.';

export async function adminAction(deps: ResolverDeps, ctx: ResolverContext, req: AdminRequest): Promise<AdminResult> {
  try {
    return await adminActionOnce(deps, ctx, req);
  } catch (err) {
    if (err instanceof ConfigConflictError) return { ok: false, message: err.message };
    throw err;
  }
}

async function adminActionOnce(deps: ResolverDeps, ctx: ResolverContext, req: AdminRequest): Promise<AdminResult> {
  const who = ctx.accountId;
  if (!who) return { ok: false, message: 'Jira did not say who you are, so nothing was changed.' };
  if (!(await resolveAdmin(deps, ctx, await deps.store.getConfig()))) return { ok: false, message: NOT_ADMIN };
  // The settings as stored AFTER the Jira permission check (it can take seconds). First admin: confirmed by Jira above.
  let cfg = await deps.store.getConfig();
  if (cfg.admins.length > 0 && !cfg.admins.includes(who)) return { ok: false, message: NOT_ADMIN };
  const now = deps.now();
  /** Apply one operation to the settings as stored now (see Store.updateConfig). A refusal text comes back as the result. */
  const edit = async (fn: (c: StoredConfig) => string | void): Promise<AdminResult | null> => {
    // Membership is checked inside the same conditional write as the change. The first admin is named there too, and only while the list is empty.
    const r = await deps.store.updateConfig((c) => {
      if (c.admins.length === 0) c.admins = [who];
      else if (!c.admins.includes(who)) return NOT_ADMIN;
      return fn(c);
    }, now);
    cfg = r.cfg;
    return r.ok ? null : { ok: false, message: r.message ?? 'Nothing was changed.' };
  };
  const need = (id: unknown): id is string => typeof id === 'string' && ID_RE.test(id);
  // No admin yet: name the first one now, in a conditional write. Of two first openers at once only one is named; the other is refused here.
  if (cfg.admins.length === 0) {
    const bad = await edit(() => undefined);
    if (bad) return bad;
  }

  switch (req.op) {
    case 'addAgent': {
      if (!need(req.accountId) || typeof req.displayName !== 'string' || req.displayName.length === 0 || req.displayName.length > 60) return { ok: false, message: 'Enter an account ID and a name.' };
      const displayName = req.displayName;
      const version = String(req.version || 'undeclared').slice(0, 60);
      const bad = await edit((c) => {
        const next = addToRoster(c.roster, c.allowlist, { id: req.accountId, displayName, version });
        c.roster = next.roster; // adding an agent to the roster removes it from the allowlist (A12b)
        c.allowlist = next.allowlist;
        c.names[req.accountId] = displayName;
        if (req.scripted) c.scriptedActors = [...new Set([...c.scriptedActors, req.accountId])];
      });
      if (bad) return bad;
      return { ok: true, message: `${req.displayName} is on the roster at Needs review.` };
    }
    case 'removeAgent': {
      // An app account the system found acting is on the roster by the event log, not by this list: removing it here would
      // change nothing (F13). The release action is the logged way out.
      if ((await effectiveRoster(deps, cfg)).some((a) => a.id === req.accountId && a.discovered)) {
        return { ok: false, message: 'The system found this app account acting. Confirm it as an agent, or release it to the automation allowlist; both are logged.' };
      }
      const bad = await edit((c) => {
        c.roster = c.roster.filter((a) => a.id !== req.accountId);
        c.scriptedActors = c.scriptedActors.filter((a) => a !== req.accountId);
      });
      if (bad) return bad;
      return { ok: true, message: 'Removed from the roster. Its history stays in the record.' };
    }
    case 'addReviewer':
    case 'removeReviewer': {
      if (!need(req.accountId) || !cfg.ticketTypes.some((t) => t.id === req.ticketTypeId)) return { ok: false, message: 'Pick a ticket type and enter an account ID.' };
      const bad = await edit((c) => {
        const cur = c.reviewers[req.ticketTypeId] ?? [];
        c.reviewers[req.ticketTypeId] = req.op === 'addReviewer' ? [...new Set([...cur, req.accountId])] : cur.filter((x) => x !== req.accountId);
      });
      if (bad) return bad;
      return { ok: true, message: req.op === 'addReviewer' ? 'Reviewer added.' : 'Reviewer removed.' };
    }
    case 'addGranter':
    case 'removeGranter': {
      if (!need(req.accountId)) return { ok: false, message: 'Enter an account ID.' };
      const bad = await edit((c) => {
        c.granters = req.op === 'addGranter' ? [...new Set([...c.granters, req.accountId])] : c.granters.filter((x) => x !== req.accountId);
      });
      if (bad) return bad;
      return { ok: true, message: req.op === 'addGranter' ? 'Added to the may-grant list.' : 'Removed from the may-grant list.' };
    }
    case 'addAllowlist': {
      if (!need(req.accountId)) return { ok: false, message: 'Enter an account ID.' };
      // The check is against the EFFECTIVE roster, discovered app accounts included (A12b, F13).
      const eff = (await effectiveRoster(deps, cfg)).map((a) => ({ id: a.id, displayName: a.displayName, version: a.version }));
      const bad = await edit((c) => {
        const r = addToAllowlist(c.allowlist, eff, req.accountId);
        if (!r.ok) return r.message;
        c.allowlist = r.allowlist;
      });
      if (bad) return bad;
      return { ok: true, message: 'Added to the automation allowlist. Its closes pass and earn no credit.' };
    }
    case 'removeAllowlist': {
      const bad = await edit((c) => { c.allowlist = c.allowlist.filter((x) => x !== req.accountId); });
      if (bad) return bad;
      return { ok: true, message: 'Removed from the allowlist.' };
    }
    case 'setPreset': {
      if (req.preset !== 'Standard' && req.preset !== 'Demo') return { ok: false, message: 'Unknown preset.' };
      return { ok: true, message: await switchPreset(deps, req.preset) };
    }
    case 'setStatusNames': {
      const split = (s: unknown): string[] => (typeof s === 'string' ? s.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10) : []);
      const ready = split(req.ready);
      const done = split(req.done);
      if (ready.length === 0 || done.length === 0) return { ok: false, message: 'Enter at least one ready status and one Done status name.' };
      const bad = await edit((c) => { c.statusNames = { ready, done }; });
      if (bad) return bad;
      return { ok: true, message: 'Status names saved.' };
    }
    case 'declareVersion': {
      if (typeof req.version !== 'string' || req.version.trim().length === 0 || req.version.length > 60) return { ok: false, message: 'Enter the version string you were told.' };
      if (!(await effectiveRoster(deps, cfg)).some((a) => a.id === req.agentId)) return { ok: false, message: 'That agent is not on the roster.' };
      const ev: EngineEvent = { id: eventId(now, 'vd'), at: now, type: 'VERSION_DECLARED', agentId: req.agentId, version: req.version.trim(), by: who, source: sourceFor(cfg) };
      await deps.store.appendEvents([ev], now, 'declare');
      const r = await deps.store.readState(now);
      const dep = r.state.currentDeployments[req.agentId];
      return { ok: true, message: `Admin declared a new version (${req.version.trim()}). Every earlier grant for this agent stopped in one update${dep ? ` (deployment ${dep})` : ''}.` };
    }
    case 'armPathProbe': {
      if (!(COVERAGE_PATHS as readonly string[]).includes(req.path)) return { ok: false, message: 'Pick one of the three paths.' };
      if (typeof req.issue !== 'string' || !/^[A-Z][A-Z0-9]+-\d{1,9}$/.test(req.issue)) return { ok: false, message: 'Enter a test ticket key, for example HELP-90.' };
      if (Object.entries(cfg.pathProbes).some(([p, v]) => p !== req.path && v.issue === req.issue)) return { ok: false, message: 'Use a different test ticket for each path.' };
      const expect = expectationFor(cfg, req.path, who);
      if (expect === null) return { ok: false, message: 'The bulk path is verified by a refusal of the scripted agent, and no scripted agent is on the roster. Add Kestrel (or another scripted agent) first: a pass on a bulk ticket verifies nothing.' };
      const probe = { issue: req.issue, armedAt: now, armedBy: who, expect };
      const bad = await edit((c) => {
        if (Object.entries(c.pathProbes).some(([p, v]) => p !== req.path && v.issue === req.issue)) return 'Use a different test ticket for each path.';
        c.pathProbes[req.path] = probe;
      });
      if (bad) return bad;
      await deps.store.audit(now, { op: 'armPathProbe', by: who, path: req.path, issue: req.issue });
      return { ok: true, message: `Armed. Now move ${req.issue} into Done by the path "${req.path}" as ${cfg.names[expect.closer] ?? expect.closer}; expected: ${expect.pass ? 'a pass' : 'a refusal'} at table row ${expect.row}. The result is read from the validator's own decision record for that ticket, not typed in; any other decision on it verifies nothing.` };
    }
    case 'declareRuleActors': {
      if (!Array.isArray(req.accountIds) || req.accountIds.length > 50 || !req.accountIds.every(need)) return { ok: false, message: 'Enter account IDs, up to 50.' };
      const listed = [...new Set(req.accountIds)];
      const bad = await edit((c) => { c.ruleActors = listed; });
      if (bad) return bad;
      await deps.store.audit(now, { op: 'declareRuleActors', by: who, accountIds: listed });
      const missing = listed.filter((id) => !cfg.allowlist.includes(id));
      return { ok: true, message: missing.length > 0 ? `Saved. ${missing.length} of them are not on the allowlist yet: add them before their rules run.` : 'Saved. Every listed rule actor is on the allowlist.' };
    }
    case 'storageSelfTest': {
      const r = await deps.store.kv.selfTest();
      const bad = await edit((c) => {
        c.storageCheck = { at: now, ok: r.ok, detail: r.detail, conflictCode: r.conflictCode, status: r.status, observedStatus: r.observedStatus };
        c.storageConfirm = null; // a new run needs its own confirmation
      });
      if (bad) return bad;
      await deps.store.audit(now, { op: 'storageSelfTest', by: who, ok: r.ok, status: r.status, code: r.conflictCode, httpStatus: r.observedStatus, detail: r.detail });
      if (r.status === 'AMBER') return { ok: false, message: `Storage self-test AMBER: ${r.detail}` };
      return { ok: r.ok, message: r.ok ? 'Storage self-test passed.' : `Storage self-test failed: ${r.detail}` };
    }
    case 'confirmConditionCode': {
      const s = cfg.storageCheck;
      if (s === null || storageStatus(s) !== 'AMBER' || s.conflictCode === null) return { ok: false, message: 'There is no AMBER storage self-test result to confirm. Run the self-test first.' };
      if (typeof req.code !== 'string' || req.code !== s.conflictCode) return { ok: false, message: `That is not the code the last run saw (${s.conflictCode}). Nothing was confirmed.` };
      const confirm = { code: s.conflictCode, runAt: s.at, by: who, at: now };
      const bad = await edit((c) => { c.storageConfirm = confirm; });
      if (bad) return bad;
      await deps.store.audit(now, { op: 'confirmConditionCode', by: who, code: s.conflictCode, runAt: s.at });
      return { ok: true, message: `Confirmed: code ${s.conflictCode} is a failed condition on this site. This is logged with your name and the time.` };
    }
    case 'setRequestTypeField': {
      if (req.fieldId !== null && (typeof req.fieldId !== 'string' || !/^customfield_\d{3,9}$/.test(req.fieldId))) return { ok: false, message: 'Enter a field ID like customfield_10010, or leave it empty to use the Service Management request API.' };
      const bad = await edit((c) => { c.requestTypeFieldId = req.fieldId; });
      if (bad) return bad;
      await deps.store.audit(now, { op: 'setRequestTypeField', by: who, fieldId: req.fieldId });
      return { ok: true, message: req.fieldId ? `The validator reads the request type from ${req.fieldId} only.` : 'The validator reads the request type from the Service Management request API.' };
    }
    case 'setSeedRequester': {
      if (!need(req.accountId)) return { ok: false, message: 'Enter an account ID.' };
      if (req.accountId === who) return { ok: false, message: 'Choose a second real account. A reviewer is never credited for a request they filed.' };
      const u = await deps.jira.getUser(req.accountId).catch(() => null);
      if (!u || u.accountType === 'app') return { ok: false, message: 'Jira does not know that account as a person, so it cannot be the sample requester.' };
      const bad = await edit((c) => {
        c.seedRequesterId = req.accountId;
        c.names[req.accountId] = u.displayName;
      });
      if (bad) return bad;
      await deps.store.audit(now, { op: 'setSeedRequester', by: who, accountId: req.accountId });
      return { ok: true, message: `${u.displayName} will raise the sample requests that are not Leo's.` };
    }
    case 'confirmAgent': {
      const found = (await effectiveRoster(deps, cfg)).find((a) => a.id === req.accountId && a.discovered);
      if (!found) return { ok: false, message: 'That account is not a discovered app waiting for confirmation.' };
      const bad = await edit((c) => {
        const next = addToRoster(c.roster, c.allowlist, { id: found.id, displayName: found.displayName, version: found.version });
        c.roster = next.roster;
        c.allowlist = next.allowlist;
      });
      if (bad) return bad;
      await deps.store.audit(now, { op: 'confirmAgent', by: who, accountId: found.id });
      return { ok: true, message: `${found.displayName} is confirmed as an agent. It stays at Needs review.` };
    }
    case 'releaseDiscoveredApp': {
      // The one way an app account the system found can leave the roster: an admin says it is automation, not an agent.
      // Release removes EVERY event that names the account (discovery, binding, credit, grant, close, version) and every
      // event on the tickets it was bound to, so registering it again later starts from zero (R2 #9).
      const found = (await effectiveRoster(deps, cfg)).find((a) => a.id === req.accountId && a.discovered);
      if (!found) return { ok: false, message: 'That account is not a discovered app waiting for confirmation.' };
      const id = found.id;
      const all = await deps.store.loadEvents();
      const issues = new Set<string>();
      for (const e of all) if (e.type === 'AGENT_ACTION' && e.actor === id) issues.add(e.issue);
      const involvesIn = (tickets: ReadonlySet<string>) => (e: EngineEvent): boolean => {
        const x = e as unknown as Record<string, unknown>;
        if ([x.accountId, x.agentId, x.actor, x.closer, x.author].includes(id)) return true;
        return typeof x.issue === 'string' && tickets.has(x.issue);
      };
      const involves = involvesIn(issues);
      const gone = await deps.store.deleteEvents(involves, now);
      await deps.store.mutate(now, 'release', () => ({ holds: (cur) => Object.fromEntries(Object.entries(cur).filter(([, h]) => !issues.has(h.issue))) }));
      // The release above can take seconds: add to the allowlist as it is stored NOW, not as it was when this action began.
      const bad = await edit((c) => { c.allowlist = [...new Set([...c.allowlist, id])]; });
      if (bad) return bad;
      await deps.store.rebuild(now, [], 'event', true);
      // A second listing pass (R3 #8). The first pass found the records to delete in a listing that is eventually consistent (V), so a
      // record or a ticket it never showed can remain. Look again, with the tickets the new listing binds to this account, and say
      // what is still there. A listing that cannot be confirmed as current is reported as such, never as clean.
      let still = 0;
      let current = false;
      const second = await deps.store.readLog(1).catch(() => null);
      if (second) {
        const tickets = new Set(issues);
        for (const r of second.records) if (r.value.type === 'AGENT_ACTION' && r.value.actor === id) tickets.add(r.value.issue);
        still = second.records.filter((r) => involvesIn(tickets)(r.value)).length;
        current = !second.stale;
      }
      const complete = still === 0 && current;
      await deps.store.audit(now, { op: 'releaseDiscoveredApp', by: who, accountId: id, removed: gone, tickets: issues.size, stillListed: still, listingCurrent: current });
      if (!complete) {
        return {
          ok: false,
          message: `${found.displayName} is on the automation allowlist, but the release is NOT complete: ${still} record(s) still appear in storage's listing${current ? '' : ' (and the listing could not be confirmed as current)'}. Storage listings are eventually consistent, so run the release again after a short wait and check that it reports nothing left. Removed so far: ${gone} event(s), ${issues.size} ticket(s). This is logged with your name.`,
        };
      }
      return { ok: true, message: `${found.displayName} is released to the automation allowlist. Its records (${gone} event(s), ${issues.size} ticket(s)) are removed and a second listing pass found nothing left, so registering it again starts from zero. Its closes pass and earn no credit. This is logged with your name.` };
    }
    case 'makeMeReviewer': {
      // The same checks as the manual forms: a valid account ID (here the context account, never the payload) and the known ticket types.
      if (!need(who) || cfg.ticketTypes.length === 0) return { ok: false, message: 'Jira did not give a usable account, or no ticket types are set up.' };
      if ((await effectiveRoster(deps, cfg)).some((a) => a.id === who)) return { ok: false, message: 'You are on the agent roster. An agent can never review or grant.' };
      const bad = await edit((c) => {
        for (const t of c.ticketTypes) c.reviewers[t.id] = [...new Set([...(c.reviewers[t.id] ?? []), who])];
        c.granters = [...new Set([...c.granters, who])];
      });
      if (bad) return bad;
      await deps.store.audit(now, { op: 'makeMeReviewer', by: who, ticketTypes: cfg.ticketTypes.map((t) => t.id) });
      return { ok: true, message: `You are now a reviewer for ${cfg.ticketTypes.map((t) => t.name).join(', ')} and on the may-grant list.` };
    }
    case 'prepareWorkflow': {
      const token = typeof req.confirmToken === 'string' && req.confirmToken.length > 0 ? req.confirmToken : undefined;
      const r = await prepareWorkflow(deps, { projectKey: cfg.sampleProjectKey, serviceDeskId: cfg.serviceDeskId, requestTypeIds: cfg.requestTypeIds, who, confirmToken: token });
      if (r.ok && r.ready) {
        const bad = await edit((c) => { c.workflowReadyAt = now; });
        if (bad) return bad;
      }
      if (token && r.ok) await deps.store.audit(now, { op: 'prepareWorkflow', by: who, changes: r.guided });
      return { ok: r.ok, message: r.message, guided: r.guided, ...(r.confirmToken ? { confirmOp: 'prepareWorkflow' as const, confirmToken: r.confirmToken } : {}) };
    }
    case 'addFoundKestrel': {
      // The account ID is checked again against Jira here: the payload only says which of the matches the admin clicked.
      if (cfg.roster.some((a) => a.displayName.toLowerCase() === 'kestrel')) return { ok: false, message: 'A roster entry named Kestrel is already there.' };
      const found = await findKestrel(deps);
      if (!found.id || found.id !== req.accountId) return { ok: false, message: found.why || 'That is not the one Kestrel scripted actor app account Jira lists now. Nothing was added.' };
      if (cfg.allowlist.includes(found.id)) return { ok: false, message: 'That account is on the automation allowlist. This page does not move it: remove it from the allowlist first if you mean it to be an agent.' };
      const id = found.id;
      const bad = await edit((c) => {
        if (c.allowlist.includes(id)) return 'That account is on the automation allowlist. This page does not move it.';
        const next = addToRoster(c.roster, c.allowlist, { id, displayName: 'Kestrel', version: 'Model A v3' });
        c.roster = next.roster;
        c.allowlist = next.allowlist;
        c.names[id] = 'Kestrel';
        c.scriptedActors = [...new Set([...c.scriptedActors, id])];
      });
      if (bad) return bad;
      await deps.store.audit(now, { op: 'addFoundKestrel', by: who, accountId: id });
      return { ok: true, message: 'Kestrel is on the roster at Needs review, as a scripted actor. Press Load demo data again.' };
    }
    case 'loadDemo': {
      const r = await loadDemo(deps, who, cfg.names[who] ?? who);
      return { ok: r.ok, message: r.message, guided: r.guided, more: r.more, ...(r.kestrelCandidate ? { kestrelCandidate: r.kestrelCandidate } : {}) };
    }
    case 'resetDemo': {
      const r = await resetDemo(deps);
      return { ok: r.ok, message: r.message, more: r.more };
    }
    case 'reconcileNow': {
      const r = await runReconcile(deps);
      return { ok: true, message: `Checked ${r.issuesChecked} ticket(s), wrote ${r.appended} record(s).` };
    }
    default:
      return { ok: false, message: 'Unknown action.' };
  }
}
