import type { Preset } from './types';

/** Spec 5.11, Standard column. */
export const STANDARD: Preset = Object.freeze({
  name: 'Standard',
  n: 10,
  wDays: 14,
  expiryDays: 90,
  spotCheck: Object.freeze({ kind: 'hmac', belowOf256: 51 }),
  scope: 'any',
  reconcileStaleHours: 26,
  reviewerMayBeRequester: false,
  sendBackResets: true,
}) as Preset;

/**
 * Spec 5.11, Demo ladder column (SIMULATED). The six fixed spot checks are the seed's group D
 * tickets, passed in by key: the seed table is the only place the list lives (`DEMO` and
 * `demoConfig(projectKey)` in the seed module read it from there), so a remapped project keeps its fixtures.
 */
export function demoPreset(spotCheckIssues: readonly string[]): Preset {
  return Object.freeze({
    name: 'Demo',
    n: 3,
    wDays: 0,
    expiryDays: null,
    spotCheck: Object.freeze({ kind: 'fixed', issues: Object.freeze([...spotCheckIssues]), label: 'DEMO FIXTURE' }),
    scope: 'sample',
    reconcileStaleHours: null,
    reviewerMayBeRequester: false,
    sendBackResets: true,
  }) as Preset;
}

export const DEMO_COUNT_LABEL = 'Demo ladder: 3 (Standard: 10 over 14 days)';
