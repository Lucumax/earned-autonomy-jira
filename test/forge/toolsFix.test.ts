// Fix round T1-FIX (amendment A13): one test group per ruling. Each ruling's test fails against the code the first review looked at.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE, cellKey, issueIdOf, spotCheckFor, texts, type CellState, type State } from '../../src/engine';
import { presetFor } from '../../src/forge/config';
import { liveSnapshot } from '../../src/forge/snapshot';
import { K } from '../../src/forge/store';
import { readRecord, type Browse, type ReadKv } from '../../src/forge/readonly';
import { ASK_KEY_LINE, ASK_TYPE_LINE, CANNOT_SEE_LINE, FAILURE_LINE, NO_CALLER_LINE, PEOPLE_LINE, REFUSAL_TAIL, clean, noRefusalLine, runWhoCanClose, runWhyRefused, type ToolDeps } from '../../src/forge/tools';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv, type Env } from './helpers';

const root = join(__dirname, '..', '..');
const PRINCIPAL = { principal: { accountId: MAYA } };
const ask = (type: string) => ({ context: { accountId: MAYA }, requestType: type });
const why = (key: string) => ({ context: { accountId: MAYA }, issueKey: key });
const who = (d: ToolDeps, p: unknown, second: unknown = PRINCIPAL) => runWhoCanClose(d, p, second);
const whyOf = (d: ToolDeps, p: unknown, second: unknown = PRINCIPAL) => runWhyRefused(d, p, second);

class FakeBrowse implements Browse {
  calls: string[] = [];
  constructor(public projects: string[] = ['HELP'], public issues: string[] = [], public session: string | null = MAYA, public moved: Record<string, string> = {}) {}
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
    return this.issues.includes(key) ? (this.moved[key] ?? key) : null;
  }
}
const deps = (env: Env, browse: Browse, kv: ReadKv = env.kv): ToolDeps => ({ kv, browse, now: () => env.clock.t });

async function fixture(cfg = demoStoredConfig(), more: (b: EventBuilder) => void = () => undefined): Promise<Env> {
  const env = await makeEnv(cfg);
  const b = new EventBuilder(T0 + 60_000, 'DEMO', 'fx');
  more(b);
  await loadEvents(env, [...earnedEvents(), ...b.events]);
  return env;
}

/** A kv that counts every read, by kind. */
function counting(env: Env) {
  const reads = { get: 0, list: 0, head: 0, secret: 0 };
  const kv: ReadKv = {
    get: async (k) => (reads.get++, env.kv.get(k)),
    list: async (p) => (reads.list++, env.kv.list(p)),
    getHead: async () => (reads.head++, env.kv.getHead()),
    getSecret: async (k) => (reads.secret++, env.kv.getSecret(k)),
  } as ReadKv;
  return { kv, reads };
}

describe('A13.1: spot checks stay hidden until the agent has tried; saved outcomes are returned like any other', () => {
  it('a ticket with no saved agent decision answers the same fixed line whether or not it was drawn as a spot check (Standard, real HMAC)', async () => {
    const env = await makeEnv(demoStoredConfig({ presetName: 'Standard' }));
    const key = (await env.store.installKey()) as string;
    const preset = presetFor(demoStoredConfig({ presetName: 'Standard' }));
    const drawn: string[] = [];
    const plain: string[] = [];
    for (let n = 100; drawn.length < 2 || plain.length < 2; n++) {
      const k = `HELP-${n}`;
      (spotCheckFor(preset, key, k, issueIdOf(k)).spotCheck ? drawn : plain).push(k);
    }
    const b = new EventBuilder(T0, 'LIVE', 'sp');
    for (const k of [...drawn.slice(0, 2), ...plain.slice(0, 2)]) b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
    await loadEvents(env, b.events);
    const open = new FakeBrowse(['HELP'], [...drawn, ...plain]);
    const answers = new Set<string>();
    for (const k of [...drawn.slice(0, 2), ...plain.slice(0, 2)]) answers.add((await whyOf(deps(env, open), why(k))).replace(k, 'KEY'));
    expect([...answers]).toEqual([noRefusalLine('KEY')]);
    const lines = await who(deps(env, open), ask('VPN'));
    expect(lines).not.toMatch(/HELP-\d/);
    expect(lines).not.toContain(key);
  });

  it('a saved spot-check refusal is returned like any other refusal (A13.1 overrules the suppression the review asked for)', async () => {
    const env = await fixture();
    await env.store.putDecision({ issue: 'HELP-35', closer: KESTREL, pass: false, code: 'SPOT_CHECK', text: texts.SPOT_CHECK_TEXT, decisionRow: 6, at: T0 + 90_000 });
    const out = await whyOf(deps(env, new FakeBrowse(['HELP'], ['HELP-35'])), why('HELP-35'));
    expect(out).toBe(`On 2026-12-07 at 8:51 AM UTC, Kestrel's close of HELP-35 was refused: ${texts.SPOT_CHECK_TEXT} ${REFUSAL_TAIL}`);
  });

  it('tools.ts never names the install key, a draw or a spot flag; readonly.ts reads the key once, into the fold, and returns it nowhere', () => {
    const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').split(/\r?\n/).map((l) => l.replace(/(^|\s)\/\/.*$/, '')).join('\n');
    const tools = strip(readFileSync(join(root, 'src', 'forge', 'tools.ts'), 'utf8'));
    expect(tools).not.toMatch(/installKey|getSecret|spotCheck|spotByte|spotCheckFor|hmac|SPOT_CHECK/i);
    const ro = strip(readFileSync(join(root, 'src', 'forge', 'readonly.ts'), 'utf8'));
    expect(ro.match(/K\.installKey/g)).toHaveLength(1); // the one read
    expect(ro).not.toMatch(/spotCheck|spotByte|hmac/i);
    expect(ro).toMatch(/engineConfig\(cfg, key\)/);
    expect(ro).not.toMatch(/return\s*\{\s*(state|cfg)[^}]*\bkey\b/);
  });
});

