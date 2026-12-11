import { describe, expect, it } from 'vitest';
import { KvPartialReadError, refuseFailedKeys } from '../../src/forge/kv';

const missing = { key: 'bd#HELP-62', error: { code: 'KEY_NOT_FOUND', message: 'Provided key does not exist' } };

describe('batch read: a missing key is not a failed key', () => {
  it('accepts the shape Forge returned live for a key that was never written', () => {
    expect(() => refuseFailedKeys([])).not.toThrow();
    expect(() => refuseFailedKeys([missing])).not.toThrow();
  });

  it.each([
    ['another code', { key: 'gate', error: { code: 'INTERNAL_ERROR', message: 'x' } }],
    ['a near miss', { key: 'gate', error: { code: 'key_not_found' } }],
    ['no code', { key: 'gate', error: {} }],
    ['no error object', { key: 'gate' }],
  ])('still refuses the whole read on %s, even next to a missing key', (_name, bad) => {
    expect(() => refuseFailedKeys([missing, bad])).toThrow(KvPartialReadError);
    try {
      refuseFailedKeys([missing, bad]);
    } catch (e) {
      expect((e as KvPartialReadError).failedKeys).toEqual(['gate']);
    }
  });
});
