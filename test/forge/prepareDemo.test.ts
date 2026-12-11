// The three judge-setup helpers: finding Kestrel by itself, "Prepare the demo workflow", and the one-click "Make me Maya".
// The workflow response below has the shapes recorded live on the fresh production site (Dec 10 2026): statuses with
// statusReference and statusCategory, one workflow with a version, statuses with layout, and transitions with links.
import { describe, expect, it } from 'vitest';
import { PEOPLE } from '../../src/engine';
import { defaultConfig } from '../../src/forge/config';
import { adminAction, adminView, quickStart } from '../../src/forge/admin';
import { KESTREL_ACCOUNT_NAME } from '../../src/forge/seed';
import { loadDemo } from '../../src/forge/seed';
import { GATE_RULE_KEY, gateKeyFor, planWorkflow } from '../../src/forge/workflow';
import { KESTREL, demoStoredConfig, makeEnv, type Env } from './helpers';

const ctx = (accountId?: string) => ({ accountId, accountType: 'licensed', extension: { type: 'jira:adminPage' } });
const NORA = PEOPLE.nora;
const WF_NAME = 'HELP: Default ESM workflow';

const ref = { todo: 'r-todo', prog: 'r-prog', wait: 'r-wait', done: 'r-done', canceled: 'r-canc' };
function esmResponse() {
  const st = (name: string, statusReference: string, statusCategory: string, id: string) => ({ id, name, statusReference, statusCategory, scope: { type: 'GLOBAL' } });
  const link = (from: string) => ({ fromStatusReference: from, fromPort: 3, toPort: 7 });
  const tr = (id: string, name: string, type: string, to: string, from: string[], validators: unknown[] = []) => ({ id, name, type, toStatusReference: to, links: from.map(link), actions: [], validators, triggers: [], properties: {}, description: '' });
  return {
    statuses: [
      st('Waiting for support', ref.todo, 'TODO', '10001'),
      st('In Progress', ref.prog, 'IN_PROGRESS', '10002'),
      st('Waiting for customer', ref.wait, 'IN_PROGRESS', '10003'),
      st('Done', ref.done, 'DONE', '10004'),
      st('Canceled', ref.canceled, 'DONE', '10005'),
    ],
    workflows: [
      {
        id: 'wf-1',
        name: WF_NAME,
        version: { id: 'ver-1', versionNumber: 0 },
        description: 'ESM',
        startPointLayout: { x: 0, y: 0 },
        statuses: [
          { statusReference: ref.todo, layout: { x: 100, y: 0 }, properties: {}, deprecated: false },
          { statusReference: ref.prog, layout: { x: 300, y: 0 }, properties: {}, deprecated: false },
          { statusReference: ref.wait, layout: { x: 300, y: 200 }, properties: {}, deprecated: false },
          { statusReference: ref.done, layout: { x: 500, y: 0 }, properties: {}, deprecated: false },
          { statusReference: ref.canceled, layout: { x: 500, y: 200 }, properties: {}, deprecated: false },
        ],
        transitions: [
          tr('1', 'Create', 'INITIAL', ref.todo, []),
          tr('11', 'Start progress', 'DIRECTED', ref.prog, [ref.todo]),
          tr('21', 'Resolve', 'DIRECTED', ref.done, [ref.prog, ref.wait]),
          tr('31', 'Cancel', 'GLOBAL', ref.canceled, []),
          tr('41', 'Reopen', 'DIRECTED', ref.todo, [ref.done]),
        ],
      },
    ],
  };
}

/** The shape read on the fresh production site: the close move is "Resolved", it has a screen rule and this app's gate (put there by hand), and no post functions. */
function liveShaped() {
  const resp = esmResponse();
  const resolved = resp.workflows[0]!.transitions[2]! as Record<string, unknown>;
  resolved.name = 'Resolved';
  resolved.actions = [];
  resolved.transitionScreen = { ruleKey: 'system:transition-screen', parameters: { screenId: '10435' }, id: 'rule-screen-1' };
  resolved.validators = [{ ruleKey: 'forge:expression-validator', parameters: { key: GATE, config: '', id: 'gate-1' }, id: 'rule-gate-1' }];
  return resp;
}

async function workflowEnv(): Promise<Env> {
  const env = await makeEnv(demoStoredConfig({ serviceDeskId: 'sd-1' }));
  env.jira.workflowResponse = esmResponse();
  return env;
}
const wfOf = (env: Env) => (env.jira.workflowResponse.workflows as Array<{ statuses: Array<{ statusReference: string }>; transitions: Array<Record<string, unknown>> }>)[0]!;
const GATE = gateKeyFor({ appId: 'app-1111', environmentId: 'env-2222' });
const gated = (t: Record<string, unknown>) => (t.validators as Array<{ ruleKey: string; parameters: { key: string } }>).filter((v) => v.ruleKey === GATE_RULE_KEY && v.parameters.key === GATE).length;
/** Preview, then confirm with the token the preview returned. A preview that is refused comes back as it is. */
async function applyWf(env: Env, who: string | undefined) {
  const p = await adminAction(env.deps, ctx(who), { op: 'prepareWorkflow' });
  if (!p.confirmToken) return p;
  return adminAction(env.deps, ctx(who), { op: 'prepareWorkflow', confirmToken: p.confirmToken });
}
const calls = (env: Env, name: string) => env.jira.workflowCalls.filter((c) => c.call === name);

