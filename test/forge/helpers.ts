import { EventBuilder, AGENTS, PEOPLE, GOLDEN_START, demoConfig, type AccountType, type EngineEvent } from '../../src/engine';
import { defaultConfig, type StoredConfig } from '../../src/forge/config';
import type { Call, ChangelogEntry, IssueFacts, JiraLike, JiraUserHit, TransitionChoice, WorkflowBody, WorkflowSchemeInfo } from '../../src/forge/jira';
import type { KvLike, SelfTestResult } from '../../src/forge/kv';
import { Store } from '../../src/forge/store';
import { resetValidatorCache } from '../../src/forge/validator';

/** The live key rule (V: limits-kvs-ce page, 2026-12-09). */
const LIVE_KEY = /^(?!\s+$)[a-zA-Z0-9:._\s\-#]+$/;
const VALUE_MAX = 240 * 1024;
const TX_MAX = 25;

export class KvKeyError extends Error {}
export interface HeadRec { seq: number; version: number; count: number; digest?: string }

/** In-memory KvLike with the semantics the app relies on: strict live key rule, all-or-nothing conditional commits. */
export class MemoryKv implements KvLike {
  data = new Map<string, unknown>();
  secrets = new Map<string, unknown>();
  head: HeadRec | undefined;
  failReads = false;
  /** Enforce the live key alphabet and length on every call. */
  strictKeys = false;
  /** Throw on the next write whose key begins with one of these (then forget it). */
  failNextWrite: string[] = [];
  /** Throw on every write whose key begins with one of these. */
  failAllWrites: string[] = [];
  /** Keys hidden from list() (an eventually consistent listing that has not caught up). */
  hiddenFromList = new Set<string>();
  /** When set, list() answers from this older copy of the data (an eventually consistent listing that has not caught up). */
  listSnapshot: Map<string, unknown> | null = null;
  /** Runs once, after the next list() returns: lets a test run a second writer in the middle of the first. */
  afterList: (() => Promise<void>) | null = null;
  /** Runs once, before the next commit applies. */
  beforeCommit: (() => Promise<void>) | null = null;
  commits = 0;
  conflicts = 0;
  private check(key: string): void {
    if (!this.strictKeys) return;
    if (key.length === 0 || key.length > 500 || !LIVE_KEY.test(key)) throw new KvKeyError(`invalid KVS key: ${key.slice(0, 80)}`);
  }
  private maybeFail(key: string): void {
    const i = this.failNextWrite.findIndex((p) => key.startsWith(p));
    if (i >= 0) {
      this.failNextWrite.splice(i, 1);
      throw new Error('injected write failure');
    }
    if (this.failAllWrites.some((p) => key.startsWith(p))) throw new Error('injected write failure');
  }
  private size(v: unknown): void {
    if (JSON.stringify(v).length > VALUE_MAX) throw new Error('value too large');
  }
  async get<T>(key: string) {
    this.check(key);
    return this.data.get(key) as T | undefined;
  }
  async set(key: string, value: unknown) {
    this.check(key);
    this.maybeFail(key);
    this.size(value);
    this.data.set(key, JSON.parse(JSON.stringify(value)));
  }
  async setIfAbsent(key: string, value: unknown) {
    this.check(key);
    this.maybeFail(key);
    if (this.data.has(key)) return false;
    this.size(value);
    this.data.set(key, JSON.parse(JSON.stringify(value)));
    return true;
  }
  async delete(key: string) {
    this.check(key);
    this.data.delete(key);
  }
  async list<T>(prefix: string) {
    const out = [...(this.listSnapshot ?? this.data).entries()]
      .filter(([k]) => k.startsWith(prefix) && !this.hiddenFromList.has(k))
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .map(([key, value]) => ({ key, value: value as T }));
    const hook = this.afterList;
    if (hook) {
      this.afterList = null;
      await hook();
    }
    return out;
  }
  async batchGet<T>(keys: readonly string[]) {
    if (this.failReads) throw new Error('storage down');
    const m = new Map<string, T>();
    for (const k of keys) {
      this.check(k);
      if (this.data.has(k)) m.set(k, this.data.get(k) as T);
    }
    return m;
  }
  async getSecret<T>(key: string) {
    return this.secrets.get(key) as T | undefined;
  }
  async setSecretIfAbsent(key: string, value: unknown) {
    if (this.secrets.has(key)) return false;
    this.secrets.set(key, value);
    return true;
  }
  async getHead() {
    if (this.failReads) throw new Error('storage down');
    return this.head ? { ...this.head } : undefined;
  }
  async commit(ops: ReadonlyArray<{ op: 'set' | 'delete'; key: string; value?: unknown }>, expected: HeadRec | null, next: HeadRec) {
    if (ops.length + 1 > TX_MAX) throw new Error('too many operations in one transaction');
    const seen = new Set<string>();
    for (const o of ops) {
      if (seen.has(o.key)) throw new Error('a key can be used once per transaction');
      seen.add(o.key);
      this.check(o.key);
      if (o.op === 'set') this.size(o.value);
    }
    const hook = this.beforeCommit;
    if (hook) {
      this.beforeCommit = null;
      await hook();
    }
    // Everything is checked before anything is applied: all or nothing.
    for (const o of ops) this.maybeFail(o.key);
    if ((this.head?.seq ?? -1) !== (expected?.seq ?? -1)) {
      this.conflicts += 1;
      return false;
    }
    for (const o of ops) {
      if (o.op === 'set') this.data.set(o.key, JSON.parse(JSON.stringify(o.value)));
      else this.data.delete(o.key);
    }
    this.head = { ...next };
    this.commits += 1;
    return true;
  }
  async selfTest(): Promise<SelfTestResult> {
    return { ok: true, status: 'PASS', mixedTransaction: true, conditionBlocksStaleWrite: true, conflictCode: 'CONDITION_FAILED', observedStatus: 400, detail: 'in-memory' };
  }
  /** Every value ever stored, as one string, for "never appears" checks. */
  dump(): string {
    return JSON.stringify([...this.data.entries()]);
  }
  snapshot(): Map<string, unknown> {
    return new Map([...this.data.entries()].map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]));
  }
  keys(prefix = ''): string[] {
    return [...this.data.keys()].filter((k) => k.startsWith(prefix));
  }
}

