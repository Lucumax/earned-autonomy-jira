// Amendment A6 rows B1, B3 and B4 for the two read-only tools (src/forge/tools.ts), over the in-memory storage double.
// B2 (zero writes through the real adapters) is in toolsNoWrites.test.ts.

import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE, explain, texts } from '../../src/engine';
import { readLatestDecision, readRecord, type Browse } from '../../src/forge/readonly';
import {
  ASK_KEY_LINE,
  ASK_TYPE_LINE,
  CANNOT_SEE_LINE,
  FAILURE_LINE,
  NO_CALLER_LINE,
  PEOPLE_LINE,
  REFUSAL_TAIL,
  callerOf,
  noRefusalLine,
  runWhoCanClose,
  runWhyRefused,
  type ToolDeps,
} from '../../src/forge/tools';
import { K } from '../../src/forge/store';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv, type Env } from './helpers';

/** The server-side principal the Forge function context carries (A13.3). */
const PRINCIPAL = { principal: { accountId: MAYA } };
const who = (d: ToolDeps, p: unknown, second: unknown = PRINCIPAL) => runWhoCanClose(d, p, second);
const whyOf = (d: ToolDeps, p: unknown, second: unknown = PRINCIPAL) => runWhyRefused(d, p, second);

/** A caller-scoped Browse double: who the session is and what this caller may open. It records every check. */
class FakeBrowse implements Browse {
  calls: string[] = [];
  constructor(public projects: string[] = ['HELP'], public issues: string[] = [], public session: string | null = MAYA) {}
  async myself() {
    this.calls.push('myself');
    return this.session;
  }
  async project(key: string) {
    this.calls.push(`project ${key}`);
    return this.projects.includes(key);
  }
  async issue(key: string) {
    this.calls.push(`issue ${key}`);
    return this.issues.includes(key) ? key : null;
  }
}

const CTX = { context: { accountId: MAYA } };
const ask = (type: string) => ({ ...CTX, requestType: type });
const why = (key: string) => ({ ...CTX, issueKey: key });
const deps = (env: Env, browse: Browse): ToolDeps => ({ kv: env.kv, browse, now: () => env.clock.t });

async function fixture(extra: (b: EventBuilder) => void = () => undefined, cfg = demoStoredConfig()): Promise<Env> {
  const env = await makeEnv(cfg);
  const b = new EventBuilder(T0 + 60_000, 'DEMO', 'tl');
  extra(b);
  await loadEvents(env, [...earnedEvents(), ...b.events]);
  return env;
}
const lostTrust = (b: EventBuilder) => b.reopen('HELP-1', PEOPLE.lin);

/** The engine's own lines for one request type, straight from explain(), for string equality. */
async function engineLines(env: Env, typeName: string): Promise<string[]> {
  const { state, cfg } = await env.store.readState(env.clock.t);
  return explain(state, cfg.names, 'UTC').filter((l) => l.includes(`, ${typeName}:`));
}

