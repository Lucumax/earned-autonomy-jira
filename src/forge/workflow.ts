// "Prepare the demo workflow": put a Ready for review status, its transitions and this app's close gate on the sample project's workflow,
// through Jira's workflow API, as the app (scope manage:jira-configuration).
//
// Live (walter fresh production site, Dec 10 2026, by hand): POST /workflows {workflowNames}, then POST /workflows/update/validation
// returned {"errors":[]}, then POST /workflows/update returned 200 and version 1. The payload was
// {statuses: <response statuses + the new one>, workflows:[{id, version, statuses, transitions, startPointLayout, description}]}.
// NOT live-tested: creating the Ready for review status when the site has none; the port numbers of the transitions this code adds.
//
// The planner (planWorkflow) is pure: a recorded response in, a payload and a list of changes out. Nothing here touches another
// project's workflow: a workflow that any other scheme uses, or that another project uses, is refused.
//
// Design rule: this is a convenience for the demo project only. It REFUSES, with the hand steps and the exact reason, whenever the site is
// not in the plain shape proved live (one workflow for all three request types, used by this project alone, Ready for review in the
// In Progress category, every move into Done carrying the same rules), rather than trying to handle a customised workflow.

import { createHash, randomUUID } from 'node:crypto';
import type { JiraLike, WorkflowBody } from './jira';

export const READY_NAME = 'Ready for review';
/** The request types whose workflow this prepares. All three must use the one workflow. */
export const REQUEST_TYPE_NAMES = ['VPN', 'Hardware', 'Software'] as const;
/** The module key in manifest.yml (jira:workflowValidator). */
export const GATE_MODULE_KEY = 'close-gate';
export const GATE_RULE_KEY = 'forge:expression-validator';
/** I: Jira's port numbers for a new transition's ends are not on a page that was read; these are the values the Jira UI uses for a right-to-left drawn link. A wrong one is a validation error, shown to the admin before anything changes. */
const FROM_PORT = 3;
const TO_PORT = 7;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const lc = (v: unknown): string => String(v ?? '').trim().toLowerCase();

export interface GlobalStatus {
  id: string;
  name: string;
  statusCategory: string;
}

export interface PlanInput {
  /** The answer to POST /workflows for the one workflow. */
  response: WorkflowBody;
  /** A global status named Ready for review that is not in the workflow yet, or null. */
  readyGlobal: GlobalStatus | null;
  /** ari:cloud:ecosystem::extension/<appId>/<environmentId>/static/close-gate */
  gateKey: string;
  uuid: () => string;
}

export type Plan =
  | { ok: true; changes: string[]; /** null when there is nothing to change. */ payload: WorkflowBody | null; createsStatus: boolean }
  | { ok: false; message: string };

/** The extension key a workflowValidator rule stores for this app's close gate. The IDs come from the Forge runtime, never from this file. */
export const gateKeyFor = (ids: { appId: string; environmentId: string }): string => `ari:cloud:ecosystem::extension/${ids.appId}/${ids.environmentId}/static/${GATE_MODULE_KEY}`;

/** A generator of UUID-shaped strings that is the same every time for the same seed: a replan of an unchanged workflow gives the same payload. */
export function seededUuid(seed: string): () => string {
  let n = 0;
  return () => {
    const h = createHash('sha256').update(`${seed}:${n++}`).digest('hex');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  };
}

const sortKeys = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Obj).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sortKeys(x)])) : v;
const stable = (v: unknown): string => JSON.stringify(sortKeys(v));
const sha = (v: unknown): string => createHash('sha256').update(stable(v)).digest('hex');
/**
 * The hash the preview and the apply compare. Live (development site, Dec 13 2026, F5): POST /workflows returns a new UUID in
 * `transitions[].transitionScreen.id` on EVERY read of an unchanged workflow (a never-edited and an edited one alike); everything else,
 * the version ID, validator and post-function rule IDs included, read the same. That one ID is left out of the comparison only; the
 * payload sent to Jira is unchanged, and a change to the screen itself (its parameters) still counts.
 */