describe('A13.3 and A13.4: the caller, and the order of checks', () => {
  it('an asUser() session that is another account, or none, refuses before anything else is read', async () => {
    const env = await fixture();
    for (const session of [PEOPLE.leo, null]) {
      const browse = new FakeBrowse(['HELP'], ['HELP-41'], session);
      const c = counting(env);
      expect(await who(deps(env, browse, c.kv), ask('VPN'))).toBe(NO_CALLER_LINE);
      expect(await whyOf(deps(env, browse, c.kv), why('HELP-41'))).toBe(NO_CALLER_LINE);
      expect(browse.calls).toEqual(['myself', 'myself']);
      expect(c.reads).toEqual({ get: 0, list: 0, head: 0, secret: 0 });
    }
  });

  it('the first Jira call is `myself`, and a caller who cannot browse is refused before the log, the head or the key are read', async () => {
    const env = await fixture();
    const blind = new FakeBrowse([], []);
    const c1 = counting(env);
    expect(await who(deps(env, blind, c1.kv), ask('VPN'))).toBe(CANNOT_SEE_LINE);
    expect(blind.calls).toEqual(['myself', 'project HELP']);
    expect(c1.reads.list).toBe(0);
    expect(c1.reads.head).toBe(0);
    expect(c1.reads.secret).toBe(0);
    const c2 = counting(env);
    expect(await whyOf(deps(env, blind, c2.kv), why('HELP-41'))).toBe(CANNOT_SEE_LINE);
    expect(blind.calls.slice(2)).toEqual(['myself', 'issue HELP-41']);
    expect(c2.reads).toEqual({ get: 0, list: 0, head: 0, secret: 0 });
  });

  it('a record failure is not shown to a caller who cannot browse (who-can-close)', async () => {
    const env = await fixture();
    env.kv.head = undefined; // an unreadable record
    expect(await who(deps(env, new FakeBrowse([], [])), ask('VPN'))).toBe(CANNOT_SEE_LINE);
    expect(await who(deps(env, new FakeBrowse(['HELP'], [])), ask('VPN'))).toBe(FAILURE_LINE);
  });

  it('why-refused answers only when Jira returns the very key that was asked for (a moved issue is the can\'t-see line)', async () => {
    const env = await fixture();
    await env.store.putDecision({ issue: 'HELP-41', closer: KESTREL, pass: false, code: 'NEEDS_REVIEW', text: 'Needs review: Kestrel is not yet trusted for VPN.', decisionRow: 7, at: T0 });
    const moved = new FakeBrowse(['HELP'], ['HELP-41'], MAYA, { 'HELP-41': 'OPS-9' });
    expect(await whyOf(deps(env, moved), why('HELP-41'))).toBe(CANNOT_SEE_LINE);
    expect(await whyOf(deps(env, new FakeBrowse(['HELP'], ['HELP-41'])), why('HELP-41'))).toContain("Kestrel's close of HELP-41 was refused");
  });
});

