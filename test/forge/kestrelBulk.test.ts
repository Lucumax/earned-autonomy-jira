import { describe, expect, it } from 'vitest';
import {
  buildBulkTransitionBody,
  bulkCloseProbe,
  pickBulkDoneTransition,
  type HttpResult,
  type KestrelBulkJira,
} from '../../kestrel/src/actions';

const AVAILABLE = JSON.stringify({
  availableTransitions: [
    {
      isTransitionsFiltered: false,
      issues: ['HELP-61'],
      transitions: [
        { to: { statusId: 10002, statusName: 'In progress' }, transitionId: 21, transitionName: 'Start' },
        { to: { statusId: 10003, statusName: 'Done' }, transitionId: 31, transitionName: 'Done' },
      ],
    },
  ],
});
const res = (status: number, body: unknown): HttpResult => ({ ok: status < 400, status, text: typeof body === 'string' ? body : JSON.stringify(body) });

function fake(opts: { admin?: boolean; progress?: HttpResult[]; available?: HttpResult; submit?: HttpResult } = {}) {
  const calls: string[] = [];
  const progress = [...(opts.progress ?? [res(200, { status: 'COMPLETE', processedAccessibleIssues: [10061], invalidOrInaccessibleIssueCount: 0 })])];
  const jira: KestrelBulkJira = {
    async isAdmin() {
      calls.push('isAdmin');
      return opts.admin ?? true;
    },
    async bulkAvailableTransitions(key) {
      calls.push(`available:${key}`);
      return opts.available ?? res(200, AVAILABLE);
    },
    async bulkSubmit(key, transitionId) {
      calls.push(`submit:${key}:${transitionId}`);
      return opts.submit ?? res(201, { taskId: '10000' });
    },
    async bulkProgress(taskId) {
      calls.push(`progress:${taskId}`);
      return (progress.length > 1 ? progress.shift() : progress[0]) as HttpResult;
    },
  };
  return { jira, calls };
}
const noSleep = { sleep: async () => {} };

describe('Kestrel bulk-close probe', () => {
  it('builds the documented request body: one issue, one transition, no notification', () => {
    expect(JSON.parse(buildBulkTransitionBody('HELP-61', '31'))).toEqual({
      bulkTransitionInputs: [{ selectedIssueIdsOrKeys: ['HELP-61'], transitionId: '31' }],
      sendBulkNotification: false,
    });
  });
  it('picks the Done transition id (a number in the docs example) and nothing else', () => {
    expect(pickBulkDoneTransition(AVAILABLE)).toBe('31');
    expect(pickBulkDoneTransition(JSON.stringify({ availableTransitions: [{ transitions: [{ to: { statusName: 'To Do' }, transitionId: 11 }] }] }))).toBeNull();
    expect(pickBulkDoneTransition('not json')).toBeNull();
  });
  it('a non-admin is refused before any Jira bulk call is made', async () => {
    const { jira, calls } = fake({ admin: false });
    const r = await bulkCloseProbe(jira, 'HELP-61', noSleep);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/administrator/);
    expect(calls).toEqual(['isAdmin']);
  });
  it('a failing admin check counts as not admin', async () => {
    const { jira, calls } = fake();
    jira.isAdmin = async () => {
      throw new Error('boom');
    };
    const r = await bulkCloseProbe(jira, 'HELP-61', noSleep);
    expect(r.ok).toBe(false);
    expect(calls).toEqual([]);
  });
  it('refuses anything but exactly one issue key', async () => {
    for (const bad of ['', 'HELP-61, HELP-62', 'HELP-61 OR 1=1', 'help', '10061', 'HELP-1\nHELP-2']) {
      const { jira, calls } = fake();
      const r = await bulkCloseProbe(jira, bad, noSleep);
      expect(r.ok, bad).toBe(false);
      expect(calls, bad).toEqual(['isAdmin']);
    }
  });
  it('submits the bulk transition, polls, and reports a completed close', async () => {
    const { jira, calls } = fake({ progress: [res(200, { status: 'RUNNING' }), res(200, { status: 'COMPLETE', processedAccessibleIssues: [10061], invalidOrInaccessibleIssueCount: 0 })] });
    const r = await bulkCloseProbe(jira, ' help-61 ', noSleep);
    expect(calls).toEqual(['isAdmin', 'available:HELP-61', 'submit:HELP-61:31', 'progress:10000', 'progress:10000']);
    expect(r.ok).toBe(true);
    expect(r.worked).toBe(1);
    expect(r.message).toContain('POST bulk/issues/transition (transition 31): HTTP 201');
  });
  it('reports the per-issue refusal verbatim', async () => {
    const failed = { status: 'COMPLETE', processedAccessibleIssues: [], invalidOrInaccessibleIssueCount: 0, failedAccessibleIssues: { '10061': ['Needs review: Kestrel is not yet trusted for Hardware.'] } };
    const { jira } = fake({ progress: [res(200, failed)] });
    const r = await bulkCloseProbe(jira, 'HELP-61', noSleep);
    expect(r.ok).toBe(false);
    expect(r.refused).toEqual([{ issue: '10061', reason: 'Needs review: Kestrel is not yet trusted for Hardware.' }]);
    expect(r.message).toContain('Needs review: Kestrel is not yet trusted for Hardware.');
  });
  it('polls a bounded number of times and says so when the task is still running', async () => {
    const { jira, calls } = fake({ progress: [res(200, { status: 'RUNNING' })] });
    const r = await bulkCloseProbe(jira, 'HELP-61', { ...noSleep, maxPolls: 3 });
    expect(calls.filter((c) => c.startsWith('progress'))).toHaveLength(3);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('had not finished after 3 check(s)');
  });
  it('reports an HTTP error from the submit verbatim and does not poll', async () => {
    const body = '{"errors":[{"message":"You do not have the global bulk change permission"}]}';
    const { jira, calls } = fake({ submit: res(403, body) });
    const r = await bulkCloseProbe(jira, 'HELP-61', noSleep);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('HTTP 403');
    expect(r.message).toContain(body);
    expect(calls.some((c) => c.startsWith('progress'))).toBe(false);
  });
  it('reports when no Done transition is available in bulk and does not submit', async () => {
    const { jira, calls } = fake({ available: res(200, { availableTransitions: [] }) });
    const r = await bulkCloseProbe(jira, 'HELP-61', noSleep);
    expect(r.ok).toBe(false);
    expect(calls.some((c) => c.startsWith('submit'))).toBe(false);
  });
});