export const comparedHash = (payload: WorkflowBody): string => {
  const c = JSON.parse(JSON.stringify(payload)) as Obj;
  for (const w of arr(c.workflows)) for (const t of arr(obj(w).transitions)) if (obj(t).transitionScreen && typeof obj(t).transitionScreen === 'object') delete obj(obj(t).transitionScreen).id;
  return sha(c);
};
/** A rule that Jira reports as switched off (the flag is `disabled`, as a boolean or the string "true"; on the rule or in its parameters). */
const isOff = (v: unknown): boolean => {
  const o = obj(v);
  const d = o.disabled ?? obj(o.parameters).disabled;
  return d === true || lc(d) === 'true';
};
const isGate = (v: unknown, gateKey: string): boolean => obj(v).ruleKey === GATE_RULE_KEY && obj(obj(v).parameters).key === gateKey;
/** This app's close gate, and switched on. */
const isGateOn = (v: unknown, gateKey: string): boolean => isGate(v, gateKey) && !isOff(v);

export function planWorkflow(input: PlanInput): Plan {
  const wf0 = obj(arr(input.response.workflows)[0]);
  if (!wf0.id) return { ok: false, message: 'Jira returned no workflow to change.' };
  const wf = JSON.parse(JSON.stringify(wf0)) as Obj;
  const allStatuses = (JSON.parse(JSON.stringify(arr(input.response.statuses))) as unknown[]).map(obj);
  const inWf = arr(wf.statuses).map(obj);
  const transitions = arr(wf.transitions).map(obj);
  wf.statuses = inWf;
  wf.transitions = transitions;
  const nameOf = (ref: unknown): string => String(allStatuses.find((s) => s.statusReference === ref)?.name ?? ref);
  const catOf = (ref: unknown): string => String(allStatuses.find((s) => s.statusReference === ref)?.statusCategory ?? '');
  const refOfName = (n: string): string | null => {
    const s = allStatuses.find((x) => lc(x.name) === lc(n) && inWf.some((w) => w.statusReference === x.statusReference));
    return s ? String(s.statusReference) : null;
  };
  const changes: string[] = [];
  let createsStatus = false;

  const progressRef = refOfName('In Progress');
  if (!progressRef) return { ok: false, message: 'This workflow has no status named In Progress, so the Ready for review moves cannot be placed.' };

  // 1. The Ready for review status, which must be in the In Progress category (an agent that submits has not finished).
  let readyRef = refOfName(READY_NAME);
  if (readyRef) {
    if (catOf(readyRef) !== 'IN_PROGRESS') return { ok: false, message: `The status "${READY_NAME}" in this workflow is in the ${catOf(readyRef) || 'unknown'} category, not In Progress. It would count as finished, so nothing was changed.` };
  } else {
    if (input.readyGlobal && input.readyGlobal.statusCategory !== 'IN_PROGRESS') {
      return { ok: false, message: `This site already has a status "${READY_NAME}" in the ${input.readyGlobal.statusCategory || 'unknown'} category, not In Progress. It would count as finished, so nothing was changed.` };
    }
    readyRef = input.uuid();
    const at = obj(inWf.find((w) => w.statusReference === progressRef)?.layout);
    const x = typeof at.x === 'number' ? at.x : 0;
    const y = typeof at.y === 'number' ? at.y : 0;
    inWf.push({ statusReference: readyRef, layout: { x: x + 260, y }, properties: {}, deprecated: false });
    if (input.readyGlobal) {
      allStatuses.push({ id: input.readyGlobal.id, name: input.readyGlobal.name, statusCategory: 'IN_PROGRESS', statusReference: readyRef });
      changes.push(`Add the existing status "${READY_NAME}" to this workflow.`);
    } else {
      allStatuses.push({ name: READY_NAME, statusCategory: 'IN_PROGRESS', statusReference: readyRef, description: '' });
      createsStatus = true;
      changes.push(`Create the status "${READY_NAME}" (category In Progress) and add it to this workflow.`);
    }
  }

  // 2. Done targets, taken from the completed graph (the statuses as they will be after the additions).
  const doneRefs = inWf.map((w) => String(w.statusReference)).filter((ref) => catOf(ref) === 'DONE');
  if (doneRefs.length === 0) return { ok: false, message: 'This workflow has no status in the Done category.' };
  const done = new Set(doneRefs);
  const doneRef = doneRefs.find((r) => lc(nameOf(r)) === 'done') ?? doneRefs[0]!;
  if (transitions.some((t) => t.type === 'INITIAL' && done.has(String(t.toStatusReference)))) {
    return { ok: false, message: 'A new ticket in this workflow starts directly in a Done status. A gate cannot be put on that, so nothing was changed.' };
  }

  // 3. The transitions, matched by where they go from and to (a global transition does not count).
  let nextId = Math.max(0, ...transitions.map((t) => Number(t.id)).filter((n) => Number.isFinite(n)));
  const links = (t: Obj): unknown[] => arr(t.links).map((l) => obj(l).fromStatusReference);
  const has = (from: string, to: string): boolean => transitions.some((t) => t.type !== 'GLOBAL' && t.toStatusReference === to && links(t).includes(from));
  const link = (from: string) => [{ fromStatusReference: from, fromPort: FROM_PORT, toPort: TO_PORT }];
  const add = (name: string, from: string, to: string, extra: Obj = {}): void => {
    if (has(from, to)) return;
    nextId += 1;
    transitions.push({ id: String(nextId), name, description: '', type: 'DIRECTED', toStatusReference: to, links: link(from), actions: [], validators: [], triggers: [], properties: {}, ...extra });
    changes.push(`Add the move "${name}": ${nameOf(from)} to ${nameOf(to)}.`);
  };
  add('Ask for review', progressRef, readyRef);
  add('Back to work', readyRef, progressRef);
  if (!has(readyRef, doneRef)) {
    // Nothing is copied. The one existing move from In Progress into Done also becomes available from Ready for review: one more
    // link on the same transition (a transition may have several), so its screen, conditions and post functions are the same by construction.
    const sources = transitions.filter((t) => t.type !== 'INITIAL' && t.type !== 'GLOBAL' && t.toStatusReference === doneRef && links(t).includes(progressRef));
    if (sources.length === 0) return { ok: false, message: `This workflow has no move from In Progress into ${nameOf(doneRef)} for Ready for review to share, so nothing was changed.` };
    if (sources.length > 1) return { ok: false, message: `This workflow has ${sources.length} different moves from In Progress into ${nameOf(doneRef)}, so which one Ready for review should share is unclear. Nothing was changed.` };
    const src = sources[0]!;
    if (arr(src.links).some((l) => typeof obj(l).fromStatusReference !== 'string' || obj(l).fromStatusReference === '')) {
      return { ok: false, message: `The move "${String(src.name)}" has a start that is not a plain status, so nothing was changed.` };
    }
    // Same end port as the existing link, so the diagram draws one arrowhead into Done. Validated live Dec 10
    // (one-atlas-ezxx): a second link on the existing Resolved move returned {"errors":[]}.
    const firstTo = obj(arr(src.links)[0]).toPort;
    src.links = [...arr(src.links), { fromStatusReference: readyRef, fromPort: FROM_PORT, toPort: typeof firstTo === 'number' ? firstTo : TO_PORT }];
    changes.push(`Let the existing move "${String(src.name)}" (${links(src).slice(0, -1).map(nameOf).join(', ')} to ${nameOf(doneRef)}) also start from ${READY_NAME}.`);
  }

  // 4. The close gate on every non-initial move into a Done-category status.
  for (const t of transitions) {
    if (t.type === 'INITIAL' || !done.has(String(t.toStatusReference))) continue;
    const validators = arr(t.validators).map(obj);
    if (validators.some((v) => isGateOn(v, input.gateKey))) continue;
    // A gate that is there but switched off is not a gate. Turning it on is not done for the admin: the move is named and nothing is changed.
    if (validators.some((v) => isGate(v, input.gateKey))) return { ok: false, message: `The close gate is on the move "${String(t.name)}" but switched off. Switch it on in the workflow editor (Validators tab of that move), then try again. Nothing was changed.` };
    validators.push({ ruleKey: GATE_RULE_KEY, parameters: { key: input.gateKey, config: '', id: input.uuid() } });
    t.validators = validators;
    const from = links(t).map(nameOf).join(', ') || 'any status';
    changes.push(`Put the close gate on "${String(t.name)}": ${from} to ${nameOf(t.toStatusReference)}.`);
  }

  if (changes.length === 0) return { ok: true, changes, payload: null, createsStatus: false };
  const payload: WorkflowBody = {
    statuses: allStatuses,
    workflows: [{ id: wf.id, version: wf.version, statuses: inWf, transitions, startPointLayout: wf.startPointLayout, description: wf.description }],
  };
  return { ok: true, changes, payload, createsStatus };
}

