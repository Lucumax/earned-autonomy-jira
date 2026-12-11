import type { PanelPayload } from './contract';

/** True when a person closed this ticket (not the agent on its own authority): its "Needs review" is about the agent's future tickets, not this one. */
export function closedByPerson(p: Pick<PanelPayload, 'stage' | 'label'>): boolean {
  return p.stage === 'CLOSED' && p.label === 'Needs review';
}