describe('Load demo data offers Kestrel, and adds it only on a click', () => {
  const fresh = () => makeEnv(defaultConfig());
  const app = { accountId: 'acct-kestrel-app', accountType: 'app' as const, displayName: KESTREL_ACCOUNT_NAME };
  it('one app account named exactly "Kestrel scripted actor" is offered, not added', async () => {
    const env = await fresh();
    env.jira.searchResults = [{ accountId: 'acct-someone', accountType: 'atlassian', displayName: 'Kestrel scripted actor' }, app];
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(false);
    expect(r.message).toBe('Found Kestrel scripted actor (acct-kestrel-app). Add it to the roster?');
    expect(r.kestrelCandidate).toEqual({ accountId: 'acct-kestrel-app', displayName: KESTREL_ACCOUNT_NAME });
    expect((await env.store.getConfig()).roster).toHaveLength(0); // nothing added without a click
  });
  it('the click adds it as Kestrel, Model A v3, a scripted actor, and the load then goes on', async () => {
    const env = await makeEnv(defaultConfig());
    await env.store.updateConfig((c) => { c.admins = [NORA]; }, env.clock.t);
    env.jira.searchResults = [app];
    const r = await adminAction(env.deps, ctx(NORA), { op: 'addFoundKestrel', accountId: 'acct-kestrel-app' });
    expect(r.ok).toBe(true);
    const cfg = await env.store.getConfig();
    expect(cfg.roster.find((a) => a.id === 'acct-kestrel-app')).toMatchObject({ displayName: 'Kestrel', version: 'Model A v3' });
    expect(cfg.scriptedActors).toContain('acct-kestrel-app');
    env.jira.users.set('acct-kestrel-app', { accountType: 'app', displayName: KESTREL_ACCOUNT_NAME });
    expect((await loadDemo(env.deps, 'acct-installer', 'Pat')).ok).toBe(true);
  });
  it('the click re-checks Jira: another ID, a non-admin, an allowlisted account, and an existing Kestrel entry are all refused', async () => {
    const env = await makeEnv(defaultConfig());
    await env.store.updateConfig((c) => { c.admins = [NORA]; }, env.clock.t);
    env.jira.searchResults = [app];
    expect((await adminAction(env.deps, ctx(NORA), { op: 'addFoundKestrel', accountId: 'acct-other' })).ok).toBe(false);
    expect((await adminAction(env.deps, ctx('acct-outsider'), { op: 'addFoundKestrel', accountId: 'acct-kestrel-app' })).ok).toBe(false);
    await env.store.updateConfig((c) => { c.allowlist = ['acct-kestrel-app']; }, env.clock.t);
    const r = await adminAction(env.deps, ctx(NORA), { op: 'addFoundKestrel', accountId: 'acct-kestrel-app' });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('allowlist');
    const cfg = await env.store.getConfig();
    expect(cfg.allowlist).toEqual(['acct-kestrel-app']); // not moved
    expect(cfg.roster).toHaveLength(0);
  });
  it('an app with another name ("Kestrel Reports") or a person is not offered', async () => {
    const env = await fresh();
    env.jira.searchResults = [{ accountId: 'acct-r', accountType: 'app', displayName: 'Kestrel Reports' }];
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.kestrelCandidate).toBeUndefined();
    expect(r.guided.join(' ')).toContain('No app account named "Kestrel scripted actor"');
  });
  it('two matches choose neither; a failed search quotes Jira', async () => {
    const env = await fresh();
    env.jira.searchResults = [app, { ...app, accountId: 'acct-k2' }];
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.kestrelCandidate).toBeUndefined();
    expect(r.guided.join(' ')).toContain('2 app accounts');
    env.jira.searchFails = 'HTTP 403: no permission';
    expect((await loadDemo(env.deps, 'acct-installer', 'Pat')).guided.join(' ')).toContain('HTTP 403: no permission');
  });
  it('a roster entry named Kestrel is not reused by name alone: Jira must say it is an app', async () => {
    const env = await makeEnv(demoStoredConfig({ presetName: 'Standard', roster: [{ id: 'acct-person', displayName: 'Kestrel', version: 'v' }], scriptedActors: [], admins: [] }));
    env.jira.users.set('acct-person', { accountType: 'atlassian', displayName: 'Kestrel Smith' });
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(false);
    expect(r.guided.join(' ')).toContain('not an app account');
    expect(env.jira.created).toHaveLength(0);
  });
});