describe('A13.5: references by provenance', () => {
  it('lowercase keys and emails in saved text, the closer\'s raw ID, and a name that is an email are all removed', async () => {
    const closer = 'acct-raw-closer-77';
    const env = await fixture(demoStoredConfig({ names: { ...demoStoredConfig().names, [PEOPLE.lin]: 'lin@corp.example' } }));
    const text = `Needs review: ${closer} may not close help-9 or Help-10; ask boss@corp.example, lin@corp.example or ${PEOPLE.lin}. See HELP-41.`;
    await env.store.putDecision({ issue: 'HELP-41', closer, pass: false, code: 'NEEDS_REVIEW', text, decisionRow: 7, at: T0 });
    const out = await whyOf(deps(env, new FakeBrowse(['HELP'], ['HELP-41'])), why('HELP-41'));
    for (const bad of [closer, 'help-9', 'Help-10', 'HELP-9', 'HELP-10', '@', 'corp.example', PEOPLE.lin]) expect(out, bad).not.toContain(bad);
    expect(out).toContain('another ticket');
    expect(out).toContain('HELP-41');
  });

  it('a lowercase key in a loss or handoff text is checked like an uppercase one', async () => {
    const env = await fixture();
    const browse = new FakeBrowse(['HELP'], ['HELP-41']);
    await env.store.putDecision({ issue: 'HELP-41', closer: KESTREL, pass: false, code: 'X', text: 'Needs review again: help-1 was reopened.', decisionRow: 7, at: T0 });
    const out = await whyOf(deps(env, browse), why('HELP-41'));
    expect(out).toContain('another ticket was reopened');
    expect(browse.calls).toContain('issue HELP-1');
  });

  it('no literal example key appears in any answer or in the prompt', async () => {
    const env = await fixture();
    const open = new FakeBrowse(['HELP'], []);
    const outs = [await who(deps(env, open), {}), await whyOf(deps(env, open), {}), await whyOf(deps(env, open), why('nonsense')), ASK_KEY_LINE, ASK_TYPE_LINE];
    for (const o of outs) expect(o).not.toMatch(/HELP-\d|[A-Z]+-\d/);
    const prompt = readFileSync(join(root, 'src', 'rovo', 'prompts', 'agent-manager.txt'), 'utf8');
    expect(prompt).not.toMatch(/[A-Z]+-\d+/);
    expect(readFileSync(join(root, 'src', 'forge', 'tools.ts'), 'utf8')).not.toMatch(/HELP-12/);
  });

  it('every template in text.ts and explain.ts that interpolates a key, a name or an ID is scrubbed', async () => {
    const S = 'help-77 HELP-78 boss@corp.example 5b10ac8d82e05b22cc7d4ef5 712020:0f2b4c8e-1a2b-4c3d-8e9f-0a1b2c3d4e5f ari:cloud:identity::user/abc acct-sentinel-9';
    const ids = new Map([['acct-sentinel-9', 'a person']]);
    const closed = new FakeBrowse([], []);
    const env = await fixture();
    const d = deps(env, closed);
    const causes = ['REOPEN', 'STAFF_REOPEN', 'RESOLUTION_CHANGE', 'SPOT_CHECK_FAILED', 'NEW_VERSION', 'EXPIRED'] as const;
    const cell = { lastLoss: { cause: 'REOPEN', issue: S, at: T0, version: S }, grant: null } as unknown as CellState;
    const calls: Record<string, () => unknown[]> = {
      notWorkerText: () => [texts.notWorkerText(S)],
      acceptedRiskText: () => [texts.acceptedRiskText(5)],
      notTrustedText: () => [texts.notTrustedText(S, S)],
      lostTrustText: () => causes.map((c) => texts.lostTrustText(S, c, T0, 'UTC')),
      sentBackText: () => (['SEND_BACK', 'APPROVE_WITH_CHANGES'] as const).map((c) => texts.sentBackText(c, S, S, 3)),
      newVersionText: () => [texts.newVersionText(S, S), texts.newVersionText(S)],
      expiredText: () => [texts.expiredText(S, T0, 'UTC')],
      changedHandsText: () => [texts.changedHandsText(S, S)],
      holdAuthorText: () => [texts.holdAuthorText()],
      holdStaleText: () => [texts.holdStaleText(26)],
      storageAgentText: () => [texts.storageAgentText(S)],
      cellRefusalText: () => [texts.cellRefusalText(cell, S, S, 'UTC').text, texts.cellRefusalText(undefined, S, S).text],
    };
    // A template added to text.ts must be added here: the list of functions is compared with the list of calls.
    const functions = Object.entries(texts).filter(([, v]) => typeof v === 'function').map(([k]) => k).sort();
    expect(Object.keys(calls).sort()).toEqual(functions);
    // explain.ts: every status line, with sentinel names for agent, type and granter.
    const base = { presetName: 'Demo', n: 3, preset: { wDays: 14, reconcileStaleHours: 26, spotCheck: { kind: 'fixed', issues: [], label: 'x' } } } as unknown as State;
    const mk = (over: Partial<CellState>): CellState => ({ status: 'NEEDS_REVIEW', streak: 0, pending: 0, proposal: null, reasons: [], lastLoss: null, lastReset: null, grant: null, superseded: false, ...over }) as CellState;
    const names: Record<string, string> = { [S]: 'a person' };
    const cells = [
      mk({ status: 'TRUSTED', grant: { grantedBy: S, at: T0 } as CellState['grant'] }),
      mk({ status: 'PAUSED' }),
      mk({ status: 'HOLD', reasons: [{ code: 'HOLD_AUTHOR' }] }),
      mk({ status: 'HOLD', reasons: [{ code: 'HOLD_STALE' }] }),
      mk({ lastReset: { cause: 'SEND_BACK', issue: S, at: T0 } }),
      mk({ reasons: [{ code: 'LOST_TRUST', cause: 'REOPEN', issue: S, at: T0 }] as CellState['reasons'] }),
      mk({ reasons: [{ code: 'NEW_VERSION', version: S }] as CellState['reasons'] }),
      mk({ reasons: [{ code: 'EXPIRED' }] as CellState['reasons'] }),
    ];
    const { cellLine } = await import('../../src/engine');
    const rendered: string[] = [...Object.values(calls).flatMap((f) => f() as string[]), ...cells.map((c) => cellLine(c, S, S, base, names, S, 'UTC'))];
    expect(rendered.length).toBeGreaterThan(20);
    for (const line of rendered) {
      const out = await clean(line, d, ids, new Map());
      for (const bad of ['help-77', 'HELP-78', '@', 'corp.example', '5b10ac8d82e05b22cc7d4ef5', '712020:', 'ari:', 'acct-sentinel-9']) expect(out.toLowerCase(), `${bad} in: ${line}`).not.toContain(bad.toLowerCase());
    }
  });
});

