// F5: "Prepare the demo workflow" refused "The workflow changed. Preview again." right after its own preview on a fresh site
// (ea-clean-4817, Dec 13 2026). Cause, read live on the development site the same day (POST /rest/api/3/workflows, the call the app makes, on a
// never-edited "SF5: Default ESM workflow" and on the hand-edited HELP workflow): every read returns a NEW UUID in
// transitions[].transitionScreen.id of the two "Resolved" moves. Nothing else differed between reads (version ID, workflow ID,
// validator and post-function rule IDs, order), and opening the workflow editor or a validate call changed nothing else.
// The preview hashed the payload with those IDs in it, so the apply's own read never matched.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PEOPLE } from '../../src/engine';
import { adminAction } from '../../src/forge/admin';
import { demoStoredConfig, makeEnv, type Env } from './helpers';

const ctx = (accountId?: string) => ({ accountId, accountType: 'licensed', extension: { type: 'jira:adminPage' } });
const NORA = PEOPLE.nora;
const WF_NAME = 'HELP: Default ESM workflow';

/**
 * The shape read live on the never-edited ESM workflow (development site, Dec 13): workflow keys scope, version, id, name, description,
 * isEditable, startPointLayout, statuses, transitions; statusReference equals the status ID; Create carries a
 * system:check-permission-validator with an ID, Reopened a system:update-field post function with an ID, and the two Resolved moves a
 * system:transition-screen rule {ruleKey, parameters:{screenId}, id:<UUID>}. `screenRuleId` gives that last ID per read.
 * No Ready for review status anywhere: the preview must create it.
 */
function freshEsm(screenRuleId: (n: number) => string = (n) => `0000000${n}-aaaa-4aaa-8aaa-00000000000${n}`, screenId = '10435') {
  const st = (id: string, name: string, statusCategory: string) => ({ description: '', id, name, scope: { type: 'GLOBAL' }, statusCategory, statusReference: id });
  const lay = (ref: string, x: number, y: number) => ({ deprecated: false, layout: { x, y }, properties: {}, statusReference: ref });
  const tr = (id: string, name: string, type: string, to: string, from: string[], extra: Record<string, unknown> = {}) => ({
    actions: [], description: '', id, links: from.map((f) => ({ fromPort: 3, fromStatusReference: f, toPort: 1 })), name, properties: {}, toStatusReference: to, triggers: [], type, validators: [], ...extra,
  });
  const screen = (n: number) => ({ transitionScreen: { id: screenRuleId(n), parameters: { screenId }, ruleKey: 'system:transition-screen' } });
  return {
    statuses: [st('10002', 'Done', 'DONE'), st('10001', 'To Do', 'TODO'), st('3', 'In Progress', 'IN_PROGRESS'), st('10003', 'Pending', 'IN_PROGRESS')],
    workflows: [
      {
        scope: { type: 'GLOBAL' },
        version: { id: 'f010ac1b-3dd3-43a3-aa66-0ee8a447f76e', versionNumber: 0 },
        id: '5d1f2a3b-0000-4000-8000-000000000001',
        name: WF_NAME,
        description: '',
        isEditable: true,
        startPointLayout: { x: -100, y: -150 },
        statuses: [lay('10001', 100, 0), lay('3', 300, 0), lay('10003', 300, 200), lay('10002', 500, 0)],
        transitions: [
          tr('1', 'Create', 'INITIAL', '10001', [], { validators: [{ id: 'c0c0c0c0-0000-4000-8000-000000000001', parameters: { permissionKey: 'CREATE_ISSUES' }, ruleKey: 'system:check-permission-validator' }] }),
          tr('81', 'Start', 'DIRECTED', '3', ['10001']),
          tr('91', 'In review', 'DIRECTED', '10003', ['10001']),
          tr('101', 'Approved', 'DIRECTED', '3', ['10003']),
          tr('131', 'Resolved', 'DIRECTED', '10002', ['3'], screen(1)),
          tr('141', 'Reopened', 'DIRECTED', '3', ['10002'], { actions: [{ id: 'c0c0c0c0-0000-4000-8000-000000000002', parameters: { field: 'resolution', fieldValue: '' }, ruleKey: 'system:update-field' }] }),
          tr('111', 'In review', 'DIRECTED', '10003', ['3']),
          tr('121', 'Resolved', 'DIRECTED', '10002', ['10003'], screen(2)),
        ],
      },
    ],
  };
}

/** Like Jira: every read makes up new transition-screen rule IDs; everything else reads the same. */
function regeneratingReads(env: Env, screenId = () => '10435') {
  let reads = 0;
  env.jira.readWorkflows = async (names: string[]) => {
    reads += 1;
    env.jira.workflowCalls.push({ call: 'readWorkflows', arg: names });
    const data = JSON.parse(JSON.stringify(env.jira.workflowResponse)) as ReturnType<typeof freshEsm>;
    let n = 0;
    for (const t of data.workflows[0]!.transitions as Array<{ transitionScreen?: { id: string; parameters: { screenId: string } } }>) {
      if (!t.transitionScreen) continue;
      n += 1;
      t.transitionScreen.id = `${reads}${n}000000-bbbb-4bbb-8bbb-0000000000${reads}${n}`;
      t.transitionScreen.parameters.screenId = screenId();
    }
    return { ok: true as const, data };
  };
}

