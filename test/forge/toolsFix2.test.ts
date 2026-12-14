// Fix round T1-FIX2 (final round): one group per must-fix from the second Codex review. Each test fails against the code that review looked at.

import { describe, expect, it } from 'vitest';
import { EventBuilder, PEOPLE } from '../../src/engine';
import { readRecord, type Browse } from '../../src/forge/readonly';
import { FAILURE_LINE, runWhoCanClose, type ToolDeps } from '../../src/forge/tools';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv, type Env } from './helpers';
import { standardTrusted } from './toolsFix2Setup';

const PRINCIPAL = { principal: { accountId: MAYA } };
const ask = (type: string) => ({ context: { accountId: MAYA }, requestType: type });
const who = (d: ToolDeps, type = 'VPN') => runWhoCanClose(d, ask(type), PRINCIPAL);
const open: Browse = { myself: async () => MAYA, project: async () => true, issue: async (k) => k };
const deps = (env: Env): ToolDeps => ({ kv: env.kv, browse: open, now: () => env.clock.t });

describe('Fix 1: no spot-check detail before a bound-agent decision (tool and panel)', () => {
  const GENERIC = 'Needs review again: a reviewer sent work back.';
  const handoffThenSendBack = (b: EventBuilder, drawn: string[], plain: string[]) => {
    for (const k of [drawn[0] as string, plain[0] as string]) {
      b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
      b.handoff(k, MAYA, PEOPLE.leo);
      b.sendBack(k, MAYA);
    }
  };

  it('who-can-close: a drawn and an undrawn ticket sent back without any bound-agent decision never name a ticket or a spot check', async () => {
    const { env, drawn, plain } = await standardTrusted(handoffThenSendBack);
    const out = await who(deps(env));
    // The scenario really loses trust for the drawn ticket (the status word stays true) ...
    expect(out).toContain('Kestrel, VPN: Needs review');
    // ... but the reason is one generic sentence: no key, no spot wording.
    expect(out).not.toMatch(/HELP-\d/);
    expect(out).not.toMatch(/spot/i);
    expect(out).not.toContain(drawn[0] as string);
    expect(out).not.toContain(plain[0] as string);
  });

  it('the same two tickets, handled alone, give the same reason text (drawn vs undrawn)', async () => {
    const one = async (pick: 'drawn' | 'plain') => {
      const { env } = await standardTrusted((b, d, p) => {
        const k = (pick === 'drawn' ? d : p)[0] as string;
        b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
        b.handoff(k, MAYA, PEOPLE.leo);
        b.sendBack(k, MAYA);
      });
      return (await who(deps(env))).split('\n')[0] as string;
    };
    const drawnLine = await one('drawn');
    const plainLine = await one('plain');
    // Undrawn: the engine records no loss. Its status is the true one (Trusted), and it must not carry the key either.
    expect(drawnLine).toBe(`Kestrel, VPN: ${GENERIC}`);
    expect(plainLine).not.toMatch(/HELP-\d/);
  });

  it('after a real bound-agent decision is saved, the specific reason shows as before', async () => {
    const { env, drawn } = await standardTrusted((b, d) => {
      b.bind(d[0] as string, KESTREL, 'vpn', PEOPLE.lin);
      b.handoff(d[0] as string, MAYA, PEOPLE.leo);
      b.sendBack(d[0] as string, MAYA);
    });
    const k = drawn[0] as string;
    expect(await who(deps(env))).toContain(`Kestrel, VPN: ${GENERIC}`);
    await env.store.putDecision({ issue: k, closer: KESTREL, pass: false, code: 'SPOT_CHECK', text: 'Spot check: a person looks at this one.', decisionRow: 6, at: T0 + 90_000 });
    expect(await who(deps(env))).toContain(`Kestrel, VPN: Needs review again: ${k} failed a spot check`);
  });
});

describe('Fix 2: a display name that is itself an account ID reads as the role fallback', () => {
  const OPAQUE = 'opaque-account-id-abcdef0123456789xyz';
  it('an opaque ID saved as its own display name (agent and person) is never printed', async () => {
    const cfg = demoStoredConfig({
      roster: [{ id: KESTREL, displayName: KESTREL, version: 'v' }],
      names: { [MAYA]: MAYA, [PEOPLE.lin]: PEOPLE.lin, [KESTREL]: KESTREL },
    });
    const env = await makeEnv(cfg);
    await loadEvents(env, earnedEvents());
    const out = await who(deps(env));
    expect(out).not.toContain(KESTREL);
    expect(out).not.toContain(MAYA);
    expect(out).toContain('an agent, VPN: Trusted since');
    expect(out).toContain('by a person');
  });

  it('a colon-less opaque ID equal to its own key in the names map', async () => {
    const cfg = demoStoredConfig({ names: { [MAYA]: 'Maya', [OPAQUE]: OPAQUE, [PEOPLE.nora]: PEOPLE.nora } });
    const env = await makeEnv({ ...cfg, granters: [OPAQUE], reviewers: { vpn: [OPAQUE], hardware: [MAYA], software: [MAYA] } });
    const b = new EventBuilder(T0, 'DEMO', 'op');
    for (const k of ['HELP-1', 'HELP-2', 'HELP-3']) {
      b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
      b.ready(k, KESTREL);
      b.approveAndClose(k, OPAQUE);
    }
    b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', OPAQUE);
    await loadEvents(env, b.events);
    const out = await who(deps(env));
    expect(out).not.toContain(OPAQUE);
    expect(out).toContain('Trusted since');
    expect(out).toContain('by a person');
  });
});

describe('Fix 3: a stored event the engine would drop makes the tool fail closed', () => {
  it('a stored {type: GRANT} with missing fields yields the failure line, and readRecord throws', async () => {
    const { env } = await standardTrusted(() => undefined);
    expect(await who(deps(env))).toContain('Kestrel, VPN: Trusted since');
    env.kv.data.set('ev#zzzz-malformed-grant', { type: 'GRANT' });
    // Keep the head honest about the new record, so only event validation can stop it.
    const keys = env.kv.keys('ev#');
    const h = env.kv.head!;
    const { listingDigest } = await import('../../src/forge/kv');
    env.kv.head = { ...h, count: keys.length, digest: listingDigest(keys) };
    expect(await who(deps(env))).toBe(FAILURE_LINE);
    await expect(readRecord(env.kv, env.clock.t, { lagMs: 0 })).rejects.toThrow();
  });
});