export class FakeJira implements JiraLike {
  users = new Map<string, { accountType: AccountType | null; displayName: string; timeZone?: string | null }>();
  issues = new Map<string, IssueFacts>();
  changelogs = new Map<string, ChangelogEntry[]>();
  transitionsFor: TransitionChoice[] = [{ id: '31', name: 'Close', toName: 'Done' }];
  transitionLog: Array<{ key: string; id: string; as: string }> = [];
  userTransitionOk = true;
  failUserLookup = false;
  deleted: string[] = [];
  created: string[] = [];
  requestTypes = [
    { id: 'rt-vpn', name: 'VPN', issueTypeId: '10100' },
    { id: 'rt-hw', name: 'Hardware', issueTypeId: '10100' },
    { id: 'rt-sw', name: 'Software', issueTypeId: '10100' },
  ] as Array<{ id: string; name: string; issueTypeId?: string }>;
  customerOk = true;
  /** Reads of the issue's current facts (validator) and of the changelog fail while these are true. */
  failIssueRead = false;
  failChangelog = false;
  /** Who a transition made "as user" is attributed to, and the clock used for the history entry it creates. */
  actor: string | null = null;
  clock: () => number = () => Date.now();
  admins = new Set<string>();
  customersAdded: string[] = [];
  private clId = 9000;
  private n = 0;
  async getUser(accountId: string) {
    if (this.failUserLookup) throw new Error('lookup failed');
    const u = this.users.get(accountId);
    return u ? { accountId, accountType: u.accountType, displayName: u.displayName, timeZone: u.timeZone ?? null } : null;
  }
  async myself() {
    return { accountId: 'acct-app-self', displayName: 'Earned Autonomy' };
  }
  /** Failures a test can switch on: reads, label calls, deletes (keys or IDs), and a search index that has not caught up. */
  failGetIssue = new Set<string>();
  failLabelFor = new Set<string>();
  failDeleteFor = new Set<string>();
  hiddenFromSearch = new Set<string>();
  private byRef(ref: string): IssueFacts | undefined {
    return this.issues.get(ref) ?? [...this.issues.values()].find((i) => i.id === ref);
  }
  async getIssue(ref: string) {
    if (this.failGetIssue.has(ref)) throw new Error('issue read failed');
    return this.byRef(ref) ?? null;
  }
  async getChangelog(key: string) {
    if (this.failChangelog) throw new Error('changelog read failed');
    return [...(this.changelogs.get(key) ?? [])];
  }
  async getCurrentFacts(key: string) {
    if (this.failIssueRead) throw new Error('issue read failed');
    const i = this.issues.get(key);
    if (!i) throw new Error('no such issue');
    return { requestTypeId: i.requestTypeId, assignee: i.assigneeId === null ? { kind: 'none' as const } : { kind: 'user' as const, accountId: i.assigneeId } };
  }
  async hasAdminPermission(accountId: string) {
    return this.admins.has(accountId);
  }
  async addCustomerToServiceDesk(_sd: string, accountId: string) {
    this.customersAdded.push(accountId);
    return true;
  }
  async getTransitions(_key?: string) {
    return this.transitionsFor;
  }
  async transition(key: string, id: string, as: 'app' | 'user' = 'app') {
    this.transitionLog.push({ key, id, as });
    if (as === 'user' && !this.userTransitionOk) return { ok: false, status: 403, message: 'not allowed' };
    if (as === 'user' && this.actor) {
      // Jira records the move in the issue history under a new changelog ID.
      this.clId += 1;
      const list = this.changelogs.get(key) ?? [];
      list.push({ id: String(this.clId), created: this.clock(), authorId: this.actor, authorType: 'atlassian', items: [{ field: 'status', from: '3', to: '10', fromString: 'Ready for review', toString: 'Done' }] });
      this.changelogs.set(key, list);
    }
    return { ok: true, status: 204, message: '' };
  }
  async searchKeys(jql: string) {
    const m = /summary ~ "\\"(.+?)\\""/.exec(jql);
    if (!m) return [];
    return [...this.issues.values()].filter((i) => i.summary === m[1] && !this.hiddenFromSearch.has(i.key)).map((i) => i.key);
  }
  async createProjectIfAbsent() {
    return { ok: true, message: 'ok' };
  }
  async getServiceDeskId() {
    return 'sd-1';
  }
  async listRequestTypes() {
    return this.requestTypes;
  }
  async createRequest(a: { summary: string; raiseOnBehalfOf?: string }) {
    this.n += 1;
    const key = `HELP-${this.n}`;
    this.created.push(key);
    // Like the real request API: no label at creation.
    this.issues.set(key, { id: String(10000 + this.n), key, projectKey: 'HELP', reporterId: a.raiseOnBehalfOf ?? null, statusName: 'Waiting for support', assigneeId: null, requestTypeId: null, labels: [], summary: a.summary });
    return { ok: true, key, id: String(10000 + this.n), message: '' };
  }
  async createCustomer() {
    return this.customerOk ? { ok: true, accountId: 'acct-lin-real', message: '' } : { ok: false, accountId: null, message: 'no' };
  }
  async addLabel(key: string, label: string) {
    if (this.failLabelFor.has(key)) return false;
    const i = this.issues.get(key);
    if (!i) return false;
    if (!i.labels.includes(label)) i.labels.push(label);
    return true;
  }
  async deleteIssue(ref: string) {
    if (this.failDeleteFor.has(ref)) return false;
    const i = this.byRef(ref);
    if (!i) return false;
    this.deleted.push(i.key);
    this.deletedRefs.push(ref);
    this.issues.delete(i.key);
    return true;
  }
  deletedRefs: string[] = [];