async function freshEnv(): Promise<Env> {
  const env = await makeEnv(demoStoredConfig({ serviceDeskId: 'sd-1' }));
  env.jira.workflowResponse = freshEsm();
  return env;
}
const preview = (env: Env) => adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow' });
const apply = (env: Env, token: string | undefined) => adminAction(env.deps, ctx(NORA), { op: 'prepareWorkflow', confirmToken: token });
const updates = (env: Env) => env.jira.workflowCalls.filter((c) => c.call === 'update');
/** The F5 diagnostic line, parsed. */
const staleLog = (spy: { mock: { calls: unknown[][] } }) => {
  const line = spy.mock.calls.map((c: unknown[]) => String(c[0])).find((s: string) => s.startsWith('[earned-autonomy] workflow apply refused as changed '));
  return line ? { line, data: JSON.parse(line.slice('[earned-autonomy] workflow apply refused as changed '.length)) as Record<string, any> } : null;
};

afterEach(() => vi.restoreAllMocks());

describe('F5: preview then apply on the fresh-site workflow, which lacks Ready for review', () => {
  it('REPRODUCTION: Jira makes up new transition-screen rule IDs on every read; the apply still writes (refused on 10e15b0)', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const env = await freshEnv();
    regeneratingReads(env);
    const p = await preview(env);
    expect(p.ok).toBe(true);
    expect((p.guided ?? []).join(' ')).toContain('Create the status "Ready for review"');
    const r = await apply(env, p.confirmToken);
    expect(r.message).not.toBe('The workflow changed. Preview again.');
    expect(r.ok).toBe(true); // written, and the read-back shows the status, the moves and the gate
    expect(updates(env)).toHaveLength(1);
    expect(staleLog(log)).toBeNull();
    // What is sent is the apply's own read: the screen rule IDs Jira gave that read, untouched.
    const sent = (updates(env)[0]!.arg as { workflows: Array<{ transitions: Array<{ transitionScreen?: { id: string } }> }> }).workflows[0]!.transitions;
    expect(sent.filter((t) => t.transitionScreen).map((t) => t.transitionScreen!.id)).toEqual(['21000000-bbbb-4bbb-8bbb-000000000021', '22000000-bbbb-4bbb-8bbb-000000000022']);
  });

  it('an unchanged answer from Jira: the apply writes, and nothing is logged as changed', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const env = await freshEnv();
    const p = await preview(env);
    const r = await apply(env, p.confirmToken);
    expect(r.ok).toBe(true);
    expect(updates(env)).toHaveLength(1);
    expect(staleLog(log)).toBeNull();
  });

  it('a real change to a move\'s screen (its parameters) is still refused, and the log says only which compared value differed', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const env = await freshEnv();
    let screen = '10435';
    regeneratingReads(env, () => screen);
    const p = await preview(env);
    screen = '10999'; // somebody sets another screen on Resolved between the preview and the click
    const r = await apply(env, p.confirmToken);
    expect(r.message).toBe('The workflow changed. Preview again.');
    expect(updates(env)).toHaveLength(0);
    const s = staleLog(log)!;
    expect(s.data).toEqual({ sameWorkflowId: true, sameVersionId: true, samePayload: false }); // booleans only: no path, no value
    expect(s.line).not.toMatch(/10999|10435|bbbb|f010ac1b|transitionScreen/);
    expect(s.line).not.toContain(NORA);
  });

  it('a workflow that really changed (a status added, a new version) is still refused, and the log says the version differs', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const env = await freshEnv();
    const p = await preview(env);
    const resp = env.jira.workflowResponse as ReturnType<typeof freshEsm>;
    resp.statuses.push({ description: '', id: '10099', name: 'Parked', scope: { type: 'GLOBAL' }, statusCategory: 'IN_PROGRESS', statusReference: '10099' });
    resp.workflows[0]!.statuses.push({ deprecated: false, layout: { x: 0, y: 0 }, properties: {}, statusReference: '10099' });
    resp.workflows[0]!.version = { id: '0a0a0a0a-1111-4111-8111-000000000002', versionNumber: 1 };
    const r = await apply(env, p.confirmToken);
    expect(r.message).toBe('The workflow changed. Preview again.');
    expect(updates(env)).toHaveLength(0);
    const s = staleLog(log)!;
    expect(s.data).toEqual({ sameWorkflowId: true, sameVersionId: false, samePayload: false });
  });

  it('a validator rule ID that changes is still a change (only the transition-screen ID was seen to change per read)', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const env = await freshEnv();
    const p = await preview(env);
    const create = (env.jira.workflowResponse as ReturnType<typeof freshEsm>).workflows[0]!.transitions[0]! as { validators: Array<{ id: string }> };
    create.validators[0]!.id = 'c0c0c0c0-0000-4000-8000-000000000009';
    expect((await apply(env, p.confirmToken)).message).toBe('The workflow changed. Preview again.');
    expect(updates(env)).toHaveLength(0);
  });

  it('after a refusal, pressing the button again makes a fresh preview from fresh reads, and its apply writes', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const env = await freshEnv();
    regeneratingReads(env);
    const first = await preview(env);
    // A genuine change between the first preview and its click: refused.
    const key = env.kv.keys('wfprev#')[0]!;
    env.kv.data.set(key, { ...(env.kv.data.get(key) as object), versionId: 'an-older-version' });
    expect((await apply(env, first.confirmToken)).message).toBe('The workflow changed. Preview again.');
    const again = await preview(env);
    expect(again.confirmToken).toBeDefined();
    expect(again.confirmToken).not.toBe(first.confirmToken);
    expect(env.kv.keys('wfprev#')).toHaveLength(2); // the refused one is left to expire; the new one has its own record
    expect(Object.keys(env.kv.data.get(env.kv.keys('wfprev#')[0]!) as object).sort()).toEqual(['expires', 'payloadHash', 'projectId', 'token', 'versionId', 'who', 'workflowId']); // no fingerprint stored
    const r = await apply(env, again.confirmToken);
    expect(r.ok).toBe(true);
    expect(updates(env)).toHaveLength(1);
  });
});