// ---- the admin action ---------------------------------------------------------------------------------------------------

export interface WorkflowOutcome {
  ok: boolean;
  message: string;
  guided: string[];
  /** Set by a preview: the admin must send it back to apply. It is bound to the admin, the project, the workflow version and the checked payload. */
  confirmToken?: string;
  /** True when the workflow already has everything (a second run), or was just made so. */
  ready: boolean;
}

export const WORKFLOW_FALLBACK = [
  'To do it by hand: Project settings, Workflows (or the workflow editor). Add a status "Ready for review" (category In Progress) and moves "Ask for review" (In Progress to Ready for review), "Close" (Ready for review to Done, with the same screen and rules as the move that closes from In Progress) and "Back to work" (Ready for review to In Progress).',
  'Then on every move into Done add the validator "Earned Autonomy close gate" (Validators tab of the move).',
];

const refuse = (message: string): WorkflowOutcome => ({ ok: false, message, guided: WORKFLOW_FALLBACK, ready: false });

/** A preview's confirmation, kept for its admin only. */
interface Pending {
  token: string;
  who: string;
  /** The immutable project ID (the key can be renamed). */
  projectId: string;
  workflowId: string;
  versionId: string;
  payloadHash: string;
  expires: number;
}

/** The one log line of a "changed" refusal (F5): which of the three compared values differed, as booleans only. No path, no value. */
const staleLine = (same: { workflowId: boolean; versionId: boolean; payload: boolean }): string =>
  `[earned-autonomy] workflow apply refused as changed ${JSON.stringify({ sameWorkflowId: same.workflowId, sameVersionId: same.versionId, samePayload: same.payload })}`;
