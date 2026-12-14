// A13.3: the real caller-scoped adapter (forgeBrowse) over an instrumented Forge API. Every non-200 and every throw is "no".

import { beforeEach, describe, expect, it, vi } from 'vitest';

const fx = vi.hoisted(() => ({
  /** path (no query) -> what Jira answers. A function throws or answers. */
  answers: new Map<string, { status: number; body?: unknown } | 'throw'>(),
  paths: [] as string[],
}));

vi.mock('@forge/api', () => {
  const route = (s: TemplateStringsArray, ...v: unknown[]) => s.reduce((a, x, i) => a + x + (i < v.length ? String(v[i]) : ''), '');
  const requestJira = async (path: string) => {
    fx.paths.push(path);
    const a = fx.answers.get(path.split('?')[0] as string);
    if (a === 'throw') throw new Error('network');
    if (!a) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: a.status === 200, status: a.status, json: async () => a.body ?? {} };
  };
  return { route, default: { asUser: () => ({ requestJira }), asApp: () => { fx.paths.push('APP CALL'); throw new Error('no app-level call'); } } };
});

import { PEOPLE, texts } from '../../src/engine';
import { forgeBrowse } from '../../src/forge/readonly';
import { CANNOT_SEE_LINE, NO_CALLER_LINE, runWhoCanClose, runWhyRefused } from '../../src/forge/tools';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv, type Env } from './helpers';

const principal = { principal: { accountId: MAYA } };
const BAD = [401, 403, 404, 429, 500, 502, 503] as const;
const ok = (key: string) => ({ status: 200, body: { key, id: '1' } });
const open = () => {
  fx.answers = new Map<string, { status: number; body?: unknown } | 'throw'>([
    ['/rest/api/3/myself', { status: 200, body: { accountId: MAYA } }],
    ['/rest/api/3/project/HELP', ok('HELP')],
    ['/rest/api/3/issue/HELP-41', ok('HELP-41')],
    ['/rest/api/3/issue/HELP-1', ok('HELP-1')],
  ]);
  fx.paths.length = 0;
};

let env: Env;
beforeEach(async () => {
  open();
  env = await makeEnv(demoStoredConfig());
  await loadEvents(env, earnedEvents());
  await env.store.putDecision({ issue: 'HELP-41', closer: KESTREL, pass: false, code: 'X', text: texts.lostTrustText('HELP-1', 'REOPEN', T0, 'UTC'), decisionRow: 7, at: T0 });
});
const deps = () => ({ kv: env.kv, browse: forgeBrowse(), now: () => env.clock.t });
const who = () => runWhoCanClose(deps(), { requestType: 'VPN' }, principal);
const whyHelp41 = () => runWhyRefused(deps(), { issueKey: 'HELP-41' }, principal);

describe('A13.3 over the real adapter', () => {
  it('the control: everything 200 answers, and the first request is `myself`', async () => {
    expect(await who()).toContain('Kestrel, VPN');
    expect(fx.paths[0]).toBe('/rest/api/3/myself');
    expect(await whyHelp41()).toContain('HELP-1 was reopened');
  });

  it('every non-200 and every throw on `myself` is a refusal, for both tools', async () => {
    for (const status of BAD) {
      fx.answers.set('/rest/api/3/myself', { status, body: { accountId: MAYA } });
      expect(await who(), String(status)).toBe(NO_CALLER_LINE);
      expect(await whyHelp41(), String(status)).toBe(NO_CALLER_LINE);
    }
    fx.answers.set('/rest/api/3/myself', 'throw');
    expect(await who()).toBe(NO_CALLER_LINE);
    expect(await whyHelp41()).toBe(NO_CALLER_LINE);
    fx.answers.set('/rest/api/3/myself', { status: 200, body: { accountId: PEOPLE.leo } });
    expect(await who()).toBe(NO_CALLER_LINE);
    fx.answers.set('/rest/api/3/myself', { status: 200, body: {} });
    expect(await whyHelp41()).toBe(NO_CALLER_LINE);
  });

  it('every non-200 and every throw on the project or the ticket denies the primary request', async () => {
    for (const status of BAD) {
      open();
      fx.answers.set('/rest/api/3/project/HELP', { status, body: ok('HELP').body });
      expect(await who(), `project ${status}`).toBe(CANNOT_SEE_LINE);
      open();
      fx.answers.set('/rest/api/3/issue/HELP-41', { status, body: ok('HELP-41').body });
      expect(await whyHelp41(), `issue ${status}`).toBe(CANNOT_SEE_LINE);
    }
    open();
    fx.answers.set('/rest/api/3/project/HELP', 'throw');
    expect(await who()).toBe(CANNOT_SEE_LINE);
    open();
    fx.answers.set('/rest/api/3/issue/HELP-41', 'throw');
    expect(await whyHelp41()).toBe(CANNOT_SEE_LINE);
  });

  it('a moved issue (Jira answers under another key) is the can\'t-see line', async () => {
    fx.answers.set('/rest/api/3/issue/HELP-41', ok('OPS-3'));
    expect(await whyHelp41()).toBe(CANNOT_SEE_LINE);
  });

  it('every non-200 and every throw on a secondary key redacts that key and nothing else', async () => {
    for (const status of BAD) {
      open();
      fx.answers.set('/rest/api/3/issue/HELP-1', { status, body: ok('HELP-1').body });
      const out = await whyHelp41();
      expect(out, String(status)).toContain('another ticket was reopened');
      expect(out, String(status)).not.toContain('HELP-1 ');
      expect(out, String(status)).toContain("Kestrel's close of HELP-41 was refused");
    }
    open();
    fx.answers.set('/rest/api/3/issue/HELP-1', 'throw');
    expect(await whyHelp41()).toContain('another ticket');
    open();
    fx.answers.set('/rest/api/3/issue/HELP-1', ok('HELP-2')); // moved
    expect(await whyHelp41()).toContain('another ticket');
  });

  it('only GET requests to the three read paths are made, always as the user', async () => {
    await who();
    await whyHelp41();
    for (const p of fx.paths) expect(p).toMatch(/^\/rest\/api\/3\/(myself|project\/HELP|issue\/HELP-\d+\?fields=status)$/);
  });
});
