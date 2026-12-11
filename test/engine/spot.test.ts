import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { STANDARD, DEMO, spotByte, spotCheckFor, issueIdOf, hmacSha256Hex } from '../../src/engine';
import { LIN, KESTREL, KEY, builder, derive, std, work } from './helpers';

// A12 (offline part): the spot-check share over 1,000 issue IDs with a fixed documented key,
// and the choice is stable over retry and reopen.

/** The documented test key. It is a fixture, not a secret. */
const FIXED_KEY = KEY;

describe('A12: Standard spot checks', () => {
  it('the share over 1,000 issue IDs with the fixed documented key is between 18% and 22%', () => {
    let hits = 0;
    for (let n = 1; n <= 1000; n++) if (spotCheckFor(STANDARD, FIXED_KEY, `HELP-${n}`, issueIdOf(`HELP-${n}`)).spotCheck) hits++;
    const share = hits / 1000;
    console.info(`A12 fixed key share over 1,000 IDs: ${(share * 100).toFixed(1)}% (${hits}/1000)`);
    expect(share).toBeGreaterThanOrEqual(0.18);
    expect(share).toBeLessThanOrEqual(0.22);
  });

  it('the first byte of the pure-TypeScript HMAC equals the first byte from node:crypto, so the rule is the spec rule', () => {
    for (let n = 1; n <= 200; n++) {
      const id = issueIdOf(`HELP-${n}`);
      const first = createHmac('sha256', FIXED_KEY).update(id).digest()[0] as number;
      expect(spotByte(FIXED_KEY, id)).toBe(first);
      expect(spotCheckFor(STANDARD, FIXED_KEY, `HELP-${n}`, id).spotCheck).toBe(first < 51);
    }
    expect(hmacSha256Hex(FIXED_KEY, '10001')).toBe(createHmac('sha256', FIXED_KEY).update('10001').digest('hex'));
  });

  it('is stable over retry and reopen (the issue ID never changes)', () => {
    const config = std();
    const b = builder();
    for (let n = 1; n <= 60; n++) {
      work(b, `HELP-${n}`);
      b.bind(`HELP-${n}`, KESTREL, 'vpn', LIN); // retry
      b.close(`HELP-${n}`, 'acct-maya', 3);
      b.reopen(`HELP-${n}`, LIN);
      b.ready(`HELP-${n}`, KESTREL);
    }
    const st = derive(b, config);
    for (let n = 1; n <= 60; n++) {
      const issue = `HELP-${n}`;
      expect(st.bindings[issue]!.spotCheck).toBe(spotCheckFor(STANDARD, FIXED_KEY, issue, issueIdOf(issue)).spotCheck);
      expect(st.bindings[issue]!.cycle).toBe(1);
    }
  });

  it('informational: share over 20 random keys x 10,000 IDs', () => {
    // Deterministic pseudo-random keys so the printed numbers are reproducible.
    const shares: number[] = [];
    for (let k = 0; k < 20; k++) {
      const key = `informational-key-${k}-${hmacSha256Hex('seed', String(k)).slice(0, 16)}`;
      let hits = 0;
      for (let n = 1; n <= 10000; n++) if (spotByte(key, String(10000 + n)) < 51) hits++;
      shares.push(hits / 10000);
    }
    const min = Math.min(...shares);
    const max = Math.max(...shares);
    const mean = shares.reduce((a, b) => a + b, 0) / shares.length;
    console.info(`A12 informational, 20 keys x 10,000 IDs: min ${(min * 100).toFixed(2)}%, mean ${(mean * 100).toFixed(2)}%, max ${(max * 100).toFixed(2)}% (expected 19.92%)`);
    expect(mean).toBeGreaterThan(0.19);
    expect(mean).toBeLessThan(0.21);
  });
});

describe('A12: Demo spot checks are a labelled fixture', () => {
  it('HELP-35 to HELP-40 are spot checks, labelled DEMO FIXTURE, and nothing else is', () => {
    for (let n = 1; n <= 80; n++) {
      const r = spotCheckFor(DEMO, FIXED_KEY, `HELP-${n}`, issueIdOf(`HELP-${n}`));
      const fixed = n >= 35 && n <= 40;
      expect(r.spotCheck).toBe(fixed);
      expect(r.label).toBe(fixed ? 'DEMO FIXTURE' : null);
    }
  });
});
