import type { CellState, LossCause } from './types';
import { formatClock, formatDate, hasTime } from './util';

// Fixed templates. Every surface prints these strings; no model writes them.

export function notWorkerText(agent: string): string {
  return `${agent} is not this ticket's worker. A person must close it.`;
}
/** The sentence a grant keeps about what its reviews do and do not show, and the grant card shows (plain words, LIVEFIX R2 G3). */
export function acceptedRiskText(n: number): string {
  return `${n} ${n === 1 ? 'review is' : 'reviews is'} a small sample, so spot checks continue`;
}
export const SPOT_CHECK_TEXT = 'Spot check: a reviewer checks this one.';
export function notTrustedText(agent: string, typeName: string): string {
  return `Needs review: ${agent} is not yet trusted for ${typeName}.`;
}
/** `timeZone` is the reader's zone (an IANA name); unknown or absent prints in UTC, labelled. */
export function lostTrustText(issue: string | null, cause: LossCause, at: number, timeZone?: string | null): string {
  // A malformed stored time (outside Date's range) prints no time at all rather than throwing or inventing one.
  const known = hasTime(at);
  const t = known ? ` at ${formatClock(at, timeZone)}` : '';
  switch (cause) {
    case 'REOPEN':
      return `Needs review again: ${issue} was reopened by its requester${t}.`;
    case 'STAFF_REOPEN':
      return `Needs review again: ${issue} was reopened by a reviewer${t} (staff reopen).`;
    case 'RESOLUTION_CHANGE':
      return `Needs review again: a person changed the resolution of ${issue}${t}.`;
    case 'SPOT_CHECK_FAILED':
      return `Needs review again: ${issue} failed a spot check${t}.`;
    case 'NEW_VERSION':
      return `Needs review again: an admin declared a new version${t}.`;
    case 'EXPIRED':
      return `Needs review again: the grant expired${known ? ` on ${formatDate(at, timeZone)}` : ''}.`;
  }
}
/** The streak of a cell that is not Trusted starts again after a send back or an Approve with changes. */
export function sentBackText(cause: 'SEND_BACK' | 'APPROVE_WITH_CHANGES', agent: string, typeName: string, n: number): string {
  const what = cause === 'SEND_BACK' ? 'Sent back' : 'Approved with changes';
  return `${what}: ${agent}'s ${typeName} streak starts again (0 of ${n}).`;
}
export function newVersionText(agent: string, version?: string): string {
  return version
    ? `Needs review: an admin declared a new version of ${agent} (${version}).`
    : `Needs review: an admin declared a new version of ${agent}.`;
}
export function expiredText(typeName: string, at: number, timeZone?: string | null): string {
  return `Needs review: the grant for ${typeName} expired${hasTime(at) ? ` on ${formatDate(at, timeZone)}` : ''}.`;
}
export function changedHandsText(issue: string, agent: string): string {
  return `Needs review: ${issue} changed hands or type after ${agent} started it.`;
}
export const PAUSED_TEXT = 'Paused: a granter paused autonomy. A person must close it.';
export function holdAuthorText(): string {
  return 'Needs review for now: Jira did not say who changed a ticket. The next check settles it.';
}
export function holdStaleText(hours: number): string {
  return `Needs review for now: the last check was more than ${hours} hours ago.`;
}
export const DEMO_SCOPE_TEXT = 'Needs review: the Demo ladder runs only in the sample project.';
export function storageAgentText(agent: string): string {
  return `${agent}'s record cannot be read right now. A person must close this ticket.`;
}
export const STORAGE_APP_TEXT =
  'This app account is not a person and the record cannot be read right now, so the close is refused.';
export const STORAGE_LOOKUP_TEXT =
  'The record cannot be read and Jira could not look up this account, so the close is refused. Try again shortly.';
export const UNKNOWN_CLOSER_TEXT = 'Jira did not say who is closing this ticket, so the close is refused. Try again.';
export const PASS_DONE_TO_DONE = 'Done to Done move, logged.';
export const PASS_AUTOMATION = 'Automation account, logged, no credit.';
export const PASS_PERSON = 'Closed by a person.';
export const PASS_PERSON_STORAGE = 'Closed by a person while the record was unreadable, logged.';
export const PASS_LOOKUP_FAILED =
  'Closed by an account Jira could not look up. It passed and is logged with no credit; the next check verifies the account.';
export const PASS_TRUSTED = 'Trusted close';

/** Refusal text for a cell that is not Trusted (rows 7). */
export function cellRefusalText(cell: CellState | undefined, agent: string, typeName: string, timeZone?: string | null): { code: string; text: string } {
  if (!cell) return { code: 'NEEDS_REVIEW', text: notTrustedText(agent, typeName) };
  const loss = cell.lastLoss;
  if (cell.grant === null && loss) {
    switch (loss.cause) {
      case 'NEW_VERSION':
        return { code: 'NEW_VERSION', text: newVersionText(agent, loss.version) };
      case 'EXPIRED':
        return { code: 'NEEDS_REVIEW', text: expiredText(typeName, loss.at, timeZone) };
      default:
        return {
          code: `LOST_TRUST:${loss.issue ?? ''}`,
          text: lostTrustText(loss.issue, loss.cause, loss.at, timeZone),
        };
    }
  }
  return { code: 'NEEDS_REVIEW', text: notTrustedText(agent, typeName) };
}