  // ---- Jira user search and the workflow API (the shapes were recorded live on Dec 10 2026) ----
  /** What `/user/search` answers for any query. */
  searchResults: JiraUserHit[] = [];
  searchFails: string | null = null;
  ids: { appId: string; environmentId: string } | null = { appId: 'app-1111', environmentId: 'env-2222' };
  /** Project key to ID; the project's work types; its scheme; every scheme on the site. */
  projects = new Map<string, string>([['HELP', '10050']]);
  /** Project IDs that use the workflow, as GET /workflow/{id}/projectUsages lists them (all pages joined). */
  workflowUsage: string[] = ['10050'];
  projectScheme: WorkflowSchemeInfo | null = { id: '7', name: 'HELP workflow scheme', defaultWorkflow: 'jira', issueTypeMappings: { '10100': 'HELP: Default ESM workflow' }, projectIds: ['10050'] };
  allSchemes: WorkflowSchemeInfo[] = [{ id: '7', name: 'HELP workflow scheme', defaultWorkflow: 'jira', issueTypeMappings: { '10100': 'HELP: Default ESM workflow' }, projectIds: [] }];
  /** The answer to POST /workflows. Tests that change a workflow edit this copy. */
  workflowResponse: WorkflowBody = {};
  globalStatuses: Array<{ id: string; name: string; statusCategory: string }> = [];
  validationErrors: unknown[] = [];
  /** Every call to the workflow API, in order. */
  workflowCalls: Array<{ call: string; arg?: unknown }> = [];
  failCall: string | null = null;
  async searchUsers(_q: string): Promise<Call<JiraUserHit[]>> {
    if (this.searchFails) return { ok: false, status: 403, message: this.searchFails };
    return { ok: true, data: this.searchResults };
  }
  forgeIds() {
    return this.ids;
  }
  private gate<T>(call: string, arg: unknown, data: T): Call<T> {
    this.workflowCalls.push({ call, arg });
    return this.failCall === call ? { ok: false, status: 400, message: `HTTP 400: ${call} was refused` } : { ok: true, data };
  }
  async getProject(key: string) {
    const id = this.projects.get(key);
    return this.gate('getProject', key, id ? { id } : null);
  }
  async workflowProjectUsages(id: string) {
    return this.gate('workflowProjectUsages', id, this.workflowUsage);
  }
  async getProjectWorkflowScheme(id: string) {
    return this.gate('getProjectWorkflowScheme', id, this.projectScheme);
  }
  async listWorkflowSchemes() {
    return this.gate('listWorkflowSchemes', null, this.allSchemes);
  }
  async readWorkflows(names: string[]) {
    return this.gate('readWorkflows', names, JSON.parse(JSON.stringify(this.workflowResponse)) as WorkflowBody);
  }
  async searchStatuses(text: string) {
    return this.gate('searchStatuses', text, this.globalStatuses);
  }
  async validateWorkflowUpdate(payload: WorkflowBody) {
    return this.gate('validate', payload, { errors: this.validationErrors });
  }
  async updateWorkflows(payload: WorkflowBody) {
    const r = this.gate('update', payload, {} as WorkflowBody);
    if (r.ok) {
      // Like Jira: the workflow now has what was sent, one version later.
      const wf = JSON.parse(JSON.stringify((payload.workflows as WorkflowBody[])[0])) as WorkflowBody;
      const cur = this.workflowResponse.workflows as WorkflowBody[];
      const v = (cur[0]!.version as { versionNumber: number } | undefined)?.versionNumber ?? 0;
      wf.version = { ...(cur[0]!.version as object), versionNumber: v + 1 };
      this.workflowResponse = { statuses: payload.statuses, workflows: [wf] };
    }
    return r;
  }
}

