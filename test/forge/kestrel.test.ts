import { describe, expect, it } from 'vitest';
import { retryQueue, startWork, tryClose, type KestrelJira } from '../../kestrel/src/actions';

function fake(refuseAssign = '', unheld: string[] = []) {
  const log: string[] = [];
  const jira: KestrelJira = {
    async searchKeys(jql) {
      if (jql.includes('labels in')) return unheld;
      if (jql.includes('EA-KESTREL-WIP')) return ['HELP-43'];
      if (jql.includes('Ready for review')) return ['HELP-1', 'HELP-35', 'HELP-42'];
      return ['HELP-1', 'HELP-35', 'HELP-42'];
    },
    async getTransitions() {
      return [
        { id: '21', toName: 'In progress' },
        { id: '22', toName: 'Ready for review' },
        { id: '31', toName: 'Done' },
      ];
    },
    async selfId() {
      return 'acct-kestrel-self';
    },
    async readTicket() {
      return { assigneeId: null, labels: ['EA-SAMPLE', 'EA-KESTREL'] };
    },
    async assignToSelf(key) {
      log.push(`${key}:mine`);
      return key === refuseAssign ? { ok: false, message: 'cannot be assigned' } : { ok: true, message: '' };
    },
    async transition(key, id) {
      log.push(`${key}:${id}`);
      if (id === '31' && (key === 'HELP-35' || key === 'HELP-42')) return { ok: false, message: key === 'HELP-35' ? 'Spot check: a reviewer checks this one.' : 'Needs review: Kestrel is not yet trusted for Hardware.' };
      return { ok: true, message: '' };
    },
  };
  return { jira, log };
}

describe('Kestrel (SCRIPTED ACTOR)', () => {
  it('Start work moves the queue to In progress then Ready for review, and HELP-43 only to In progress', async () => {
    const { jira, log } = fake();
    const r = await startWork(jira);
    expect(r.worked).toBe(4);
    expect(log).toContain('HELP-1:21');
    expect(log).toContain('HELP-1:22');
    expect(log).toContain('HELP-43:21');
    expect(log).not.toContain('HELP-43:22');
  });
  it('takes a ticket before it moves it, and does not move one it could not take', async () => {
    const { jira, log } = fake('HELP-35');
    const r = await startWork(jira);
    expect(log.indexOf('HELP-1:mine')).toBeLessThan(log.indexOf('HELP-1:21'));
    expect(log).not.toContain('HELP-35:21');
    expect(r.refused).toEqual([{ issue: 'HELP-35', reason: 'cannot be assigned' }]);
  });
  it('a ticket it already moved but nobody holds is only assigned, never moved again', async () => {
    const { jira, log } = fake('', ['HELP-1', 'HELP-9']);
    await startWork(jira);
    expect(log.filter((l) => l.startsWith('HELP-9'))).toEqual(['HELP-9:mine']);
    expect(log.filter((l) => l === 'HELP-1:mine')).toHaveLength(1);
  });
  it('never selects a ticket that is assigned to a person', async () => {
    const { jira } = fake();
    const seen: string[] = [];
    const search = jira.searchKeys;
    jira.searchKeys = async (jql) => {
      seen.push(jql);
      return search(jql);
    };
    await startWork(jira);
    expect(seen).toHaveLength(3);
    for (const jql of seen) expect(jql).toMatch(/assignee is EMPTY/);
  });
  it('Try to close returns the validator text when refused', async () => {
    const { jira } = fake();
    const r = await tryClose(jira, 'HELP-35');
    expect(r.ok).toBe(false);
    expect(r.message).toBe('Spot check: a reviewer checks this one.');
  });
  it('Retry my queue closes what passes and reports what was refused', async () => {
    const { jira } = fake();
    const r = await retryQueue(jira);
    expect(r.worked).toBe(1);
    expect(r.refused.map((x) => x.issue)).toEqual(['HELP-35', 'HELP-42']);
  });
});