describe('Prepare the demo workflow', () => {
  it('shows what it will change before changing anything, and asks Jira to check it', async () => {
    const env = await workflowEnv();
    const before = JSON.stringify(env.jira.workflowResponse);
    const r = await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow' });
    expect(r.ok).toBe(true);
    expect(r.confirmOp).toBe('prepareWorkflow');
    const text = (r.guided ?? []).join('\n');
    expect(text).toContain('Create the status "Ready for review"');
    expect(text).toContain('Add the move "Ask for review": In Progress to Ready for review');
    expect(text).toContain('Let the existing move "Resolve" (In Progress, Waiting for customer to Done) also start from Ready for review');
    expect(text).not.toContain('Add the move "Close"'); // nothing is copied
    expect(text).toContain('Add the move "Back to work": Ready for review to In Progress');
    expect(text).toContain('Not live-tested'); // the status had to be created
    expect(calls(env, 'validate')).toHaveLength(1);
    expect(calls(env, 'update')).toHaveLength(0);
    expect(JSON.stringify(env.jira.workflowResponse)).toBe(before);
    expect(calls(env, 'readWorkflows')[0]!.arg).toEqual([WF_NAME]); // the work type's workflow, not the scheme default
  });

  it('applies on confirm: status, three moves, the gate on Done-category moves only, never on the initial move', async () => {
    const env = await workflowEnv();
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(true);
    const payload = calls(env, 'update')[0]!.arg as { statuses: Array<Record<string, unknown>>; workflows: Array<Record<string, unknown>> };
    expect(Object.keys(payload.workflows[0]!).sort()).toEqual(['description', 'id', 'startPointLayout', 'statuses', 'transitions', 'version']);
    expect(payload.statuses).toHaveLength(6);
    const ready = payload.statuses.find((s) => s.name === 'Ready for review')!;
    expect(ready.statusCategory).toBe('IN_PROGRESS');
    expect(ready.id).toBeUndefined(); // new
    const wf = wfOf(env);
    expect(wf.statuses.map((s) => s.statusReference)).toContain(ready.statusReference);
    const byName = (n: string) => wf.transitions.find((t) => t.name === n)!;
    expect(byName('Ask for review')).toMatchObject({ toStatusReference: ready.statusReference, type: 'DIRECTED' });
    expect(wf.transitions.find((t) => t.name === 'Close')).toBeUndefined(); // no copy: the existing Resolve move gets one more link
    const resolve = byName('Resolve');
    expect((resolve.links as Array<{ fromStatusReference: string }>).map((l) => l.fromStatusReference)).toEqual([ref.prog, ref.wait, ready.statusReference]);
    expect(byName('Back to work')).toMatchObject({ toStatusReference: ref.prog });
    expect(wf.transitions.map((t) => t.id).slice(-2)).toEqual(['42', '43']); // above the old maximum (41)
    // The gate is on every move into a Done-category status: Resolve (now also from Ready for review) and Cancel (global). Not on the others.
    for (const t of wf.transitions) {
      const intoDone = t.toStatusReference === ref.done || t.toStatusReference === ref.canceled;
      expect(gated(t)).toBe(intoDone ? 1 : 0);
    }
    const v = (resolve.validators as Array<{ parameters: { config: string; id: string } }>)[0]!;
    expect(v.parameters.config).toBe('');
    expect(v.parameters.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(payload)).toContain('ari:cloud:ecosystem::extension/app-1111/env-2222/static/close-gate');
    expect((await env.store.getConfig()).workflowReadyAt).toBeDefined();
  });

  it('is idempotent: a second run changes nothing and sends no update', async () => {
    const env = await workflowEnv();
    await applyWf(env, NORA);
    const after = JSON.stringify(env.jira.workflowResponse);
    const again = await applyWf(env, NORA);
    expect(again.ok).toBe(true);
    expect(again.message).toContain('nothing to change');
    expect(again.confirmOp).toBeUndefined();
    expect(calls(env, 'update')).toHaveLength(1);
    expect(JSON.stringify(env.jira.workflowResponse)).toBe(after);
  });

  it('uses an existing global status named Ready for review instead of creating one', async () => {
    const env = await workflowEnv();
    env.jira.globalStatuses = [{ id: '10077', name: 'Ready for review', statusCategory: 'IN_PROGRESS' }, { id: '10078', name: 'Ready for review (old)', statusCategory: 'TODO' }];
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(true);
    expect((r.guided ?? []).join(' ')).not.toContain('Not live-tested');
    const payload = calls(env, 'update')[0]!.arg as { statuses: Array<Record<string, unknown>> };
    expect(payload.statuses.filter((s) => s.name === 'Ready for review')).toEqual([expect.objectContaining({ id: '10077' })]);
  });

  it('Jira validation errors stop the update and are quoted', async () => {
    const env = await workflowEnv();
    env.jira.validationErrors = [{ code: 'INVALID_TRANSITION', message: 'port out of range' }];
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('port out of range');
    expect(r.guided?.join(' ')).toContain('To do it by hand'); // the guided text stays as the fallback
    expect(calls(env, 'update')).toHaveLength(0);
  });

  it('a failed Jira call quotes Jira and changes nothing', async () => {
    const env = await workflowEnv();
    env.jira.failCall = 'readWorkflows';
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('readWorkflows was refused');
    expect(r.guided?.join(' ')).toContain('To do it by hand');
    expect(calls(env, 'update')).toHaveLength(0);
  });

  it('refuses a workflow shared with another project (the scheme lists one)', async () => {
    const env = await workflowEnv();
    env.jira.projectScheme = { ...env.jira.projectScheme!, projectIds: ['10050', '10099'] };
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('1 other project');
    expect(calls(env, 'readWorkflows')).toHaveLength(0);
    expect(calls(env, 'update')).toHaveLength(0);
  });

  it('refuses a workflow that another scheme also uses', async () => {
    const env = await workflowEnv();
    env.jira.allSchemes = [...env.jira.allSchemes, { id: '8', name: 'Other scheme', defaultWorkflow: WF_NAME, issueTypeMappings: {}, projectIds: [] }];
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('Other scheme');
    expect(calls(env, 'update')).toHaveLength(0);
  });

  it('refuses a project that is not on a company-managed scheme, and one that does not exist', async () => {
    const env = await workflowEnv();
    env.jira.projectScheme = null;
    expect((await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow' })).message).toContain('team-managed');
    env.jira.projects.clear();
    expect((await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow' })).message).toContain('does not exist');
    expect(calls(env, 'update')).toHaveLength(0);
  });

  it('refuses when the app and environment IDs cannot be read from Forge', async () => {
    const env = await workflowEnv();
    env.jira.ids = null;
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(false);
    expect(calls(env, 'readWorkflows')).toHaveLength(0);
  });

  it('only an admin can run it', async () => {
    const env = await workflowEnv();
    const r = await applyWf(env, 'acct-outsider');
    expect(r.ok).toBe(false);
    expect(env.jira.workflowCalls).toHaveLength(0);
  });
});

describe('Prepare the demo workflow: refuses a site that is not in the plain shape', () => {
  const refused = async (env: Env, text: string) => {
    const r = await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow' });
    expect(r.ok).toBe(false);
    expect(r.confirmToken).toBeUndefined();
    expect(r.message).toContain(text);
    expect(r.guided?.join(' ')).toContain('To do it by hand');
    expect(calls(env, 'update')).toHaveLength(0);
  };
  it('item 1: the workflow\'s own project usage decides: another project refuses it even when the scheme lists only HELP', async () => {
    const env = await workflowEnv();
    expect(env.jira.projectScheme!.projectIds).toEqual(['10050']); // what Jira returns: only the project that was asked about
    env.jira.workflowUsage = ['10050', '10099'];
    await refused(env, '1 other project');
    expect(calls(env, 'workflowProjectUsages')[0]!.arg).toBe('wf-1');
  });
  it('item 1: no usage, a different project, or an unreadable usage list refuses', async () => {
    const env = await workflowEnv();
    env.jira.workflowUsage = [];
    await refused(env, 'no project that can be confirmed');
    env.jira.workflowUsage = ['10099'];
    await refused(env, '1 other project');
    env.jira.workflowUsage = ['10050'];
    env.jira.failCall = 'workflowProjectUsages';
    await refused(env, 'sharing could not be checked');
  });
  it('item 2: a request type on a different workflow refuses', async () => {
    const env = await workflowEnv();
    env.jira.requestTypes = env.jira.requestTypes.map((r) => (r.name === 'Hardware' ? { ...r, issueTypeId: '10101' } : r));
    env.jira.projectScheme = { ...env.jira.projectScheme!, issueTypeMappings: { '10100': WF_NAME, '10101': 'Another workflow' } };
    await refused(env, 'do not all use one workflow');
  });
  it('item 2: a work type with no mapping is not read as the default workflow', async () => {
    const env = await workflowEnv();
    env.jira.projectScheme = { ...env.jira.projectScheme!, defaultWorkflow: WF_NAME, issueTypeMappings: {} };
    await refused(env, 'default is not assumed');
    expect(calls(env, 'readWorkflows')).toHaveLength(0);
  });
  it('item 2: a request type that is missing or has no work type refuses', async () => {
    const env = await workflowEnv();
    env.jira.requestTypes = env.jira.requestTypes.filter((r) => r.name !== 'Software');
    await refused(env, 'Software');
  });
  it('item 3: a Ready for review status in the Done category refuses (here the workflow\'s own, then the site\'s)', async () => {
    const env = await workflowEnv();
    const resp = esmResponse();
    resp.statuses.push({ id: '10009', name: 'Ready for review', statusReference: 'r-rfr', statusCategory: 'DONE', scope: { type: 'GLOBAL' } });
    (resp.workflows[0]!.statuses as unknown[]).push({ statusReference: 'r-rfr', layout: { x: 0, y: 0 }, properties: {}, deprecated: false });
    env.jira.workflowResponse = resp;
    await refused(env, 'not In Progress');
    const env2 = await workflowEnv();
    env2.jira.globalStatuses = [{ id: '10077', name: 'Ready for review', statusCategory: 'DONE' }];
    await refused(env2, 'not In Progress');
  });
  it('item 3: a new ticket that starts in a Done status refuses', async () => {
    const env = await workflowEnv();
    const resp = esmResponse();
    resp.workflows[0]!.transitions[0]!.toStatusReference = ref.done;
    env.jira.workflowResponse = resp;
    await refused(env, 'starts directly in a Done status');
  });
  it('item 4 (R2): the existing close move is shared, never copied: its screen, rules and rule IDs stay exactly as they are', async () => {
    const env = await workflowEnv();
    const resp = liveShaped();
    env.jira.workflowResponse = resp;
    const before = JSON.parse(JSON.stringify(wfOf(env).transitions.find((t) => t.name === 'Resolved')!)) as Record<string, unknown>;
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(true);
    const wf = wfOf(env);
    const resolved = wf.transitions.find((t) => t.name === 'Resolved')!;
    expect(wf.transitions.filter((t) => t.toStatusReference === ref.done && t.type !== 'INITIAL')).toHaveLength(1); // still one move into Done: nothing copied
    expect((resolved.links as unknown[]).length).toBe(3);
    const { links: nowLinks, ...nowRest } = resolved;
    const { links: wasLinks, ...wasRest } = before;
    expect(nowRest).toEqual(wasRest); // screen rule, validators and their IDs untouched
    expect((nowLinks as unknown[]).slice(0, 2)).toEqual(wasLinks);
    expect(gated(resolved)).toBe(1); // the gate that was already there is not doubled
    const ruleIds = JSON.stringify(wf.transitions).match(/"id":"rule-[a-z0-9-]+"/g) ?? [];
    expect(new Set(ruleIds).size).toBe(ruleIds.length); // no rule ID is shared by two places
  });
  it('item 4 (R2): two different moves from In Progress into Done, or none, refuse', async () => {
    const env = await workflowEnv();
    const resp = esmResponse();
    (resp.workflows[0]!.transitions as unknown[]).push({ id: '51', name: 'Close early', type: 'DIRECTED', toStatusReference: ref.done, links: [{ fromStatusReference: ref.prog, fromPort: 3, toPort: 7 }], actions: [], validators: [], triggers: [], properties: {}, description: '' });
    env.jira.workflowResponse = resp;
    await refused(env, '2 different moves');
    const env2 = await workflowEnv();
    const none = esmResponse();
    none.workflows[0]!.transitions[2]!.links = [{ fromStatusReference: ref.wait, fromPort: 3, toPort: 7 }];
    env2.jira.workflowResponse = none;
    await refused(env2, 'for Ready for review to share');
  });
  it('R2 blocker 2: a close gate that is switched off does not count: refused, nothing changed', async () => {
    for (const off of [{ disabled: 'true' }, { disabled: true }, { parameters: { key: GATE, config: '', id: 'g', disabled: 'true' } }]) {
      const env = await workflowEnv();
      const resp = liveShaped();
      const resolved = resp.workflows[0]!.transitions.find((t) => t.name === 'Resolved') as Record<string, unknown>;
      resolved.validators = [{ ruleKey: GATE_RULE_KEY, parameters: { key: GATE, config: '', id: 'g' }, id: 'rule-gate', ...off }];
      env.jira.workflowResponse = resp;
      await refused(env, 'switched off');
    }
  });
});

describe('Prepare the demo workflow: what is written and what is read back (R2)', () => {
  it('validation passes but the update is rejected: the op fails and the workflow is not marked ready', async () => {
    const env = await workflowEnv();
    env.jira.failCall = 'update';
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('update was refused');
    expect(calls(env, 'validate')).toHaveLength(2);
    expect((await env.store.getConfig()).workflowReadyAt).toBeUndefined();
  });
  it('Jira accepts the update but the re-read does not show it: not ready', async () => {
    const env = await workflowEnv();
    env.jira.updateWorkflows = async () => ({ ok: true as const, data: {} }); // says yes, changes nothing
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('reading "HELP: Default ESM workflow" back does not show everything');
    expect((await env.store.getConfig()).workflowReadyAt).toBeUndefined();
  });
  it('a re-read that fails is not ready either', async () => {
    const env = await workflowEnv();
    const upd = env.jira.updateWorkflows.bind(env.jira);
    env.jira.updateWorkflows = async (p) => {
      const r = await upd(p);
      env.jira.failCall = 'readWorkflows';
      return r;
    };
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(false);
    expect((await env.store.getConfig()).workflowReadyAt).toBeUndefined();
  });
  it('after a good update the re-read passes and the workflow is marked ready; every move into Done has an enabled gate', async () => {
    const env = await workflowEnv();
    const r = await applyWf(env, NORA);
    expect(r.ok).toBe(true);
    expect(r.message).toContain('reading it back shows');
    expect(calls(env, 'readWorkflows')).toHaveLength(3); // preview, apply, re-read
    expect((await env.store.getConfig()).workflowReadyAt).toBeDefined();
  });
});

describe('Prepare the demo workflow: the confirmation is bound to what was previewed (item 5)', () => {
  const preview = async (env: Env, who = NORA) => adminAction(env.deps, ctx(who), { op: 'prepareWorkflow' });
  it('a token is issued by the preview and nothing is changed until it comes back', async () => {
    const env = await workflowEnv();
    const p = await preview(env);
    expect(p.confirmToken).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls(env, 'update')).toHaveLength(0);
    const r = await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p.confirmToken });
    expect(r.ok).toBe(true);
    expect(calls(env, 'update')).toHaveLength(1);
  });
  it('a token that was never issued, or is for the wrong admin, applies nothing', async () => {
    const env = await workflowEnv();
    env.jira.admins.add('acct-admin2');
    await env.store.updateConfig((c) => { c.admins.push('acct-admin2'); }, env.clock.t);
    const p = await preview(env);
    expect((await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: 'made-up-token' })).ok).toBe(false);
    const other = await adminAction(env.deps, ctx('acct-admin2'), { op: 'prepareWorkflow', confirmToken: p.confirmToken });
    expect(other.ok).toBe(false);
    expect(other.message).toContain('Preview again');
    expect(calls(env, 'update')).toHaveLength(0);
  });
  it('a token is good for 10 minutes and once', async () => {
    const env = await workflowEnv();
    const p = await preview(env);
    env.clock.t += 10 * 60 * 1000 + 1;
    const late = await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p.confirmToken });
    expect(late.ok).toBe(false);
    expect(late.message).toContain('expired');
    const p2 = await preview(env);
    expect((await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p2.confirmToken })).ok).toBe(true);
    const again = await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p2.confirmToken });
    expect(again.ok).toBe(false);
    expect(calls(env, 'update')).toHaveLength(1);
  });
  it('if the workflow changes between the preview and the click, nothing is applied: "The workflow changed. Preview again."', async () => {
    const env = await workflowEnv();
    const p = await preview(env);
    // Somebody adds a status in the meantime: a new version of the workflow.
    const resp = env.jira.workflowResponse as { statuses: unknown[]; workflows: Array<{ version: { id: string; versionNumber: number }; statuses: unknown[] }> };
    resp.statuses.push({ id: '10099', name: 'Parked', statusReference: 'r-parked', statusCategory: 'IN_PROGRESS' });
    resp.workflows[0]!.statuses.push({ statusReference: 'r-parked', layout: { x: 0, y: 0 }, properties: {}, deprecated: false });
    const r = await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p.confirmToken });
    expect(r.ok).toBe(false);
    expect(r.message).toBe('The workflow changed. Preview again.');
    expect(calls(env, 'update')).toHaveLength(0);
    // Same content but a new version id is also a change.
    const env2 = await workflowEnv();
    const p2 = await preview(env2);
    (env2.jira.workflowResponse as typeof resp).workflows[0]!.version = { id: 'ver-2', versionNumber: 1 };
    expect((await adminAction(env2.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p2.confirmToken })).message).toBe('The workflow changed. Preview again.');
  });
});


