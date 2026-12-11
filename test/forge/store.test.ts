import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE } from '../../src/engine';
import { GATE_SOFT_LIMIT_BYTES, gateSize } from '../../src/forge/gate';
import { KEY_MAX, KEY_RE, keyHash } from '../../src/forge/kv';
import { K } from '../../src/forge/store';
import { KESTREL, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv } from './helpers';

const LIMIT = 240 * 1024; // documented KVS value limit (limits-kvs-ce page)

describe('storage layout stays far below the 240 KiB value limit', () => {
  it('every stored value on the golden path is small, and the gate record is a fraction of the limit', async () => {
    const env = await makeEnv();
    await loadEvents(env, earnedEvents());
    let biggest = 0;
    for (const [k, v] of env.kv.data) biggest = Math.max(biggest, JSON.stringify(v).length);
    expect(biggest).toBeLessThan(LIMIT / 8);
    for (const [k, v] of env.kv.data) if (k.startsWith('ev#') || k.startsWith('bd#')) expect(JSON.stringify(v).length, k).toBeLessThan(2048);
  });

  it('a large roster still fits: 150 agents with two declared versions each stays under the soft limit', async () => {
    const roster = Array.from({ length: 150 }, (_, i) => ({ id: `acct-agent-${i}`, displayName: `Agent ${i}`, version: 'v1' }));
    const env = await makeEnv(demoStoredConfig({ roster, admins: [PEOPLE.nora], scriptedActors: [] }));
    const b = new EventBuilder(T0, 'DEMO', 'big');
    for (let i = 0; i < 150; i += 1) b.declare(`acct-agent-${i}`, 'v2', PEOPLE.nora);
    await loadEvents(env, b.events);
    const gate = (await env.kv.get<Parameters<typeof gateSize>[0]>(K.gate))!;
    expect(gateSize(gate)).toBeLessThan(GATE_SOFT_LIMIT_BYTES);
    expect(GATE_SOFT_LIMIT_BYTES).toBeLessThan(LIMIT);
  });
});

describe('ledger version claims (5.5)', () => {
  it('trust-affecting events bump once; a duplicate delivery does not bump again', async () => {
    const env = await makeEnv();
    const b = new EventBuilder(T0, 'DEMO', 'v');
    b.reopen('HELP-1', PEOPLE.lin);
    const e = b.events[0]!;
    expect(await env.store.ledgerVersion()).toBe(0);
    await env.store.appendEvents([e]);
    await env.store.appendEvents([e]);
    expect(await env.store.ledgerVersion()).toBe(1);
  });

  it('a commit against a stale head fails whole, so a stale grant cannot land', async () => {
    const env = await makeEnv();
    const head = (await env.kv.getHead()) ?? null;
    const seq = (head?.seq ?? 0) + 1;
    expect(await env.kv.commit([{ op: 'set', key: 'x#1', value: 1 }], head, { seq, version: 1, count: 0 })).toBe(true);
    expect(await env.kv.commit([{ op: 'set', key: 'x#2', value: 2 }], head, { seq, version: 2, count: 0 })).toBe(false);
    expect(await env.kv.get('x#2')).toBeUndefined();
    expect(await env.store.ledgerVersion()).toBe(1);
  });

  it('two parallel bumps get two different versions', async () => {
    const env = await makeEnv();
    const a = new EventBuilder(T0, 'DEMO', 'a').reopen('HELP-1', PEOPLE.lin);
    const b = new EventBuilder(T0, 'DEMO', 'b').reopen('HELP-2', PEOPLE.lin);
    await Promise.all([env.store.appendEvents([a]), env.store.appendEvents([b])]);
    expect(await env.store.ledgerVersion()).toBe(2);
  });
});

describe('keys', () => {
  it('hashed keys keep to the allowed alphabet and the 500 character limit, and distinct inputs differ', () => {
    const k = `ev#${keyHash('HELP-41|cl 1|CLOSE' + 'x'.repeat(900))}`;
    expect(k).toMatch(KEY_RE);
    expect(k.length).toBeLessThanOrEqual(KEY_MAX);
    expect(keyHash('a|b')).not.toBe(keyHash('a b'));
  });
  it('the install key lives in the secret store, not in ordinary storage', async () => {
    const env = await makeEnv();
    const key = await env.store.installKey();
    expect(env.kv.secrets.get('installKey')).toBe(key);
    expect([...env.kv.data.keys()]).not.toContain('installKey');
    void KESTREL;
  });
});
