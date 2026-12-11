import type { Binding, Preset, Source } from './types';
import { spotCheckFor } from './spot';

export interface BindInput {
  issue: string;
  issueId: string;
  at: number;
  actor: string | null;
  ticketTypeId: string;
  requesterId: string;
  source?: Source;
}

/**
 * Binding (spec 5.1): written when an agent first transitions or is assigned a ticket.
 * Records worker, deployment, type, captured requester, cycle and the spot-check choice.
 * Returns null when the actor is not on the roster or has no deployment, or when the
 * preset hashes the stable Jira issue ID and the event did not carry it (the ticket is then
 * not bindable, so it goes to review; a fallback hash is never used).
 */
export function bind(
  event: BindInput,
  roster: readonly string[],
  installKey: string,
  preset: Preset,
  currentDeployments: Readonly<Record<string, string>>,
): Binding | null {
  const actor = event.actor;
  if (actor === null || !roster.includes(actor)) return null;
  const deploymentId = currentDeployments[actor];
  if (deploymentId === undefined) return null;
  if (preset.spotCheck.kind === 'hmac' && event.issueId === '') return null;
  const spot = spotCheckFor(preset, installKey, event.issue, event.issueId);
  return {
    issue: event.issue,
    issueId: event.issueId,
    worker: actor,
    deploymentId,
    ticketTypeId: event.ticketTypeId,
    requesterId: event.requesterId,
    boundAt: event.at,
    cycle: 0,
    spotCheck: spot.spotCheck,
    spotCheckLabel: spot.label,
    voided: null,
    closedAt: null,
    closedBy: null,
    approvals: [],
    lossCharged: false,
    toReview: null,
    source: event.source ?? 'LIVE',
  };
}