describe('Prepare the demo workflow: token claim, clock, sharing, desk and request types (R2 3 and 4)', () => {
  const preview = (env: Env) => adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow' });
  it('two confirmations of one preview at once: exactly one writes', async () => {
    const env = await workflowEnv();
    const p = await preview(env);
    const [a, b] = await Promise.all([
      adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p.confirmToken }),
      adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p.confirmToken }),
    ]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect(calls(env, 'update')).toHaveLength(1);
    expect([a, b].find((x) => !x.ok)!.message).toMatch(/already used|already prepared|changed|no matching/);
  });
  it('an older confirmation cannot delete or use a newer preview: each preview has its own record', async () => {
    const env = await workflowEnv();
    const first = await preview(env);
    const second = await preview(env);
    expect(env.kv.keys('wfprev#')).toHaveLength(2);
    expect((await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: first.confirmToken })).ok).toBe(true);
    expect(env.kv.keys('wfprev#')).toHaveLength(1); // the newer preview is still there
    // The workflow changed by the first apply, so the second preview is now stale and says so.
    expect((await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: second.confirmToken })).message).toMatch(/changed|already prepared/);
  });
  it('the preview is bound to the project ID', async () => {
    const env = await workflowEnv();
    const p = await preview(env);
    const key = env.kv.keys('wfprev#')[0]!;
    env.kv.data.set(key, { ...(env.kv.data.get(key) as object), projectId: '99999' });
    const r = await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p.confirmToken });
    expect(r.ok).toBe(false);
    expect(calls(env, 'update')).toHaveLength(0);
  });
  it('the clock is read at the write: a preview that runs out while Jira checks it is refused', async () => {
    const env = await workflowEnv();
    const p = await preview(env);
    const val = env.jira.validateWorkflowUpdate.bind(env.jira);
    env.jira.validateWorkflowUpdate = async (x) => {
      const r = await val(x);
      env.clock.t += 11 * 60 * 1000; // the check was slow
      return r;
    };
    const r = await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p.confirmToken });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('expired');
    expect(calls(env, 'update')).toHaveLength(0);
  });
  it('sharing is checked again immediately before the write', async () => {
    const env = await workflowEnv();
    const p = await preview(env);
    env.jira.workflowUsage = ['10050'];
    const usage = env.jira.workflowProjectUsages.bind(env.jira);
    let n = 0;
    env.jira.workflowProjectUsages = async (id) => {
      n += 1;
      if (n === 2) env.jira.workflowUsage = ['10050', '10099']; // another project takes the workflow after the first check of the apply
      return usage(id);
    };
    const r = await adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: p.confirmToken });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('1 other project');
    expect(calls(env, 'update')).toHaveLength(0);
  });
  it('previews carry a storage TTL, and an expired one is swept on the next preview', async () => {
    const env = await workflowEnv();
    const opts: unknown[] = [];
    const set = env.kv.set.bind(env.kv);
    env.kv.set = async (k: string, v: unknown, o?: { ttlSeconds?: number }) => {
      if (k.startsWith('wfprev#')) opts.push(o);
      return set(k, v);
    };
    await preview(env);
    expect(opts).toEqual([{ ttlSeconds: 660 }]);
    env.clock.t += 11 * 60 * 1000;
    await preview(env);
    expect(env.kv.keys('wfprev#')).toHaveLength(1); // the abandoned one is gone
  });
  it('the desk the settings remember must be the project\'s desk in Jira', async () => {
    const env = await makeEnv(demoStoredConfig({ serviceDeskId: 'sd-OLD' }));
    env.jira.workflowResponse = esmResponse();
    const r = await preview(env);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('is not the desk of HELP');
  });
  it('request types are found by their stored ID, even when renamed; a stored ID that is gone refuses', async () => {
    const env = await workflowEnv();
    env.jira.requestTypes = env.jira.requestTypes.map((r) => (r.name === 'VPN' ? { ...r, name: 'Remote access' } : r));
    expect((await preview(env)).ok).toBe(true);
    env.jira.requestTypes = env.jira.requestTypes.filter((r) => r.id !== 'rt-hw');
    const r = await preview(env);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('Hardware');
  });
  it('before seeding, a rostered Kestrel that Jira no longer knows as an account is not used', async () => {
    const env = await makeEnv(demoStoredConfig({ presetName: 'Standard', scriptedActors: [], admins: [] }));
    env.jira.users.delete(KESTREL);
    const r = await loadDemo(env.deps, 'acct-installer', 'Pat');
    expect(r.ok).toBe(false);
    expect(env.jira.created).toHaveLength(0);
  });
});


