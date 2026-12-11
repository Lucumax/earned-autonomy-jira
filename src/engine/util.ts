import type { Config } from './types';

export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;

export function cellKey(agentId: string, deploymentId: string, ticketTypeId: string): string {
  return `${agentId}|${deploymentId}|${ticketTypeId}`;
}

export function splitCellKey(key: string): { agentId: string; deploymentId: string; ticketTypeId: string } {
  const parts = key.split('|');
  return {
    agentId: parts[0] ?? '',
    deploymentId: parts[1] ?? '',
    ticketTypeId: parts[2] ?? '',
  };
}

/** Code-unit comparison: the same answer on every machine and in every locale. */
export function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** JSON with sorted keys, used for stable tie-breaks between duplicate events. */
export function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort(cmp);
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
}

/** The zone every time is shown in when none is given or the one given is unknown. */
export const UTC_ZONE = 'UTC';

/** The canonical name of a zone that Intl accepts, or null for an empty, non-string or unknown one. Never throws. */
export function parseTimeZone(timeZone?: string | null): string | null {
  if (typeof timeZone !== 'string' || timeZone.length === 0 || timeZone.length > 64) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/**
 * A zone name that Intl accepts, else "UTC". Never throws: a bad value in storage or from a browser must not stop the gate
 * from refusing with its text.
 */
export function resolveTimeZone(timeZone?: string | null): string {
  return parseTimeZone(timeZone) ?? UTC_ZONE;
}

/** Newer ICU puts U+202F (narrow no-break space) before AM/PM. Texts use a plain space so they compare and wrap the same everywhere. */
const plainSpaces = (s: string): string => s.replace(/[\u202f\u00a0]/g, ' ');

/** JavaScript's Date holds at most 8.64e15 ms either side of the epoch; Intl.format throws a RangeError beyond it. */
const DATE_LIMIT_MS = 8.64e15;
/** Can this stored time be printed? False for NaN, an infinity and any number outside Date's range (a malformed record). */
export const hasTime = (epochMs: unknown): epochMs is number => typeof epochMs === 'number' && Number.isFinite(epochMs) && Math.abs(epochMs) <= DATE_LIMIT_MS;

/** The instant to format: a value that is not a time (NaN, out of range) prints as the epoch rather than throwing. Texts that can leave the time out use hasTime first. */
const instant = (epochMs: number): number => (hasTime(epochMs) ? epochMs : 0);

/**
 * Clock time in a named zone with its label, for refusal text such as "reopened by its requester at 11:14 PM EST".
 * Pure: the zone is an argument (default UTC, labelled "UTC"), never the machine's.
 */
export function formatClock(epochMs: number, timeZone?: string | null): string {
  const tz = resolveTimeZone(timeZone);
  return plainSpaces(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(instant(epochMs)),
  );
}

/** Three-letter weekday in a named zone ("Mon"). */
export function formatWeekday(epochMs: number, timeZone?: string | null): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: resolveTimeZone(timeZone), weekday: 'short' }).format(instant(epochMs));
}

/** The calendar date (YYYY-MM-DD) in a named zone: 11 PM on the 9th in New York is the 9th, though it is the 10th in UTC. */
export function formatDate(epochMs: number, timeZone?: string | null): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTimeZone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant(epochMs));
  const get = (t: string): string => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function projectOf(issueKey: string): string {
  const i = issueKey.lastIndexOf('-');
  return i < 0 ? issueKey : issueKey.slice(0, i);
}

/** Demo grants and evidence never leave the sample project (spec 5.11). */
export function inScope(issueKey: string, config: Pick<Config, 'preset' | 'sampleProjectKey'>): boolean {
  if (config.preset.scope === 'any') return true;
  return projectOf(issueKey) === config.sampleProjectKey;
}


export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