export const PREVIEW_MS = 10 * 60 * 1000;
const pendingKey = (who: string, token: string): string => `wfprev#${who}#${token}`;
const claimKey = (token: string): string => `wfclaim#${token}`;

export interface PrepareOpts {
  projectKey: string;
  /** The service desk the settings remember for the project: checked against Jira, never trusted. */
  serviceDeskId: string | null;
  /** The request type IDs the settings remember, by VPN/Hardware/Software ticket type ID (vpn, hardware, software). */
  requestTypeIds: Record<string, string>;
  /** The admin (from the Forge context). */
  who: string;
  /** The token a preview returned. Absent: this is a preview. */
  confirmToken?: string;
}
export interface PrepareDeps {
  jira: JiraLike;
  /** The clock is read at each decision (expiry at consumption, expiry again just before the write), never once per call. */
  now: () => number;
  store: {
    kv: {
      get<T>(key: string): Promise<T | undefined>;
      set(key: string, value: unknown, opts?: { ttlSeconds?: number }): Promise<void>;
      setIfAbsent(key: string, value: unknown, opts?: { ttlSeconds?: number }): Promise<boolean>;
      delete(key: string): Promise<void>;
      list<T>(prefix: string): Promise<Array<{ key: string; value: T }>>;
    };
  };
}

/**
 * The one workflow the sample project's VPN, Hardware and Software request types all use, or a reason that is not so. Each request type's
 * work type comes from the Service Management request type API, and its workflow from the scheme's mapping for that work type: a work type
 * with no mapping is refused, never read as the scheme's default workflow.
 */