describe('planWorkflow (pure)', () => {
  let n = 0;
  const uuid = () => `uuid-${++n}`;
  it('leaves a gate that is already there alone, and gates every other non-initial move into Done', () => {
    const resp = esmResponse();
    const wf = resp.workflows[0]!;
    wf.transitions[2]!.validators = [{ ruleKey: GATE_RULE_KEY, parameters: { key: GATE, config: '', id: 'old' } }];
    const p = planWorkflow({ response: resp, readyGlobal: null, gateKey: GATE, uuid });
    expect(p.ok).toBe(true);
    if (!p.ok || !p.payload) throw new Error('no payload');
    const out = (p.payload.workflows as Array<{ transitions: Array<Record<string, unknown>> }>)[0]!.transitions;
    expect(gated(out[0]!)).toBe(0); // the initial move
    expect(gated(out[2]!)).toBe(1);
    expect((out[2]!.validators as Array<{ parameters: { id: string } }>)[0]!.parameters.id).toBe('old');
    expect(p.changes.filter((c) => c.startsWith('Put the close gate'))).toHaveLength(1); // Cancel: Resolve already had it
  });
  it('a gate stored for another app or environment is not this one: ours is added next to it', () => {
    const resp = esmResponse();
    resp.workflows[0]!.transitions[2]!.validators = [{ ruleKey: GATE_RULE_KEY, parameters: { key: 'ari:cloud:ecosystem::extension/other/dev/static/close-gate', config: '', id: 'x' } }];
    const p = planWorkflow({ response: resp, readyGlobal: null, gateKey: GATE, uuid });
    if (!p.ok || !p.payload) throw new Error('no payload');
    const out = (p.payload.workflows as Array<{ transitions: Array<Record<string, unknown>> }>)[0]!.transitions;
    expect(gated(out[2]!)).toBe(1);
    expect((out[2]!.validators as unknown[]).length).toBe(2);
  });
  it('says so plainly when the workflow has no In Progress status', () => {
    const resp = esmResponse();
    resp.statuses[1]!.name = 'Working';
    const p = planWorkflow({ response: resp, readyGlobal: null, gateKey: GATE, uuid });
    expect(p).toMatchObject({ ok: false });
  });
});