describe('B1: each tool returns the engine text', () => {
  it('who-can-close: every roster agent line equals explain() for that type, then the fixed line', async () => {
    const env = await fixture();
    for (const [asked, type] of [['VPN', 'VPN'], ['vpn', 'VPN'], ['Hardware', 'Hardware'], [' software ', 'Software']] as const) {
      const out = await who(deps(env, new FakeBrowse()), ask(asked));
      expect(out.split('\n'), asked).toEqual([...(await engineLines(env, type)), PEOPLE_LINE]);
    }
    const vpn = await who(deps(env, new FakeBrowse()), ask('VPN'));
    expect(vpn).toContain('Kestrel, VPN: Trusted since');
    expect(vpn).toContain('by Maya');
  });

  it('who-can-close: a lost-trust line, a new-version line and a paused line come from the engine too', async () => {
    const lost = await fixture(lostTrust);
    const out = await who(deps(lost, new FakeBrowse(['HELP'], ['HELP-1'])), ask('VPN'));
    expect(out).toContain('Needs review again: HELP-1 was reopened by its requester');
    expect(out.split('\n')).toEqual([...(await engineLines(lost, 'VPN')), PEOPLE_LINE]);

    const paused = await fixture((b) => b.pause(MAYA));
    const p = await who(deps(paused, new FakeBrowse()), ask('VPN'));
    expect(p.split('\n')).toEqual([...(await engineLines(paused, 'VPN')), PEOPLE_LINE]);
    expect(p).toContain('Kestrel, VPN: Paused. A granter paused autonomy.');

    const declared = await fixture((b) => b.declare(KESTREL, 'Model A v4', PEOPLE.nora));
    const d = await who(deps(declared, new FakeBrowse()), ask('VPN'));
    expect(d.split('\n')).toEqual([...(await engineLines(declared, 'VPN')), PEOPLE_LINE]);
  });

  it('who-can-close: an unknown type names the known types; an empty roster says so', async () => {
    const env = await fixture();
    expect(await who(deps(env, new FakeBrowse()), ask('Printer'))).toBe('I do not know that request type. Known types: VPN, Hardware, Software.');
    expect(await who(deps(env, new FakeBrowse()), { ...CTX })).toBe(ASK_TYPE_LINE);
    expect(await who(deps(env, new FakeBrowse()), ask('x'.repeat(200)))).toBe(ASK_TYPE_LINE);
    const none = await makeEnv(demoStoredConfig({ roster: [], scriptedActors: [] }));
    await none.store.rebuild(none.clock.t);
    expect(await who(deps(none, new FakeBrowse()), ask('VPN'))).toBe('No agents are on the roster yet.');
  });

  it('why-refused: the saved refusal text, the closer name and the time; a pass or no row gives the fixed line', async () => {
    const env = await fixture(lostTrust);
    const text = texts.lostTrustText('HELP-41', 'REOPEN', T0 + 60_000, 'UTC');
    await env.store.putDecision({ issue: 'HELP-41', closer: KESTREL, pass: false, code: 'LOST_TRUST:HELP-41', text, decisionRow: 7, at: T0 + 90_000 });
    const out = await whyOf(deps(env, new FakeBrowse(['HELP'], ['HELP-41'])), why('help-41'));
    expect(out).toBe(`On 2026-12-07 at 8:51 AM UTC, Kestrel's close of HELP-41 was refused: ${text} ${REFUSAL_TAIL}`);

    await env.store.putDecision({ issue: 'HELP-41', closer: KESTREL, pass: true, code: 'TRUSTED', text: 'Trusted close', decisionRow: 5, at: T0 + 120_000 });
    expect(await whyOf(deps(env, new FakeBrowse(['HELP'], ['HELP-41'])), why('HELP-41'))).toBe(noRefusalLine('HELP-41'));
    expect(await whyOf(deps(env, new FakeBrowse(['HELP'], ['HELP-77'])), why('HELP-77'))).toBe('No refusal is available in the latest saved decision for HELP-77.');
  });

  it('why-refused: a key that is not a key is asked again', async () => {
    const env = await fixture();
    for (const bad of ['', 'help', '41', 'HELP-41; DROP', 'a'.repeat(100)]) expect(await whyOf(deps(env, new FakeBrowse()), why(bad)), bad).toBe(ASK_KEY_LINE);
  });
});