async function workflowNameFor(jira: JiraLike, projectKey: string, cachedDesk: string | null, storedTypes: Record<string, string>): Promise<{ name: string; projectId: string; schemeId: string } | { stop: string }> {
  const proj = await jira.getProject(projectKey);
  if (!proj.ok) return { stop: `Jira would not say whether the project ${projectKey} exists (${proj.message}).` };
  if (!proj.data) return { stop: `The project ${projectKey} does not exist yet. Load the demo data first.` };
  const projectId = proj.data.id;
  // The desk the settings remember must be the one Jira says belongs to this project.
  const sd = await jira.getServiceDeskId(projectKey).catch(() => null);
  if (!sd) return { stop: `Could not find the service desk of ${projectKey}.` };
  if (cachedDesk !== null && cachedDesk !== sd) return { stop: `The service desk this app remembers (${cachedDesk}) is not the desk of ${projectKey} (${sd}). Nothing was changed.` };
  const rts = await jira.listRequestTypes(sd).catch(() => []);
  // By the request type ID the settings hold, when there is one (it must still exist); else by name.
  const wanted: Array<{ n: string; rt: (typeof rts)[number] | undefined }> = [];
  for (const n of REQUEST_TYPE_NAMES) {
    const stored = storedTypes[n.toLowerCase()];
    const rt = stored ? rts.find((r) => r.id === stored) : rts.find((r) => lc(r.name) === lc(n));
    if (stored && !rt) return { stop: `The request type ${n} that this app remembers (${stored}) is no longer in ${projectKey}. Nothing was changed.` };
    wanted.push({ n, rt });
  }
  const lacking = wanted.filter((w) => !w.rt || !w.rt.issueTypeId).map((w) => w.n);
  if (lacking.length > 0) return { stop: `Could not read the work type of these request types: ${lacking.join(', ')}. Add them first (step 2), then try again.` };
  const scheme = await jira.getProjectWorkflowScheme(projectId);
  if (!scheme.ok) return { stop: `Jira would not give the workflow scheme of ${projectKey} (${scheme.message}).` };
  if (!scheme.data) return { stop: `${projectKey} has no workflow scheme (a team-managed project), so this app cannot change its workflow.` };
  const sc = scheme.data;
  const names = wanted.map((w) => ({ n: w.n, wf: sc.issueTypeMappings[w.rt!.issueTypeId as string] }));
  const unmapped = names.filter((x) => !x.wf).map((x) => x.n);
  if (unmapped.length > 0) return { stop: `The workflow scheme "${sc.name}" has no workflow set for the work type of ${unmapped.join(', ')}. The scheme's default is not assumed, so nothing was changed.` };
  const distinct = [...new Set(names.map((x) => x.wf as string))];
  if (distinct.length !== 1) return { stop: `VPN, Hardware and Software do not all use one workflow (${names.map((x) => `${x.n}: ${x.wf}`).join('; ')}). A gate on one would leave the others open, so nothing was changed.` };
  const name = distinct[0]!;
  // Shared with another project: refuse. The scheme must list no project but this one, and no other scheme may use the workflow.
  const others = sc.projectIds.filter((id) => id !== projectId);
  if (others.length > 0) return { stop: `The workflow scheme "${sc.name}" is used by ${others.length} other project(s). Changing "${name}" would change their workflow too, so nothing was changed.` };
  const all = await jira.listWorkflowSchemes();
  if (!all.ok) return { stop: `Jira would not list the workflow schemes, so sharing could not be checked (${all.message}). Nothing was changed.` };
  const clash = all.data.find((s) => s.id !== sc.id && (s.defaultWorkflow === name || Object.values(s.issueTypeMappings).includes(name)));
  if (clash) return { stop: `The workflow "${name}" is also used by the scheme "${clash.name}". Changing it would change other projects' workflow too, so nothing was changed.` };
  return { name, projectId, schemeId: sc.id };
}

