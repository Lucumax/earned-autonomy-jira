// Jira access behind one interface so tests can fake it. The real implementation uses
// @forge/api asApp().requestJira(route`...`) (V: requestJira reference). Every call is made
// as the app, never as a user, except the reviewer's own close in resolvers.ts.

import api, { getAppContext, route } from '@forge/api';
import type { AccountType } from '../engine';

export interface IssueFacts {
  id: string;
  key: string;
  projectKey: string;
  reporterId: string | null;
  statusName: string | null;
  assigneeId: string | null;
  /** JSM request type ID, or null if the issue is not a service request. */
  requestTypeId: string | null;
  labels: string[];
  /** The title. Absent in a fake that does not set one. */
  summary?: string | null;
}

export interface ChangelogEntry {
  id: string;
  created: number;
  authorId: string | null;
  authorType: AccountType | null;
  items: Array<{ field: string; fromString: string | null; toString: string | null; from: string | null; to: string | null }>;
}

export interface TransitionChoice {
  id: string;
  name: string;
  toName: string;
}

/** A Jira read that did not complete (HTTP error, or a page that could not be read). It is never an empty result. */
export class JiraReadError extends Error {
  constructor(what: string, public readonly status: number) {
    super(`Jira read failed (${what}, HTTP ${status})`);
  }
}

/**
 * The ticket's CURRENT assignee and JSM request type, read for an agent close (F2, R2 #2, R3 #7).
 * Each fact has three states and the adapter keeps them apart: a readable value, an explicit null (Jira said "none"),
 * and unreadable (the field is missing from the response, or the read failed or timed out), which THROWS. An unreadable
 * fact is never turned into null.
 */
export interface CurrentFacts {
  /** null: Jira returned the request type field with an empty value (not a service request). */
  requestTypeId: string | null;
  /** 'none': Jira returned the assignee field as null (nobody is assigned). */
  assignee: { kind: 'user'; accountId: string } | { kind: 'none' };
}

/** A Jira call that can fail with a reason worth quoting to the admin (the workflow and user-search calls). */
export type Call<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

export interface JiraUserHit {
  accountId: string;
  accountType: AccountType | null;
  displayName: string;
}

/** A workflow scheme as `GET /workflowscheme/project` and `GET /workflowscheme` give it. `projectIds` is filled only by the first. */
export interface WorkflowSchemeInfo {
  id: string;
  name: string;
  defaultWorkflow: string | null;
  /** Issue type ID to workflow name. */
  issueTypeMappings: Record<string, string>;
  projectIds: string[];
}

/** Bodies of the workflow API (POST /workflows, /workflows/update/validation, /workflows/update), as Jira shapes them. Opaque to this file. */
export type WorkflowBody = Record<string, unknown>;