describe('Make me the reviewer and granter', () => {
  it('adds the viewer (from the context) to the reviewers of all three types and to may-grant, and is repeatable', async () => {
    const env = await makeEnv(demoStoredConfig({ admins: [NORA], reviewers: {}, granters: [] }));
    const r = await adminAction(env.deps, ctx(NORA), { op: 'makeMeReviewer' });
    expect(r.ok).toBe(true);
    let cfg = await env.store.getConfig();
    for (const t of ['vpn', 'hardware', 'software']) expect(cfg.reviewers[t]).toEqual([NORA]);
    expect(cfg.granters).toEqual([NORA]);
    await adminAction(env.deps, ctx(NORA), { op: 'makeMeReviewer' });
    cfg = await env.store.getConfig();
    expect(cfg.reviewers.vpn).toEqual([NORA]);
    expect(cfg.granters).toEqual([NORA]);
  });
  it('is refused for a non-admin and for an account on the agent roster', async () => {
    const env = await makeEnv(demoStoredConfig({ admins: [NORA, KESTREL], reviewers: {}, granters: [] }));
    env.jira.admins.add(KESTREL);
    expect((await adminAction(env.deps, ctx('acct-outsider'), { op: 'makeMeReviewer' })).ok).toBe(false);
    const agent = await adminAction(env.deps, ctx(KESTREL), { op: 'makeMeReviewer' });
    expect(agent.ok).toBe(false);
    expect(agent.message).toContain('agent roster');
    const cfg = await env.store.getConfig();
    expect(cfg.granters).toEqual([]);
  });
});