export const T0 = GOLDEN_START;
export const KESTREL = AGENTS.kestrel;
export const MAYA = PEOPLE.maya;

export function demoStoredConfig(over: Partial<StoredConfig> = {}): StoredConfig {
  const d = demoConfig();
  return {
    ...defaultConfig(),
    presetName: 'Demo',
    roster: [...d.roster],
    reviewers: { vpn: [MAYA], hardware: [MAYA], software: [MAYA] },
    granters: [MAYA],
    admins: [PEOPLE.nora],
    scriptedActors: [KESTREL],
    names: { [MAYA]: 'Maya', [PEOPLE.nora]: 'Nora', [PEOPLE.leo]: 'Leo', [PEOPLE.lin]: 'Lin', [KESTREL]: 'Kestrel' },
    requestTypeIds: { vpn: 'rt-vpn', hardware: 'rt-hw', software: 'rt-sw' },
    doneStatusIds: ['10', '11'],
    ...over,
  };
}

export interface Env {
  kv: MemoryKv;
  store: Store;
  jira: FakeJira;
  clock: { t: number };
  deps: { store: Store; jira: FakeJira; now: () => number };
}

export async function makeEnv(cfg: StoredConfig = demoStoredConfig()): Promise<Env> {
  resetValidatorCache();
  const kv = new MemoryKv();
  const store = new Store(kv);
  const jira = new FakeJira();
  jira.admins.add(PEOPLE.nora); // Nora holds ADMINISTER in Jira (the app admin in demoStoredConfig)
  jira.users.set(MAYA, { accountType: 'atlassian', displayName: 'Maya' });
  jira.users.set(PEOPLE.leo, { accountType: 'atlassian', displayName: 'Leo' });
  jira.users.set(PEOPLE.nora, { accountType: 'atlassian', displayName: 'Nora' });
  jira.users.set(KESTREL, { accountType: 'app', displayName: 'Kestrel' });
  const clock = { t: T0 + 3_600_000 };
  jira.clock = () => clock.t;
  await store.saveConfig(cfg);
  return { kv, store, jira, clock, deps: { store, jira, now: () => clock.t } };
}

/** Kestrel VPN earned and Trusted (Demo ladder), HELP-41 and HELP-43 waiting, HELP-35 a spot check, HELP-42 Hardware. */
export function earnedEvents(): EngineEvent[] {
  const b = new EventBuilder(T0, 'DEMO', 't');
  for (const k of ['HELP-1', 'HELP-2', 'HELP-3']) {
    b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
    b.ready(k, KESTREL);
    b.approveAndClose(k, MAYA);
  }
  b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
  for (const k of ['HELP-41', 'HELP-35']) {
    b.bind(k, KESTREL, 'vpn', k === 'HELP-41' ? PEOPLE.leo : PEOPLE.lin);
    b.ready(k, KESTREL);
  }
  b.bind('HELP-42', KESTREL, 'hardware', PEOPLE.lin);
  b.ready('HELP-42', KESTREL);
  return b.events;
}

export async function loadEvents(env: Env, events: EngineEvent[]): Promise<void> {
  await env.store.appendEvents(events, env.clock.t, 'load');
}

export function payload(issue: string, accountId: string, from?: string, to?: string) {
  return {
    issue: { id: '10001', key: issue },
    user: { accountId },
    transition: { from: from ? { id: from } : undefined, to: to ? { id: to } : undefined },
    context: { cloudId: 'cloud-1' },
  };
}