const SHARED = (name: string, n: number): string => `The workflow "${name}" is used by ${n > 0 ? `${n} other project(s)` : 'no project that can be confirmed as this one'}. Changing it would change their workflow too, so nothing was changed.`;

/** True when this project is the only project the workflow's own usage list names. */
async function soleProject(jira: JiraLike, workflowId: string, projectId: string, name: string): Promise<string | null> {
  const usage = await jira.workflowProjectUsages(workflowId);
  if (!usage.ok) return `Jira would not say which projects use "${name}", so sharing could not be checked (${usage.message}). Nothing was changed.`;
  if (usage.data.length !== 1 || usage.data[0] !== projectId) return SHARED(name, usage.data.filter((id) => id !== projectId).length);
  return null;
}

/** Remove previews and claims that have run out, so an abandoned preview does not stay. (The records also carry a storage TTL.) */
async function sweep(deps: PrepareDeps): Promise<void> {
  const now = deps.now();
  for (const prefix of ['wfprev#', 'wfclaim#']) {
    for (const e of await deps.store.kv.list<{ expires?: number }>(prefix).catch(() => [])) {
      if (typeof e.value?.expires === 'number' && e.value.expires < now) await deps.store.kv.delete(e.key).catch(() => undefined);
    }
  }
}

/**
 * Preview: plan the change and have Jira check it (nothing is changed), and return a token. Apply (the token sent back): plan again, and
 * only if the admin, project, workflow, workflow version and checked payload are all the same as at the preview, make the change.
 * Then read the workflow back and check it: the result is "ready" only if that shows the change.
 */
