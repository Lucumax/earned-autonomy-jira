import type { CellState, State } from './types';
import { formatClock } from './util';
import { lostTrustText, newVersionText, sentBackText } from './text';
import { DEMO_COUNT_LABEL } from './presets';

/**
 * explain (spec section 10): fixed templates only. Every surface prints these strings.
 * `names` maps account IDs to display names (for the person who granted).
 */
export function explain(state: State, names: Readonly<Record<string, string>> = {}, timeZone?: string | null): string[] {
  const lines: string[] = [];
  lines.push(`Needs you: ${state.counters.needsYou}.`);
  lines.push(`Reviews you no longer do: ${state.counters.reviewsNoLongerDone}.`);
  const typeName = (id: string): string => state.ticketTypes.find((t) => t.id === id)?.name ?? id;
  const demo = state.presetName === 'Demo';
  for (const agent of state.roster) {
    const depId = state.currentDeployments[agent.id];
    if (!depId) continue;
    const dep = state.deployments.find((d) => d.id === depId);
    for (const t of state.ticketTypes) {
      const cell = state.cells[`${agent.id}|${depId}|${t.id}`];
      if (!cell) continue;
      lines.push(cellLine(cell, agent.displayName, typeName(t.id), state, names, dep?.version ?? '', timeZone));
    }
  }
  return lines;
}

function spotLine(state: State): string {
  const rule = state.preset.spotCheck;
  return rule.kind === 'fixed'
    ? `Spot check: ${rule.issues.length} fixed, labelled ${rule.label}.`
    : 'Spot check about 1 in 5.';
}

export function cellLine(
  cell: CellState,
  agent: string,
  type: string,
  state: State,
  names: Readonly<Record<string, string>>,
  _version: string,
  timeZone?: string | null,
): string {
  const head = `${agent}, ${type}:`;
  const demo = state.presetName === 'Demo';
  const count = `${cell.streak} of ${state.n} held up${demo ? `. ${DEMO_COUNT_LABEL}` : ` over ${state.preset.wDays} days`}`;
  switch (cell.status) {
    case 'TRUSTED': {
      const g = cell.grant;
      const by = g ? (names[g.grantedBy] ?? g.grantedBy) : 'a granter';
      return `${head} Trusted since ${g ? formatClock(g.at, timeZone) : ''} by ${by}. ${spotLine(state)}`;
    }
    case 'PAUSED':
      return `${head} Paused. A granter paused autonomy.`;
    case 'HOLD':
      return cell.reasons.some((r) => r.code === 'HOLD_STALE')
        ? `${head} Hold. The last check was more than ${state.preset.reconcileStaleHours ?? 0} hours ago.`
        : `${head} Hold. Jira did not say who changed a ticket; a person closes until the next check.`;
    default: {
      const r = cell.reasons[0];
      // lastReset is only set while it is newer than the last loss and no credit has come since: say the latest thing.
      if (cell.lastReset && !cell.superseded && cell.streak + cell.pending === 0) {
        return `${head} Needs review. ${sentBackText(cell.lastReset.cause, agent, type, state.n)}`;
      }
      if (r && r.code === 'LOST_TRUST' && r.cause) return `${head} ${lostTrustText(r.issue ?? null, r.cause, r.at ?? 0, timeZone)}`;
      if (r && r.code === 'NEW_VERSION') return `${head} ${newVersionText(agent, r.version)}`;
      if (r && r.code === 'EXPIRED') return `${head} Needs review. The grant expired.`;
      if (cell.proposal) return `${head} Needs review. ${count}. Ready for a grant.`;
      return `${head} Needs review. ${count}.`;
    }
  }
}
