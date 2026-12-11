// The real adapter's reading of the workflow API answers, with @forge/api replaced by a scripted Jira.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const answers: Array<{ status: number; body: unknown }> = [];
const seen: string[] = [];
vi.mock('@forge/api', () => {
  const route = (s: TemplateStringsArray, ...v: unknown[]) => s.reduce((a, x, i) => a + x + (i < v.length ? String(v[i]) : ''), '');
  const call = async (path: string) => {
    seen.push(path);
    const a = answers.shift() ?? { status: 500, body: null };
    return { status: a.status, ok: a.status >= 200 && a.status < 300, json: async () => a.body, text: async () => JSON.stringify(a.body) };
  };
  return { default: { asApp: () => ({ requestJira: call }), asUser: () => ({ requestJira: call }) }, route, getAppContext: () => ({ environmentAri: 'ari:cloud:ecosystem::environment/app-9/env-8' }) };
});
import { forgeJira } from '../../src/forge/jira';

beforeEach(() => {
  answers.length = 0;
  seen.length = 0;
});

describe('validation answer (item 6)', () => {
  it('an explicit empty errors list is valid', async () => {
    answers.push({ status: 200, body: { errors: [] } });
    expect(await forgeJira().validateWorkflowUpdate({})).toEqual({ ok: true, data: { errors: [] } });
  });
  it('a 200 with no errors list, a null body, or an errors value that is not a list stops the update', async () => {
    for (const body of [{}, null, { errors: null }, { errors: 'none' }, { warnings: [] }]) {
      answers.push({ status: 200, body });
      const r = await forgeJira().validateWorkflowUpdate({});
      expect(r.ok).toBe(false);
    }
  });
  it('errors Jira lists are passed on', async () => {
    answers.push({ status: 200, body: { errors: [{ code: 'X' }] } });
    expect(await forgeJira().validateWorkflowUpdate({})).toEqual({ ok: true, data: { errors: [{ code: 'X' }] } });
  });
});

describe('projectUsages (item 1)', () => {
  it('reads every page to the end', async () => {
    // Live shape read on one-atlas-ezxx, Dec 10 2026: {workflowId, projects: {nextPageToken, values: [{id}]}}
    answers.push({ status: 200, body: { workflowId: 'wf-1', projects: { values: [{ id: '10050' }], nextPageToken: 'p2' } } });
    answers.push({ status: 200, body: { workflowId: 'wf-1', projects: { values: [{ id: '10099' }], nextPageToken: null } } });
    const r = await forgeJira().workflowProjectUsages('wf-1');
    expect(r).toEqual({ ok: true, data: ['10050', '10099'] });
    expect(seen[0]).toContain('/rest/api/3/workflow/wf-1/projectUsages');
    expect(seen[1]).toContain('nextPageToken=p2');
  });
  it('a page that fails or has no list is a failure, never a short list', async () => {
    answers.push({ status: 200, body: { workflowId: 'wf-1', projects: { values: [{ id: '10050' }], nextPageToken: 'p2' } } });
    answers.push({ status: 500, body: { errorMessages: ['boom'] } });
    const r = await forgeJira().workflowProjectUsages('wf-1');
    expect(r.ok).toBe(false);
    answers.push({ status: 200, body: { nope: true } });
    expect((await forgeJira().workflowProjectUsages('wf-1')).ok).toBe(false);
    // The top-level list shape the docs suggested is not what Jira sends: it must not pass as a list.
    answers.push({ status: 200, body: { values: [{ id: '10050' }], nextPageToken: null } });
    expect((await forgeJira().workflowProjectUsages('wf-1')).ok).toBe(false);
  });
});

describe('Forge IDs', () => {
  it('are read from the environment ARI of the runtime', () => {
    expect(forgeJira().forgeIds()).toEqual({ appId: 'app-9', environmentId: 'env-8' });
  });
});