export async function prepareWorkflow(deps: PrepareDeps, o: PrepareOpts): Promise<WorkflowOutcome> {
  const { jira } = deps;
  const ids = jira.forgeIds();
  if (!ids) return refuse('Could not read this app\'s own ID from Forge, so the close gate cannot be named. Nothing was changed.');
  const found = await workflowNameFor(jira, o.projectKey, o.serviceDeskId, o.requestTypeIds);
  if ('stop' in found) return refuse(found.stop);

  const read = await jira.readWorkflows([found.name]);
  if (!read.ok) return refuse(`Jira would not give the workflow "${found.name}" (${read.message}).`);
  const wf = obj(arr(read.data.workflows)[0]);
  const workflowId = typeof wf.id === 'string' ? wf.id : '';
  const versionId = typeof obj(wf.version).id === 'string' ? (obj(wf.version).id as string) : '';
  if (!workflowId || !versionId) return refuse(`Jira's answer for the workflow "${found.name}" had no ID or version.`);
  // The workflow's own project usage: this project must be the only one.
  const shared = await soleProject(jira, workflowId, found.projectId, found.name);
  if (shared) return refuse(shared);
  const existing = arr(read.data.statuses).map(obj).find((s) => lc(s.name) === lc(READY_NAME));
  let readyGlobal: GlobalStatus | null = null;
  if (!existing) {
    const s = await jira.searchStatuses(READY_NAME);
    if (!s.ok) return refuse(`Jira would not search the statuses (${s.message}).`);
    readyGlobal = s.data.find((x) => lc(x.name) === lc(READY_NAME)) ?? null;
  }
  // The same workflow gives the same payload for the same token: the generated IDs are derived from it.
  const token = o.confirmToken ?? randomUUID();
  const gateKey = gateKeyFor(ids);
  const plan = planWorkflow({ response: read.data, readyGlobal, gateKey, uuid: seededUuid(token) });
  if (!plan.ok) return refuse(plan.message);
  const key = pendingKey(o.who, token);
  let expires = Infinity;
  if (o.confirmToken !== undefined) {
    const p = await deps.store.kv.get<Pending>(key);
    if (!p || p.token !== o.confirmToken || p.who !== o.who || p.projectId !== found.projectId) return refuse('There is no matching preview (it may have expired or been used). Preview again.');
    expires = p.expires;
    if (deps.now() > expires) return refuse('The preview expired. Preview again.');
    if (plan.payload === null || p.workflowId !== workflowId || p.versionId !== versionId || p.payloadHash !== comparedHash(plan.payload)) {
      console.log(staleLine({ workflowId: p.workflowId === workflowId, versionId: p.versionId === versionId, payload: plan.payload !== null && p.payloadHash === comparedHash(plan.payload) }));
      return refuse('The workflow changed. Preview again.');
    }
  }
  if (plan.payload === null) {
    return { ok: true, message: `The workflow "${found.name}" is already prepared: nothing to change.`, guided: [], ready: true };
  }
  const v = await jira.validateWorkflowUpdate({ payload: plan.payload, validationOptions: { levels: ['ERROR', 'WARNING'] } });
  if (!v.ok) return refuse(`Jira would not check the change to "${found.name}" (${v.message}). Nothing was changed.`);
  if (v.data.errors.length > 0) {
    return refuse(`Jira's check refused the change to "${found.name}", so nothing was changed. Jira said: ${JSON.stringify(v.data.errors).slice(0, 600)}`);
  }
  const untested = plan.createsStatus ? [`Not live-tested: this site has no status "${READY_NAME}", so this change creates it. Jira's check passed, but this branch has not run on a real site.`] : [];
  if (o.confirmToken === undefined) {
    await sweep(deps);
    const pending: Pending = { token, who: o.who, projectId: found.projectId, workflowId, versionId, payloadHash: comparedHash(plan.payload), expires: deps.now() + PREVIEW_MS };
    await deps.store.kv.set(key, pending, { ttlSeconds: PREVIEW_MS / 1000 + 60 });
    return {
      ok: true,
      message: `Ready to change the workflow "${found.name}" of ${o.projectKey}. Jira's check found no errors. Nothing has been changed yet. The preview is good for 10 minutes.`,
      guided: [...plan.changes, ...untested],
      confirmToken: token,
      ready: false,
    };
  }
  // Claim the token: a conditional create, so of two confirmations of the same preview only one gets to write.
  const claimed = await deps.store.kv.setIfAbsent(claimKey(token), { who: o.who, expires: deps.now() + PREVIEW_MS }, { ttlSeconds: PREVIEW_MS / 1000 + 60 });
  if (!claimed) return refuse('This preview was already used, or is being applied by another click. Preview again if it is still needed.');
  await deps.store.kv.delete(key).catch(() => undefined); // this preview's own record only: a newer preview has its own key
  // Last checks, immediately before the write: the clock now, and sharing again.
  const again = await soleProject(jira, workflowId, found.projectId, found.name);
  if (again) return refuse(again);
  if (deps.now() > expires) return refuse('The preview expired. Preview again.'); // after the awaited sharing check (R3 #3)
  // The payload carries the workflow's version (workflows[0].version, built in planWorkflow), which Jira checks: a second write on an older version is rejected.
  const u = await jira.updateWorkflows(plan.payload);
  if (!u.ok) return refuse(`Jira refused the change to "${found.name}" (${u.message}). Nothing was changed.`);
  // Read it back. Ready means the re-read workflow has the status, the moves and an enabled gate on every move into Done.
  const back = await jira.readWorkflows([found.name]);
  if (!back.ok) return { ok: false, message: `Jira accepted the update, but reading "${found.name}" back failed (${back.message}). Press the button again to check.`, guided: [...plan.changes, ...untested], ready: false };
  const check = planWorkflow({ response: back.data, readyGlobal: null, gateKey, uuid: seededUuid(`${token}:verify`) });
  if (!check.ok || check.payload !== null) {
    return { ok: false, message: `Jira accepted the update, but reading "${found.name}" back does not show everything: ${check.ok ? check.changes.join(' ') : check.message} It is not marked ready.`, guided: [...plan.changes, ...untested, ...WORKFLOW_FALLBACK], ready: false };
  }
  return {
    ok: true,
    message: `Changed the workflow "${found.name}" of ${o.projectKey}. Jira accepted the update, and reading it back shows the new status, the moves and the close gate on every move into Done.`,
    guided: [...plan.changes, ...untested],
    ready: true,
  };
}