describe('A13.6: freshness, Holds, ambiguity', () => {
  it('a head that moves while the other records are read is retried once; a head that keeps moving is the failure line', async () => {
    const env = await fixture();
    const open = new FakeBrowse(['HELP'], []);
    let calls = 0;
    const once: ReadKv = { ...env.kv, get: (k) => env.kv.get(k), list: (p) => env.kv.list(p), getSecret: (k) => env.kv.getSecret(k), getHead: async () => { calls++; const h = await env.kv.getHead(); return calls === 2 ? { ...h!, seq: h!.seq + 1 } : h; } } as ReadKv;
    expect(await who(deps(env, open, once), ask('VPN'))).toContain('Kestrel, VPN: Trusted since');
    expect(calls).toBe(4);
    calls = 0;
    const always: ReadKv = { ...once, getHead: async () => { calls++; const h = await env.kv.getHead(); return calls % 2 === 0 ? { ...h!, seq: h!.seq + calls } : h; } } as ReadKv;
    expect(await who(deps(env, open, always), ask('VPN'))).toBe(FAILURE_LINE);
    expect(calls).toBe(4);
  });

  it('the head is read before and after the other reads, also for the decision read', async () => {
    const env = await fixture();
    const order: string[] = [];
    const kv: ReadKv = {
      get: async (k) => (order.push(k.startsWith('dl#') ? 'decision' : 'get'), env.kv.get(k)),
      list: async (p) => (order.push('list'), env.kv.list(p)),
      getSecret: async (k) => (order.push('secret'), env.kv.getSecret(k)),
      getHead: async () => (order.push('head'), env.kv.getHead()),
    } as ReadKv;
    await readRecord(kv, env.clock.t, { issue: 'HELP-41', lagMs: 0 });
    expect(order[0]).toBe('head');
    expect(order[order.length - 1]).toBe('head');
    expect(order).toContain('decision');
    expect(order.indexOf('decision')).toBeLessThan(order.lastIndexOf('head'));
  });

  it('a head without a digest, or an equal-size listing that is not the committed one, is never trusted', async () => {
    const env = await fixture();
    const h = env.kv.head!;
    env.kv.head = { seq: h.seq, version: h.version, count: h.count }; // an old head: count only
    expect(await who(deps(env, new FakeBrowse()), ask('VPN'))).toBe(FAILURE_LINE);
    const swapped = await fixture();
    const first = swapped.kv.keys('ev#')[0] as string;
    swapped.kv.hiddenFromList.add(first);
    swapped.kv.data.set('ev#zzzz-stale-extra', { type: 'COMMENT' }); // same count, different keys
    swapped.kv.hiddenFromList.delete(first);
    swapped.kv.data.delete(first);
    expect(await who(deps(swapped, new FakeBrowse()), ask('VPN'))).toBe(FAILURE_LINE);
  });

  it('a stored record that is not an event is rejected', async () => {
    const env = await fixture();
    const k = env.kv.keys('ev#')[0] as string;
    env.kv.data.set(k, 'garbage');
    await expect(readRecord(env.kv, env.clock.t, { lagMs: 0 })).rejects.toThrow();
  });

  it('saved gate Holds are applied: the cell reads Hold, as the gate acts; with none, each line equals the Agents page\'s own snapshot line', async () => {
    const env = await fixture();
    const open = new FakeBrowse();
    const { state, cfg, ledgerVersion } = await env.store.readState(env.clock.t);
    const snap = liveSnapshot(state, cfg, ledgerVersion, [], [], env.clock.t, 'UTC');
    for (const t of state.ticketTypes) {
      const page = snap.roster.filter((r) => r.typeName === t.name).map((r) => r.line);
      expect((await who(deps(env, open), ask(t.name))).split('\n')).toEqual([...page, PEOPLE_LINE]);
    }
    const dep = state.currentDeployments[KESTREL] as string;
    await env.store.mutate(env.clock.t, 'hold', () => ({ holds: () => ({ [cellKey(KESTREL, dep, 'vpn')]: { issue: 'HELP-41', at: T0, reason: 'HISTORY_UNREADABLE' } }) }));
    const held = await who(deps(env, open), ask('VPN'));
    expect(held).toContain('Kestrel, VPN: Hold. Jira did not say who changed a ticket; a person closes until the next check.');
    expect(await who(deps(env, open), ask('Hardware'))).not.toContain('Hold.');
  });

  it('an ambiguous type name is refused with the names; types are matched by name only, never by ID', async () => {
    const env = await fixture(demoStoredConfig({ ticketTypes: [{ id: 'vpn', name: 'VPN' }, { id: 'vpn2', name: ' vpn ' }, { id: 'net', name: 'Network' }] }));
    const amb = await who(deps(env, new FakeBrowse()), ask('Vpn'));
    expect(amb).toBe('More than one request type has that name: VPN,  vpn . Ask again with the exact name.');
    expect(amb).not.toContain('Kestrel');
    expect(await who(deps(env, new FakeBrowse()), ask('net'))).toBe('I do not know that request type. Known types: VPN,  vpn , Network.');
    expect(await who(deps(env, new FakeBrowse()), ask('Network'))).toContain('Kestrel, Network:');
  });
});

