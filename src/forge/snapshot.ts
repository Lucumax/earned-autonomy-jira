// A live engine Snapshot from stored state: the same shape the golden path produces, so the
// UI payload builders (static/agents-ui/src/payload.ts) take it unchanged.

import {
  DEMO_COUNT_LABEL,
  cellKey,
  cellLine,
  explain,
  type CellState,
  type DecisionRecord,
  type RosterRow,
  type Snapshot,
  type State,
  type TimelinePoint,
} from '../engine';
import type { StoredConfig } from './config';
import type { TimelinePointStored } from './store';

export function countLabelFor(state: State): string {
  return state.presetName === 'Demo' ? DEMO_COUNT_LABEL : `Standard: ${state.preset.n} over ${state.preset.wDays} days`;
}

/**
 * The stored points, ending at the count the page shows. Two writers (the panel and Jira's event) can save the list at
 * the same moment and one point is lost; the state itself is never lost, so the last point is taken from it.
 * The added point is named "now" (caption "Now"): it is a read of the present, not an event, so it never claims a reopen or any
 * other cause. The chart names the stored points from what changed (payload.ts stepOf).
 */
export function withCurrentPoint(timeline: readonly TimelinePointStored[], state: State, focus: { status: CellState['status']; streak: number }, now: number): TimelinePointStored[] {
  const last = timeline[timeline.length - 1];
  if (!last) return [];
  const { needsYou, reviewsNoLongerDone } = state.counters;
  if (last.needsYou === needsYou && last.reviewsNoLongerDone === reviewsNoLongerDone && last.kestrelVpn === focus.status && last.kestrelVpnStreak === focus.streak) return [...timeline];
  return [...timeline, { step: 'now', at: now, needsYou, reviewsNoLongerDone, kestrelVpn: focus.status, kestrelVpnStreak: focus.streak }];
}

export function liveSnapshot(
  state: State,
  cfg: StoredConfig,
  ledgerVersion: number,
  timeline: readonly TimelinePointStored[],
  decisions: readonly DecisionRecord[],
  now: number,
  /** The zone the snapshot's text lines print times in (the viewer's, else the site's). Unknown: UTC. */
  timeZone?: string | null,
): Snapshot {
  const names = cfg.names;
  const roster: RosterRow[] = [];
  for (const agent of state.roster) {
    const dep = state.currentDeployments[agent.id] ?? '';
    const version = state.deployments.find((d) => d.id === dep)?.version ?? agent.version;
    for (const t of state.ticketTypes) {
      const cell = state.cells[cellKey(agent.id, dep, t.id)] as CellState | undefined;
      if (!cell) continue;
      roster.push({
        agentId: agent.id,
        agentName: agent.displayName,
        version,
        ticketTypeId: t.id,
        typeName: t.name,
        status: cell.status,
        streak: cell.streak,
        n: state.n,
        proposal: cell.proposal !== null,
        line: cellLine(cell, agent.displayName, t.name, state, names, version, timeZone),
      });
    }
  }
  const focusId = cfg.scriptedActors[0] ?? state.roster[0]?.id;
  const firstType = state.ticketTypes[0]?.id;
  const kv = roster.find((r) => r.agentId === focusId && r.ticketTypeId === firstType);
  const last = decisions[decisions.length - 1] ?? null;
  return {
    step: 'live',
    label: 'Live from the record.',
    at: now,
    counters: { ...state.counters },
    countLabel: countLabelFor(state),
    roster,
    kestrelVpn: kv
      ? { status: kv.status, streak: kv.streak, n: kv.n, proposal: kv.proposal, line: kv.line }
      : { status: 'NEEDS_REVIEW', streak: 0, n: state.n, proposal: false, line: '' },
    decisions: [...decisions],
    lastDecision: last,
    focusDecision: last,
    ledgerVersion,
    lines: explain(state, names, timeZone),
    timeline: withCurrentPoint(timeline.filter((p) => p.at >= (cfg.demoReadyAt ?? cfg.demoLoadedAt ?? 0)), state, { status: kv?.status ?? 'NEEDS_REVIEW', streak: kv?.streak ?? 0 }, now).map((p): TimelinePoint => ({ ...p })),
  };
}
