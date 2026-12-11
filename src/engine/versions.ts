import type { Agent, Deployment } from './types';

/**
 * declareVersion (spec 5.8). Every declaration, including a rollback to an old version
 * string, gets a fresh deployment ID, so a rollback never revives an old grant.
 * The caller (deriveState) applies the atomic effect: all old cells of the agent lose
 * trust on every ticket type in one step, and in-flight tickets go to review.
 */
/** Deployment IDs are `<agent>@d<n>`: n counts the agent's declarations from 1. */
export function deploymentIdFor(agentId: string, seq: number): string {
  return `${agentId}@d${seq}`;
}

export function declareVersion(
  agent: Pick<Agent, 'id'>,
  version: string,
  at = 0,
  existing: readonly Deployment[] = [],
): Deployment {
  const seq = existing.filter((d) => d.agentId === agent.id).length + 1;
  return { id: deploymentIdFor(agent.id, seq), agentId: agent.id, version, declaredAt: at, seq };
}
