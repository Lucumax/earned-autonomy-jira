import { formatClock, formatWeekday } from '../../../src/engine/util';
import type { QueueItem } from './contract';

export function formatWait(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'under 1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${min % 60 ? `${min % 60} min` : ''}`.trim();
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'}`;
}

const num = (key: string): number => Number(key.slice(key.lastIndexOf('-') + 1));

/** Runs of consecutive keys, in order: [["HELP-1", ..., "HELP-34"], ["HELP-41"]]. */
export function keyRunList(keys: string[]): string[][] {
  const sorted = [...keys].sort((a, b) => num(a) - num(b));
  const runs: string[][] = [];
  for (const k of sorted) {
    const last = runs[runs.length - 1];
    if (last && num(k) === num(last[last.length - 1] as string) + 1) last.push(k);
    else runs.push([k]);
  }
  return runs;
}

/** "HELP-1 to HELP-34, HELP-41" from a list of keys. */
export function keyRuns(keys: string[]): string {
  return keyRunList(keys)
    .map((r) => (r.length === 1 ? (r[0] as string) : r.length === 2 ? r.join(', ') : `${r[0]} to ${r[r.length - 1]}`))
    .join(', ');
}

export interface QueueGroup {
  keys: string[];
  typeName: string;
  label: QueueItem['label'];
  spotCheck: boolean;
  spotCheckLabel: string | null;
  reason: string;
  /** The longest wait in the group. */
  waitMs: number;
  waitingSince: number;
}

/** Group queue rows that share type, label and reason, oldest group first. */
export function groupQueue(rows: QueueItem[]): QueueGroup[] {
  const map = new Map<string, QueueGroup>();
  for (const r of rows) {
    const k = `${r.typeName}|${r.label}|${r.reason}`;
    const g = map.get(k);
    if (g) {
      g.keys.push(r.issue);
      if (r.waitingSince < g.waitingSince) {
        g.waitingSince = r.waitingSince;
        g.waitMs = r.waitMs;
      }
    } else {
      map.set(k, {
        keys: [r.issue],
        typeName: r.typeName,
        label: r.label,
        spotCheck: r.spotCheck,
        spotCheckLabel: r.spotCheckLabel,
        reason: r.reason,
        waitMs: r.waitMs,
        waitingSince: r.waitingSince,
      });
    }
  }
  return [...map.values()].sort((a, b) => a.waitingSince - b.waitingSince);
}

/** "Mon 9:00 AM UTC" (the zone's own label), plus the golden-path step when the log carries one. Unknown zone: UTC. */
export function formatWhen(at: number | null, step: string | null, timeZone?: string | null): string {
  const parts: string[] = [];
  if (at !== null) parts.push(`${formatWeekday(at, timeZone)} ${formatClock(at, timeZone)}`);
  if (step) parts.push(step === 'payoff' ? 'payoff step' : step === 'j4' ? 'J4 step' : `step ${step}`);
  return parts.join(' · ');
}

/**
 * A lost-Trusted cell in plain words for the roster tile: the sentence, and the time on its own (smaller) line.
 * The time is read off the end of the loss's short form (", 9:02 AM UTC"); it is absent when the record had none.
 */
export function plainLoss(loss: { cause: string; issue: string | null; detail: string }): { line: string; when: string | null } {
  const when = loss.detail.match(/, (\d+:\d+ [AP]M [A-Za-z0-9+:-]+)$/)?.[1] ?? null;
  const k = loss.issue ?? 'A ticket';
  switch (loss.cause) {
    case 'REOPEN':
      return { line: `Needs review again: ${k} was reopened by its requester.`, when };
    case 'STAFF_REOPEN':
      return { line: `Needs review again: ${k} was reopened by a reviewer.`, when };
    case 'RESOLUTION_CHANGE':
      return { line: `Needs review again: a person changed the resolution of ${k}.`, when };
    case 'SPOT_CHECK_FAILED':
      return { line: `Needs review again: ${k} failed a spot check.`, when };
    case 'NEW_VERSION':
      return { line: 'Needs review again: a new version was declared.', when };
    case 'EXPIRED':
      return { line: 'Needs review again: the grant expired.', when };
    default:
      return { line: `Needs review again: ${loss.detail}`, when: null };
  }
}
