import { hmacSha256, utf8 } from './hmac';
import type { Preset } from './types';

/** First byte of HMAC-SHA-256(installKey, issueId). */
export function spotByte(installKey: string, issueId: string): number {
  return (hmacSha256(utf8(installKey), utf8(issueId))[0] as number);
}

/**
 * Spot-check choice, made once at binding (spec 5.7).
 * Standard: first byte of HMAC-SHA-256(installKey, issueId) below 51 (about 20%).
 * Demo: a fixed set of issue keys, labelled DEMO FIXTURE.
 * The issue ID never changes, so retries and reopens keep the choice.
 */
export function spotCheckFor(
  preset: Preset,
  installKey: string,
  issueKey: string,
  issueId: string,
): { spotCheck: boolean; label: string | null } {
  const rule = preset.spotCheck;
  if (rule.kind === 'fixed') {
    return { spotCheck: rule.issues.includes(issueKey), label: rule.issues.includes(issueKey) ? rule.label : null };
  }
  return { spotCheck: spotByte(installKey, issueId) < rule.belowOf256, label: null };
}