describe('A13.7: why-refused wording', () => {
  it('the answer is dated and says what it is; the no-refusal line is unchanged', async () => {
    const env = await fixture();
    await env.store.putDecision({ issue: 'HELP-41', closer: KESTREL, pass: false, code: 'PAUSED', text: texts.PAUSED_TEXT, decisionRow: 7, at: T0 + 60_000 });
    const out = await whyOf(deps(env, new FakeBrowse(['HELP'], ['HELP-41'])), why('HELP-41'));
    expect(out).toBe("On 2026-12-07 at 8:51 AM UTC, Kestrel's close of HELP-41 was refused: Paused: a granter paused autonomy. A person must close it. This is the latest agent decision on record; later closes by people are not listed here.");
    expect(await whyOf(deps(env, new FakeBrowse(['HELP'], ['HELP-42'])), why('HELP-42'))).toBe('No refusal is available in the latest saved decision for HELP-42.');
  });
});

describe('prompt and manifest', () => {
  it('the prompt has no optional preface and names the failure line for a call with no result; app.rovo is not added', () => {
    const prompt = readFileSync(join(root, 'src', 'rovo', 'prompts', 'agent-manager.txt'), 'utf8');
    expect(prompt).not.toMatch(/short sentence|before it|preface/i);
    expect(prompt).toMatch(/Quote the tool's text unchanged and nothing else/);
    expect(prompt).toMatch(/fails or returns no result, say exactly "I cannot read the record right now\." and nothing else/);
    expect(readFileSync(join(root, 'manifest.yml'), 'utf8')).not.toMatch(/^\s*rovo:\s*$/m);
  });
});

void K;