describe('Quick start', () => {
  it('walks the four steps, with the next one marked', async () => {
    const cfg = defaultConfig();
    expect(quickStart(cfg, 'u').map((s) => s.state)).toEqual(['next', 'waiting', 'waiting', 'waiting']);
    // The project is made, the request types are missing: step 2 is next.
    const made = { ...cfg, serviceDeskId: 'sd-1' };
    expect(quickStart(made, 'u').map((s) => s.state)).toEqual(['waiting', 'next', 'waiting', 'waiting']);
    // Types added: press Load again.
    const typed = { ...made, requestTypeIds: { vpn: 'a', hardware: 'b', software: 'c' } };
    expect(quickStart(typed, 'u')[0]).toMatchObject({ state: 'next', status: expect.stringContaining('again') });
    const loaded = { ...typed, seedPhase: 'done' as const };
    expect(quickStart(loaded, 'u').map((s) => s.state)).toEqual(['done', 'done', 'next', 'waiting']);
    const wf = { ...loaded, workflowReadyAt: 1 };
    expect(quickStart(wf, 'u').map((s) => s.state)).toEqual(['done', 'done', 'done', 'next']);
    const me = { ...wf, granters: ['u'], reviewers: { vpn: ['u'], hardware: ['u'], software: ['u'] } };
    expect(quickStart(me, 'u').map((s) => s.state)).toEqual(['done', 'done', 'done', 'done']);
  });
  it('the admin view carries the steps and whether the sample project exists', async () => {
    const env = await makeEnv(demoStoredConfig({ serviceDeskId: null }));
    const v = await adminView(env.deps, ctx(NORA));
    expect(v.helpProjectExists).toBe(false);
    expect(v.quickStart).toHaveLength(4);
    const env2 = await makeEnv(demoStoredConfig({ serviceDeskId: 'sd-1' }));
    expect((await adminView(env2.deps, ctx(NORA))).helpProjectExists).toBe(true);
  });
});