describe('B3: the caller, the browse check and the failure line', () => {
  it('callerOf takes only the Forge context; an account ID among the inputs is never read', () => {
    // A13.3: the principal in the Forge function context, never payload.context alone; a differing context ID refuses.
    expect(callerOf({}, { principal: { accountId: 'a2' } })).toBe('a2');
    expect(callerOf({ context: { accountId: 'a3' } }, { principal: { accountId: 'a3' } })).toBe('a3');
    expect(callerOf({ context: { accountId: 'a1' } }, undefined)).toBeNull();
    expect(callerOf({ context: { accountId: 'a1' } }, {})).toBeNull();
    expect(callerOf({ accountId: 'evil', requestType: 'VPN', principal: { accountId: 'evil' } }, {})).toBeNull();
    expect(callerOf({ context: { accountId: 'a1' } }, { accountId: 'a1' })).toBeNull();
    expect(callerOf({ accountId: 'evil' }, { principal: { accountId: 'a1' } })).toBe('a1');
    expect(callerOf({ context: { accountId: 'a1' } }, { principal: { accountId: 'a2' } })).toBeNull();
    for (const bad of [null, undefined, 'x', 7, {}, { principal: {} }, { principal: { accountId: '' } }, { principal: { accountId: 5 } }, { principal: { accountId: 'a'.repeat(200) } }]) expect(callerOf({}, bad), JSON.stringify(bad)).toBeNull();
  });

  it('no verified account ID is a refusal on both tools, and nothing is read or checked', async () => {
    const env = await fixture();
    // payload.context alone is never enough (A13.3), nor an ID among the inputs, nor a context ID that differs from the principal.
    const cases: Array<[unknown, unknown]> = [
      [{ requestType: 'VPN', issueKey: 'HELP-41' }, {}],
      [{ ...CTX, requestType: 'VPN', issueKey: 'HELP-41' }, null],
      [{ ...CTX, requestType: 'VPN', issueKey: 'HELP-41' }, {}],
      [{ requestType: 'VPN', issueKey: 'HELP-41', accountId: MAYA, principal: { accountId: MAYA } }, {}],
      [{ ...CTX, requestType: 'VPN', issueKey: 'HELP-41' }, { principal: { accountId: PEOPLE.leo } }],
    ];
    for (const [p, second] of cases) {
      const browse = new FakeBrowse(['HELP'], ['HELP-41']);
      expect(await who(deps(env, browse), p, second)).toBe(NO_CALLER_LINE);
      expect(await whyOf(deps(env, browse), p, second)).toBe(NO_CALLER_LINE);
      expect(browse.calls).toEqual([]);
    }
  });

  it('no browse on the governed project gives the one refusal line, with nothing else', async () => {
    const env = await fixture();
    const browse = new FakeBrowse([], []);
    expect(await who(deps(env, browse), ask('VPN'))).toBe(CANNOT_SEE_LINE);
    expect(browse.calls).toEqual(['myself', 'project HELP']);
  });

  it('no browse on the ticket gives the one refusal line, before the record is read', async () => {
    const env = await fixture();
    await env.store.putDecision({ issue: 'HELP-41', closer: KESTREL, pass: false, code: 'NEEDS_REVIEW', text: 'Needs review: Kestrel is not yet trusted for VPN.', decisionRow: 7, at: T0 });
    let reads = 0;
    const counting = { ...env.kv, get: async (k: string) => (reads++, env.kv.get(k)), getHead: async () => (reads++, env.kv.getHead()), list: async (p: string) => (reads++, env.kv.list(p)), getSecret: async (k: string) => (reads++, env.kv.getSecret(k)) } as unknown as ToolDeps['kv'];
    const out = await whyOf({ kv: counting, browse: new FakeBrowse(['HELP'], []), now: () => env.clock.t }, why('HELP-41'));
    expect(out).toBe(CANNOT_SEE_LINE);
    expect(reads).toBe(0);
    const throwing: Browse = { myself: async () => MAYA, project: async () => { throw new Error('no session'); }, issue: async () => { throw new Error('no session'); } };
    expect(await whyOf(deps(env, throwing), why('HELP-41'))).toBe(CANNOT_SEE_LINE);
  });

  it('stale, partial or unfinished state gives the failure line and nothing else', async () => {
    const stale = await fixture();
    const evKey = stale.kv.keys('ev#')[0] as string;
    stale.kv.hiddenFromList.add(evKey); // the listing has not caught up: it does not hash to the head's digest
    const open = new FakeBrowse(['HELP'], ['HELP-41']);
    expect(await who(deps(stale, open), ask('VPN'))).toBe(FAILURE_LINE);
    expect(await whyOf(deps(stale, open), why('HELP-41'))).toBe(FAILURE_LINE);

    const partial = await fixture();
    partial.kv.list = async () => { throw new Error('page 2 failed'); };
    expect(await who(deps(partial, open), ask('VPN'))).toBe(FAILURE_LINE);

    const down = await fixture();
    down.kv.failReads = true;
    expect(await whyOf(deps(down, open), why('HELP-41'))).toBe(FAILURE_LINE);

    for (const wipe of ['head', 'secret', 'gate', 'cfg'] as const) {
      const e = await fixture();
      if (wipe === 'head') e.kv.head = undefined;
      if (wipe === 'secret') e.kv.secrets.clear();
      if (wipe === 'gate') e.kv.data.delete(K.gate);
      if (wipe === 'cfg') e.kv.data.delete(K.cfg);
      expect(await who(deps(e, open), ask('VPN')), wipe).toBe(FAILURE_LINE);
    }
    const fresh = await makeEnv();
    expect(await who(deps(fresh, open), ask('VPN'))).toBe(FAILURE_LINE);
  });

  it('a stored listing the head cannot vouch for is rejected, and a head with no digest is never trusted (a count cannot tell equal-size listings apart)', async () => {
    const env = await fixture();
    expect((await readRecord(env.kv, env.clock.t, { lagMs: 0 })).state.roster.length).toBeGreaterThan(0);
    env.kv.head = { ...(env.kv.head as NonNullable<typeof env.kv.head>), count: (env.kv.head as { count: number }).count + 1 };
    await expect(readRecord(env.kv, env.clock.t, { lagMs: 0 })).rejects.toThrow();
    const old = await fixture();
    old.kv.head = { seq: old.kv.head!.seq, version: old.kv.head!.version, count: old.kv.head!.count };
    await expect(readRecord(old.kv, old.clock.t, { lagMs: 0 })).rejects.toThrow();
    expect(await readLatestDecision(old.kv, 'HELP-1')).toBeNull();
  });
});