export interface JiraLike {
  /** Jira users matching a query (`/user/search`), as the app. Apps are included (live, Dec 10). */
  searchUsers(query: string): Promise<Call<JiraUserHit[]>>;
  /** The Forge app and environment IDs of this invocation, or null when they cannot be read (never a guess). */
  forgeIds(): { appId: string; environmentId: string } | null;
  getProject(key: string): Promise<Call<{ id: string } | null>>;
  /** The IDs of every project that uses the workflow (GET /workflow/{id}/projectUsages), every page. A page that cannot be read is a failure, never a short list. */
  workflowProjectUsages(workflowId: string): Promise<Call<string[]>>;
  /** The workflow scheme of a company-managed project, with the requested project IDs that use it; null for a project with none. */
  getProjectWorkflowScheme(projectId: string): Promise<Call<WorkflowSchemeInfo | null>>;
  listWorkflowSchemes(): Promise<Call<WorkflowSchemeInfo[]>>;
  /** POST /workflows: read workflows by name. */
  readWorkflows(names: string[]): Promise<Call<WorkflowBody>>;
  /** Global statuses whose name contains the text (the caller matches the name exactly). */
  searchStatuses(text: string): Promise<Call<Array<{ id: string; name: string; statusCategory: string }>>>;
  /** POST /workflows/update/validation. `errors` is what Jira reported (empty means valid). */
  validateWorkflowUpdate(payload: WorkflowBody): Promise<Call<{ errors: unknown[] }>>;
  /** POST /workflows/update. */
  updateWorkflows(payload: WorkflowBody): Promise<Call<WorkflowBody>>;
  /** null: Jira has no such account (404). Throws when the lookup itself failed. */
  getUser(accountId: string): Promise<{ accountId: string; accountType: AccountType | null; displayName: string; timeZone?: string | null } | null>;
  myself(): Promise<{ accountId: string; displayName: string } | null>;
  /** null: Jira has no such issue (404). Throws JiraReadError when the read itself failed: a failed read is never "gone". */
  getIssue(keyOrId: string): Promise<IssueFacts | null>;
  /** The whole history, oldest first, every page. Throws JiraReadError when any page fails: never a partial or empty list. */
  getChangelog(keyOrId: string): Promise<ChangelogEntry[]>;
  /**
   * The ticket's current assignee and request type. Throws JiraReadError when either fact cannot be read. The request type is read
   * only from the configured request-type field (`opts.requestTypeFieldId`, one read) or else from the Service Management request
   * API's requestTypeId for the issue; any other shape is unreadable (R3 #7).
   */
  getCurrentFacts(keyOrId: string, opts?: { requestTypeFieldId?: string | null }): Promise<CurrentFacts>;
  /**
   * Does the user acting in this resolver hold the Jira "Administer Jira" permission? False when it cannot be read.
   * The real adapter asks Jira as the invoking user (asUser), who is the context account `accountId`; the argument names
   * whom the answer is for, so a fake can answer per account.
   */
  hasAdminPermission(accountId: string): Promise<boolean>;
  addCustomerToServiceDesk(serviceDeskId: string, accountId: string): Promise<boolean>;
  getTransitions(key: string): Promise<TransitionChoice[]>;
  /** Transition as the app (Kestrel, and the app's own seeding). Returns false on refusal, with the text. */
  transition(key: string, transitionId: string, as?: 'app' | 'user'): Promise<{ ok: boolean; status: number; message: string }>;
  /** JQL search through /rest/api/3/search/jql, keys only. Throws JiraReadError when a page fails: never a partial list. Jira's index lags a few seconds behind a change. */
  searchKeys(jql: string): Promise<string[]>;
  createProjectIfAbsent(key: string, name: string, leadAccountId: string, beforePost?: () => void): Promise<{ ok: boolean; message: string }>;
  getServiceDeskId(projectKey: string): Promise<string | null>;
  listRequestTypes(serviceDeskId: string): Promise<Array<{ id: string; name: string; issueTypeId?: string }>>;
  createRequest(args: {
    serviceDeskId: string;
    requestTypeId: string;
    summary: string;
    description: string;
    raiseOnBehalfOf?: string;
    /** Called immediately before each POST, the retry included. It may throw to stop before the request is sent (the lease check, seed.ts). */
    beforePost?: () => void;
  }): Promise<{
    ok: boolean;
    key: string | null;
    /** The immutable issue ID, when Jira's answer carried it. */
    id?: string | null;
    message: string;
    /** True when Jira may have created the request although this call has no key (an answer that could not be read). */
    maybeCreated?: boolean;
  }>;
  createCustomer(email: string, displayName: string): Promise<{ ok: boolean; accountId: string | null; message: string }>;
  addLabel(key: string, label: string): Promise<boolean>;
  /** By key or by immutable issue ID. True when Jira deleted it. */
  deleteIssue(keyOrId: string): Promise<boolean>;
}

function toAccountType(v: unknown): AccountType | null {
  return v === 'atlassian' || v === 'customer' || v === 'app' ? v : null;
}