describe('B4: the reference leak', () => {
  const REOPENED = 'Needs review again: HELP-1 was reopened by its requester at';

  it('who-can-close: a caller who cannot browse HELP-1 gets the answer without it; one who can sees it', async () => {
    const env = await fixture(lostTrust);
    const blind = new FakeBrowse(['HELP'], ['HELP-41']);
    const out = await who(deps(env, blind), ask('VPN'));
    expect(out).toContain('Needs review again: another ticket was reopened by its requester at');
    expect(out).not.toMatch(/HELP-1\b/);
    expect(blind.calls).toContain('issue HELP-1');
    const sighted = await who(deps(env, new FakeBrowse(['HELP'], ['HELP-1'])), ask('VPN'));
    expect(sighted).toContain(REOPENED);
  });

  it('why-refused: X (visible) names Y in a loss reason, the answer drops Y, and a direct ask for Y is denied', async () => {
    const env = await fixture(lostTrust);
    const text = texts.lostTrustText('HELP-1', 'REOPEN', T0 + 60_000, 'UTC');
    await env.store.putDecision({ issue: 'HELP-41', closer: KESTREL, pass: false, code: 'LOST_TRUST:HELP-1', text, decisionRow: 7, at: T0 + 90_000 });
    await env.store.putDecision({ issue: 'HELP-1', closer: KESTREL, pass: false, code: 'NEEDS_REVIEW', text: 'Needs review: Kestrel is not yet trusted for VPN.', decisionRow: 7, at: T0 + 90_000 });
    const callerCanSeeXOnly = new FakeBrowse(['HELP'], ['HELP-41']);
    const x = await whyOf(deps(env, callerCanSeeXOnly), why('HELP-41'));
    expect(x).toBe(`On 2026-12-07 at 8:51 AM UTC, Kestrel's close of HELP-41 was refused: Needs review again: another ticket was reopened by its requester at 8:51 AM UTC. ${REFUSAL_TAIL}`);
    expect(x).not.toMatch(/HELP-1\b/);
    const y = await whyOf(deps(env, callerCanSeeXOnly), why('HELP-1'));
    expect(y).toBe(CANNOT_SEE_LINE);
    expect(y).not.toContain('Kestrel');
    // The same text for a caller who can browse Y keeps the key.
    expect(await whyOf(deps(env, new FakeBrowse(['HELP'], ['HELP-41', 'HELP-1'])), why('HELP-41'))).toContain('HELP-1 was reopened');
  });

  it('a reference check that throws or answers no is treated as no access', async () => {
    const env = await fixture(lostTrust);
    const flaky: Browse = { myself: async () => MAYA, project: async () => true, issue: async () => { throw new Error('boom'); } };
    const out = await who(deps(env, flaky), ask('VPN'));
    expect(out).not.toMatch(/HELP-1\b/);
    expect(out).toContain('another ticket');
  });

  it('account IDs never appear: an unknown granter reads "a person", a known ID in saved text reads its saved name, an ID-shaped string reads "a person"', async () => {
    const env = await fixture(undefined, demoStoredConfig({ names: { [KESTREL]: 'Kestrel', [PEOPLE.leo]: 'Leo' } }));
    const trusted = await who(deps(env, new FakeBrowse()), ask('VPN'));
    expect(trusted).toContain('Trusted since');
    expect(trusted).toContain('by a person');
    expect(trusted).not.toContain(MAYA);
    const hex = '5b10ac8d82e05b22cc7d4ef5';
    const uuid = '712020:0f2b4c8e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
    const text = `Needs review: ${KESTREL} is not yet trusted for VPN. Raised by ${hex}, then ${uuid}, then ${PEOPLE.leo}.`;
    await env.store.putDecision({ issue: 'HELP-41', closer: PEOPLE.leo, pass: false, code: 'NEEDS_REVIEW', text, decisionRow: 7, at: T0 + 1_000 });
    const out = await whyOf(deps(env, new FakeBrowse(['HELP'], ['HELP-41'])), why('HELP-41'));
    for (const id of [KESTREL, hex, uuid, PEOPLE.leo, MAYA]) expect(out, id).not.toContain(id);
    expect(out).toContain('Needs review: Kestrel is not yet trusted for VPN. Raised by a person, then a person, then Leo.');
    expect(out).toContain("Leo's close of HELP-41 was refused");
  });

  it('boundary 7: neither tool returns the install key, a 64-character digest or a spot-check ticket list', async () => {
    const env = await fixture(lostTrust);
    const key = env.kv.secrets.get('installKey') as string;
    expect(key.length).toBeGreaterThan(10);
    const open = new FakeBrowse(['HELP'], ['HELP-41', 'HELP-1', 'HELP-35']);
    for (const t of ['VPN', 'Hardware', 'Software']) {
      const out = await who(deps(env, open), ask(t));
      expect(out).not.toContain(key);
      expect(out).not.toMatch(/[0-9a-f]{40,}/);
      expect(out).not.toContain('HELP-35');
    }
    await env.store.putDecision({ issue: 'HELP-35', closer: KESTREL, pass: false, code: 'NEEDS_REVIEW', text: 'Needs review: Kestrel is not yet trusted for VPN.', decisionRow: 7, at: T0 });
    const out = await whyOf(deps(env, open), why('HELP-35'));
    expect(out).not.toContain(key);
    expect(out).not.toMatch(/spot/i);
  });
});