interface Resp {
  status: number;
  ok: boolean;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

async function body(r: Resp): Promise<Record<string, unknown>> {
  try {
    const j = await r.json();
    return j && typeof j === 'object' ? (j as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** The parsed JSON of an answer (an object, an array, or null when it cannot be read). Read once: the body is consumed. */
async function readJson(r: Resp): Promise<unknown> {
  try {
    return await r.json();
  } catch {
    return null;
  }
}
/** A failed answer as a result that quotes Jira's own reason. */
function fail(r: Resp, j: unknown): { ok: false; status: number; message: string } {
  const o = rec(j);
  const parts: string[] = [];
  if (Array.isArray(o.errorMessages)) parts.push(...(o.errorMessages as unknown[]).filter((x): x is string => typeof x === 'string'));
  parts.push(...Object.values(rec(o.errors)).filter((x): x is string => typeof x === 'string'));
  for (const k of ['message', 'errorMessage']) if (typeof o[k] === 'string') parts.push(o[k] as string);
  return { ok: false, status: r.status, message: `HTTP ${r.status}${parts.length ? `: ${parts.join(' ').slice(0, 400)}` : ''}` };
}
const schemeOf = (v: unknown, projectIds: string[]): WorkflowSchemeInfo => {
  const o = rec(v);
  const mappings: Record<string, string> = {};
  for (const [k, w] of Object.entries(rec(o.issueTypeMappings))) if (typeof w === 'string') mappings[k] = w;
  return { id: String(o.id ?? ''), name: str(o.name) ?? '', defaultWorkflow: str(o.defaultWorkflow), issueTypeMappings: mappings, projectIds };
};

/** The assignee out of an issue response's `fields`. Missing, or an object with no account ID, is unreadable (throws). */
export function readAssignee(f: Record<string, unknown>): CurrentFacts['assignee'] {
  if (!('assignee' in f)) throw new JiraReadError('assignee missing from the response', 0);
  const a = f.assignee;
  if (a === null) return { kind: 'none' };
  const id = str(rec(a).accountId);
  if (id === null) throw new JiraReadError('assignee has no account ID', 0);
  return { kind: 'user', accountId: id };
}

/** The Jira Service Management request API's `requestTypeId` (V: example response shows a string). Any other shape is unreadable. */
export function readRequestTypeFromRequestApi(j: Record<string, unknown>): string {
  const id = str(j.requestTypeId);
  if (id === null) throw new JiraReadError('request type missing from the service request response', 0);
  return id;
}

/**
 * The value of the configured request-type field: an object whose `requestType.id` is a string (I: the field's value shape
 * is inferred, not on a readable docs page; probe 1 records it), or an explicit null. Any other shape is unreadable. Only the
 * configured field is ever looked at (R3 #7): no other field is a source.
 */
export function readRequestTypeFromField(f: Record<string, unknown>, fieldId: string): string | null {
  if (!(fieldId in f)) throw new JiraReadError('request type field missing from the response', 0);
  const v = f[fieldId];
  if (v === null) return null;
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new JiraReadError('request type field has an unexpected shape', 0);
  const rt = (v as Record<string, unknown>).requestType;
  if (!rt || typeof rt !== 'object' || Array.isArray(rt) || typeof (rt as Record<string, unknown>).id !== 'string' || ((rt as Record<string, unknown>).id as string).length === 0) {
    throw new JiraReadError('request type field has an unexpected shape', 0);
  }
  return (rt as Record<string, unknown>).id as string;
}

export function forgeJira(): JiraLike {
  const app = () => api.asApp();
  return {
    async searchUsers(query) {
      const r = (await app().requestJira(route`/rest/api/3/user/search?query=${query}&maxResults=50`)) as Resp;
      const j = await readJson(r);
      if (!r.ok) return fail(r, j);
      const hits = (Array.isArray(j) ? j : []).map((u: unknown) => {
        const o = rec(u);
        return { accountId: str(o.accountId) ?? '', accountType: toAccountType(o.accountType), displayName: str(o.displayName) ?? '' };
      }).filter((u) => u.accountId !== '');
      return { ok: true, data: hits };
    },
    forgeIds() {
      try {
        const m = /^ari:cloud:ecosystem::environment\/([^/]+)\/([^/]+)$/.exec(String(getAppContext().environmentAri));
        return m ? { appId: m[1]!, environmentId: m[2]! } : null;
      } catch {
        return null;
      }
    },
    async getProject(key) {
      const r = (await app().requestJira(route`/rest/api/3/project/${key}`)) as Resp;
      if (r.status === 404) return { ok: true, data: null };
      const j = await readJson(r);
      if (!r.ok) return fail(r, j);
      const id = str(rec(j).id);
      return { ok: true, data: id ? { id } : null };
    },
    async workflowProjectUsages(workflowId) {
      const ids: string[] = [];
      let token: string | null = null;
      for (let page = 0; page < 50; page++) {
        const r = (token === null
          ? await app().requestJira(route`/rest/api/3/workflow/${workflowId}/projectUsages?maxResults=50`)
          : await app().requestJira(route`/rest/api/3/workflow/${workflowId}/projectUsages?maxResults=50&nextPageToken=${token}`)) as Resp;
        const j = await readJson(r);
        if (!r.ok) return fail(r, j);
        // Live shape (one-atlas-ezxx, Dec 10 2026): {workflowId, projects: {nextPageToken, values: [{id}]}}
        const projects = rec(rec(j).projects);
        if (!Array.isArray(projects.values)) return { ok: false, status: r.status, message: 'Jira\'s answer had no list of projects.' };
        for (const v of projects.values as unknown[]) {
          const id = str(rec(v).id);
          if (!id) return { ok: false, status: r.status, message: 'Jira listed a project with no ID.' };
          ids.push(id);
        }
        token = str(projects.nextPageToken);
        if (!token) return { ok: true, data: ids };
      }
      return { ok: false, status: 0, message: 'The workflow is used by too many projects to read in full.' };
    },
    async getProjectWorkflowScheme(projectId) {
      const r = (await app().requestJira(route`/rest/api/3/workflowscheme/project?projectId=${projectId}`)) as Resp;
      const j = await readJson(r);
      if (!r.ok) return fail(r, j);
      const first = rec((Array.isArray(rec(j).values) ? (rec(j).values as unknown[]) : [])[0]);
      if (!first.workflowScheme) return { ok: true, data: null };
      const ids = (Array.isArray(first.projectIds) ? (first.projectIds as unknown[]) : []).map(String);
      return { ok: true, data: schemeOf(first.workflowScheme, ids) };
    },
    async listWorkflowSchemes() {
      const out: WorkflowSchemeInfo[] = [];
      for (let page = 0; page < 20; page++) {
        const r = (await app().requestJira(route`/rest/api/3/workflowscheme?startAt=${out.length}&maxResults=50`)) as Resp;
        const j = await readJson(r);
        if (!r.ok) return fail(r, j);
        const values = Array.isArray(rec(j).values) ? (rec(j).values as unknown[]) : [];
        for (const v of values) out.push(schemeOf(v, []));
        if (rec(j).isLast === true || values.length === 0) return { ok: true, data: out };
      }
      return { ok: false, status: 0, message: 'There are too many workflow schemes to read in full.' };
    },
    async readWorkflows(names) {
      const r = (await app().requestJira(route`/rest/api/3/workflows`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ workflowNames: names }),
      })) as Resp;
      const j = await readJson(r);
      return r.ok ? { ok: true, data: rec(j) } : fail(r, j);
    },
    async searchStatuses(text) {
      const r = (await app().requestJira(route`/rest/api/3/statuses/search?searchString=${text}&maxResults=200`)) as Resp;
      const j = await readJson(r);
      if (!r.ok) return fail(r, j);
      return {
        ok: true,
        data: (Array.isArray(rec(j).values) ? (rec(j).values as unknown[]) : []).map((s: unknown) => ({ id: str(rec(s).id) ?? '', name: str(rec(s).name) ?? '', statusCategory: str(rec(s).statusCategory) ?? '' })),
      };
    },
    async validateWorkflowUpdate(payload) {
      const r = (await app().requestJira(route`/rest/api/3/workflows/update/validation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      })) as Resp;
      const j = await readJson(r);
      if (!r.ok) return fail(r, j);
      // The answer must say so itself: a truncated or odd 200 is never read as "no errors".
      if (!Array.isArray(rec(j).errors)) return { ok: false, status: r.status, message: 'Jira\'s check did not return an explicit list of errors.' };
      return { ok: true, data: { errors: rec(j).errors as unknown[] } };
    },
    async updateWorkflows(payload) {
      const r = (await app().requestJira(route`/rest/api/3/workflows/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      })) as Resp;
      const j = await readJson(r);
      return r.ok ? { ok: true, data: rec(j) } : fail(r, j);
    },
    async getUser(accountId) {
      const r = (await app().requestJira(route`/rest/api/3/user?accountId=${accountId}`)) as Resp;
      if (r.status === 404) return null;
      if (!r.ok) throw new JiraReadError('user', r.status);
      const j = await body(r);
      return { accountId, accountType: toAccountType(j.accountType), displayName: str(j.displayName) ?? accountId, timeZone: str(j.timeZone) ?? null };
    },
    async myself() {
      const r = (await app().requestJira(route`/rest/api/3/myself`)) as Resp;
      if (!r.ok) return null;
      const j = await body(r);
      const id = str(j.accountId);
      return id ? { accountId: id, displayName: str(j.displayName) ?? id } : null;
    },
    async getIssue(keyOrId) {
      const r = (await app().requestJira(
        route`/rest/api/3/issue/${keyOrId}?fields=reporter,status,assignee,project,labels,summary`,
      )) as Resp;
      if (r.status === 404) return null;
      if (!r.ok) throw new JiraReadError('issue', r.status);
      const j = await body(r);
      const f = rec(j.fields);
      let requestTypeId: string | null = null;
      const sd = (await app().requestJira(route`/rest/servicedeskapi/request/${keyOrId}`)) as Resp;
      if (sd.ok) requestTypeId = str((await body(sd)).requestTypeId);
      return {
        id: str(j.id) ?? '',
        key: str(j.key) ?? keyOrId,
        projectKey: str(rec(f.project).key) ?? '',
        reporterId: str(rec(f.reporter).accountId),
        statusName: str(rec(f.status).name),
        assigneeId: str(rec(f.assignee).accountId),
        requestTypeId,
        labels: Array.isArray(f.labels) ? (f.labels as unknown[]).filter((x): x is string => typeof x === 'string') : [],
        summary: str(f.summary),
      };
    },
    async getCurrentFacts(keyOrId, opts) {
      // The request type comes from a documented source only (R3 #7): the configured request-type field (one read of the
      // issue), or the Service Management request API's requestTypeId for the issue (a second read). Never a guess among fields.
      const fieldId = opts?.requestTypeFieldId ?? null;
      if (fieldId !== null && !/^customfield_\d{3,9}$/.test(fieldId)) throw new JiraReadError('request type field ID is not valid', 0);
      const r = fieldId
        ? ((await app().requestJira(route`/rest/api/3/issue/${keyOrId}?fields=assignee,${fieldId}`)) as Resp)
        : ((await app().requestJira(route`/rest/api/3/issue/${keyOrId}?fields=assignee`)) as Resp);
      if (!r.ok) throw new JiraReadError('issue', r.status);
      const f = rec((await body(r)).fields);
      const assignee = readAssignee(f);
      if (fieldId) return { requestTypeId: readRequestTypeFromField(f, fieldId), assignee };
      const sd = (await app().requestJira(route`/rest/servicedeskapi/request/${keyOrId}`)) as Resp;
      if (!sd.ok) throw new JiraReadError('service request', sd.status);
      return { requestTypeId: readRequestTypeFromRequestApi(await body(sd)), assignee };
    },
    async hasAdminPermission(_accountId: string) {
      try {
        const r = (await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`)) as Resp;
        if (!r.ok) return false;
        return rec(rec(rec((await body(r)).permissions).ADMINISTER)).havePermission === true;
      } catch {
        return false;
      }
    },
    async addCustomerToServiceDesk(serviceDeskId, accountId) {
      const r = (await app().requestJira(route`/rest/servicedeskapi/servicedesk/${serviceDeskId}/customer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ accountIds: [accountId] }),
      })) as Resp;
      return r.ok;
    },
    async getChangelog(keyOrId) {
      // V (Jira REST v3 OpenAPI, 2026-12-09): paginated with startAt and maxResults, oldest first, isLast on each page.
      const PAGE_SIZE = 100;
      const values: unknown[] = [];
      for (let page = 0; page < 100; page++) {
        const startAt = values.length;
        const r = (await app().requestJira(route`/rest/api/3/issue/${keyOrId}/changelog?startAt=${startAt}&maxResults=${PAGE_SIZE}`)) as Resp;
        if (!r.ok) throw new JiraReadError('changelog', r.status);
        const j = await body(r);
        const got = Array.isArray(j.values) ? j.values : [];
        values.push(...got);
        if (j.isLast === true) break;
        // `isLast: false` always means more pages, whatever `total` says (R3 #5). `total` is consulted only when Jira
        // does not say isLast at all.
        if (j.isLast !== false && typeof j.total === 'number' && values.length >= j.total) break;
        // An empty page that Jira does not mark as the last one is a read that failed to deliver, never "no more history" (R2 #5).
        if (got.length === 0) throw new JiraReadError('changelog (an empty page that is not the last)', 0);
        if (page === 99) throw new JiraReadError('changelog (too long to read in full)', 0);
      }
      return values.map((v: unknown) => {
        const e = rec(v);
        const author = rec(e.author);
        return {
          id: str(e.id) ?? '',
          created: Date.parse(str(e.created) ?? '') || 0,
          authorId: str(author.accountId),
          authorType: toAccountType(author.accountType),
          items: (Array.isArray(e.items) ? e.items : []).map((i: unknown) => {
            const it = rec(i);
            return {
              field: str(it.field) ?? '',
              fromString: str(it.fromString),
              toString: str(it.toString),
              from: str(it.from),
              to: str(it.to),
            };
          }),
        };
      });
    },
    async getTransitions(key) {
      const r = (await app().requestJira(route`/rest/api/3/issue/${key}/transitions`)) as Resp;
      if (!r.ok) return [];
      const j = await body(r);
      return (Array.isArray(j.transitions) ? j.transitions : []).map((t: unknown) => {
        const o = rec(t);
        return { id: str(o.id) ?? '', name: str(o.name) ?? '', toName: str(rec(o.to).name) ?? '' };
      });
    },
    async transition(key, transitionId, as = 'app') {
      const who = as === 'user' ? api.asUser() : api.asApp();
      const r = (await who.requestJira(route`/rest/api/3/issue/${key}/transitions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ transition: { id: transitionId } }),
      })) as Resp;
      if (r.ok) return { ok: true, status: r.status, message: '' };
      const j = await body(r);
      const msgs = Array.isArray(j.errorMessages) ? (j.errorMessages as unknown[]).join(' ') : '';
      const errs = Object.values(rec(j.errors)).join(' ');
      return { ok: false, status: r.status, message: `${msgs} ${errs}`.trim() };
    },
    async searchKeys(jql) {
      const out: string[] = [];
      let token: string | null = null;
      for (let page = 0; page < 20; page++) {
        const payload: Record<string, unknown> = { jql, maxResults: 100, fields: ['key'] };
        if (token) payload.nextPageToken = token;
        const r = (await app().requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
        })) as Resp;
        if (!r.ok) throw new JiraReadError('search', r.status);
        const j = await body(r);
        for (const i of Array.isArray(j.issues) ? j.issues : []) {
          const k = str(rec(i).key);
          if (k) out.push(k);
        }
        token = str(j.nextPageToken);
        if (!token) break;
      }
      return out;
    },
    async createProjectIfAbsent(key, name, leadAccountId, beforePost) {
      const have = (await app().requestJira(route`/rest/api/3/project/${key}`)) as Resp;
      if (have.ok) return { ok: true, message: 'The project already exists.' };
      beforePost?.(); // the lookup above may have been slow
      const r = (await app().requestJira(route`/rest/api/3/project`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          key,
          name,
          projectTypeKey: 'service_desk',
          // I: the Cloud template key is not confirmed live (search result only). Probe 5 decides.
          projectTemplateKey: 'com.atlassian.servicedesk:company-managed-general-service-project',
          leadAccountId,
          assigneeType: 'UNASSIGNED',
        }),
      })) as Resp;
      if (r.ok) return { ok: true, message: 'Project created.' };
      return { ok: false, message: `Jira did not create the project (HTTP ${r.status}).` };
    },
    async getServiceDeskId(projectKey) {
      const r = (await app().requestJira(route`/rest/servicedeskapi/servicedesk?limit=100`)) as Resp;
      if (!r.ok) return null;
      const j = await body(r);
      for (const v of Array.isArray(j.values) ? j.values : []) {
        const o = rec(v);
        if (str(o.projectKey) === projectKey) return str(o.id);
      }
      return null;
    },
    async listRequestTypes(serviceDeskId) {
      const r = (await app().requestJira(route`/rest/servicedeskapi/servicedesk/${serviceDeskId}/requesttype?limit=100`)) as Resp;
      if (!r.ok) return [];
      const j = await body(r);
      return (Array.isArray(j.values) ? j.values : []).map((v: unknown) => {
        const o = rec(v);
        return { id: str(o.id) ?? '', name: str(o.name) ?? '', ...(str(o.issueTypeId) ? { issueTypeId: str(o.issueTypeId) as string } : {}) };
      });
    },
    async createRequest(a) {
      const post = async (requestFieldValues: Record<string, string>) => {
        a.beforePost?.();
        const payload: Record<string, unknown> = { serviceDeskId: a.serviceDeskId, requestTypeId: a.requestTypeId, requestFieldValues };
        if (a.raiseOnBehalfOf) payload.raiseOnBehalfOf = a.raiseOnBehalfOf;
        // As the app. Live on walter-dev (Dec 9 2026) asUser looped on the consent screen even after consent was granted.
        const r = (await app().requestJira(route`/rest/servicedeskapi/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
        })) as Resp;
        const j = await body(r);
        return { ok: r.ok, status: r.status, key: str(j.issueKey), id: str(j.issueId), why: (str(j.errorMessage) ?? str(j.message) ?? 'no reason given').slice(0, 200) };
      };
      let r = await post({ summary: a.summary, description: a.description });
      // A blank request type has no Description on its form and Jira refuses the whole request (live, HTTP 400). Nothing was made, so ask again without it.
      if (r.status === 400 && /'description' is not valid/i.test(r.why)) r = await post({ summary: a.summary });
      if (!r.ok) return { ok: false, key: null, message: `Jira did not create the request (HTTP ${r.status}: ${r.why}).` };
      // Labels are NOT added here: the request API takes no label at creation, and a failed label call must not be lost. The caller
      // labels the request on its own, checks the answer, and retries (seed.ts).
      if (r.key === null) return { ok: false, key: null, id: null, message: 'Jira accepted the request but did not say its key.', maybeCreated: true };
      return { ok: true, key: r.key, id: r.id, message: '' };
    },
    async createCustomer(email, displayName) {
      const r = (await app().requestJira(route`/rest/servicedeskapi/customer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email, displayName }),
      })) as Resp;
      if (!r.ok) return { ok: false, accountId: null, message: `Jira did not create the customer (HTTP ${r.status}).` };
      return { ok: true, accountId: str((await body(r)).accountId), message: '' };
    },
    async addLabel(key, label) {
      const r = (await app().requestJira(route`/rest/api/3/issue/${key}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ update: { labels: [{ add: label }] } }),
      })) as Resp;
      return r.ok;
    },
    async deleteIssue(key) {
      const r = (await app().requestJira(route`/rest/api/3/issue/${key}`, { method: 'DELETE' })) as Resp;
      return r.ok;
    },
  };
}
