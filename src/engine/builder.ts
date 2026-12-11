import type { AccountType, CloseReason, EngineEvent, Source } from './types';
import { SYSTEM_ACTOR } from './types';

/** Numeric issue ID for a key such as HELP-41. Fixed and documented so spot checks are reproducible. */
export function issueIdOf(issueKey: string): string {
  const i = issueKey.lastIndexOf('-');
  const n = i < 0 ? 0 : Number(issueKey.slice(i + 1));
  return String(10000 + (Number.isFinite(n) ? n : 0));
}

/**
 * Deterministic event builder for the seed, the golden path and tests. It has no clock:
 * time is an explicit cursor that moves by `step` ms after each event (default 1 s), so
 * IDs and timestamps always increase together.
 */
export class EventBuilder {
  readonly events: EngineEvent[] = [];
  private n = 0;
  private t: number;
  step = 1000;

  constructor(
    start: number,
    private source: Source = 'LIVE',
    private prefix = 'e',
  ) {
    this.t = start;
  }

  /** Set the cursor. */
  at(t: number): this {
    this.t = t;
    return this;
  }
  advance(ms: number): this {
    this.t += ms;
    return this;
  }
  get now(): number {
    return this.t;
  }

  private meta(): { id: string; at: number; source: Source } {
    this.n += 1;
    const id = `${this.prefix}${String(this.n).padStart(6, '0')}`;
    const at = this.t;
    this.t += this.step;
    return { id, at, source: this.source };
  }
  /** The latest event written for each issue: a close right after the same reviewer's Approve is the panel flow. */
  private lastByIssue = new Map<string, EngineEvent>();
  private push<E extends EngineEvent>(e: E): E {
    this.events.push(e);
    if ('issue' in e) this.lastByIssue.set(e.issue, e);
    return e;
  }

  rosterAdd(accountId: string, displayName: string, version: string, by: string | null = null) {
    return this.push({ ...this.meta(), type: 'ROSTER_ADD' as const, accountId, displayName, version, by });
  }
  /** Verified system discovery of an account seen acting (spec 5.1): `by` is the system and the lookup type is recorded. */
  rosterDiscovered(accountId: string, displayName: string, version: string, accountType: AccountType = 'app') {
    return this.push({
      ...this.meta(),
      type: 'ROSTER_ADD' as const,
      accountId,
      displayName,
      version,
      by: SYSTEM_ACTOR,
      discovered: { accountType },
    });
  }
  bind(issue: string, agent: string, ticketTypeId: string, requesterId: string) {
    const m = this.meta();
    return this.push({
      ...m,
      type: 'AGENT_ACTION' as const,
      issue,
      issueId: issueIdOf(issue),
      changelogId: `cl-${m.id}`,
      actor: agent,
      ticketTypeId,
      requesterId,
    });
  }
  ready(issue: string, agent: string) {
    const m = this.meta();
    return this.push({ ...m, type: 'READY_FOR_REVIEW' as const, issue, changelogId: `cl-${m.id}`, actor: agent });
  }
  approve(issue: string, reviewer: string | null, cycle?: number) {
    const m = this.meta();
    const e = { ...m, type: 'APPROVE' as const, issue, changelogId: `pa-${m.id}`, reviewer };
    return this.push(cycle === undefined ? e : { ...e, cycle });
  }
  sendBack(issue: string, reviewer: string | null) {
    const m = this.meta();
    return this.push({ ...m, type: 'SEND_BACK' as const, issue, changelogId: `pa-${m.id}`, reviewer });
  }
  /**
   * A close. Only the panel Approve's changelog ID (`approvalId`) can make a person close earn credit
   * (spec 5.4). The builder plays the panel: a close written straight after the same reviewer's Approve
   * for that issue carries that Approve's ID, as the Forge resolver does. Pass `native: true` for a close
   * made in Jira itself, which carries no link and earns no credit.
   */
  close(issue: string, closer: string | null, decisionRow: number, opts: { approvalId?: string; reason?: CloseReason; native?: boolean } = {}) {
    const m = this.meta();
    const last = this.lastByIssue.get(issue);
    const auto =
      opts.approvalId === undefined && opts.native !== true && last !== undefined && last.type === 'APPROVE' && last.reviewer === closer && closer !== null && last.closeId === undefined
        ? last.changelogId
        : undefined;
    const approvalId = opts.approvalId ?? auto;
    const e = { ...m, type: 'CLOSE' as const, issue, changelogId: `cl-${m.id}`, closer, decisionRow };
    return this.push({
      ...e,
      ...(approvalId === undefined ? {} : { approvalId }),
      ...(opts.reason === undefined ? {} : { reason: opts.reason }),
    });
  }
  /** The panel Approve, then the close it triggers, as the reviewer (row 3), linked by the Approve's ID. */
  approveAndClose(issue: string, reviewer: string) {
    const a = this.approve(issue, reviewer);
    return this.close(issue, reviewer, 3, { approvalId: a.changelogId });
  }
  /** "Count this as an approval?": the reviewer's one-click confirmation of an earlier native close. */
  countAsApproval(issue: string, reviewer: string | null, closeChangelogId: string, cycle?: number) {
    const m = this.meta();
    const e = { ...m, type: 'APPROVE' as const, issue, changelogId: `pa-${m.id}`, reviewer, closeId: closeChangelogId };
    return this.push(cycle === undefined ? e : { ...e, cycle });
  }
  /** A Trusted close by the bound agent (row 5). */
  trustedClose(issue: string, agent: string) {
    return this.close(issue, agent, 5);
  }
  reopen(issue: string, author: string | null) {
    const m = this.meta();
    return this.push({ ...m, type: 'REOPEN' as const, issue, changelogId: `cl-${m.id}`, author });
  }
  resolutionChange(issue: string, author: string | null) {
    const m = this.meta();
    return this.push({ ...m, type: 'RESOLUTION_CHANGE' as const, issue, changelogId: `cl-${m.id}`, author });
  }
  handoff(issue: string, author: string | null, to: string | null) {
    const m = this.meta();
    return this.push({ ...m, type: 'HANDOFF' as const, issue, changelogId: `cl-${m.id}`, author, to });
  }
  typeChange(issue: string, author: string | null, newTicketTypeId: string) {
    const m = this.meta();
    return this.push({ ...m, type: 'TYPE_CHANGE' as const, issue, changelogId: `cl-${m.id}`, author, newTicketTypeId });
  }
  declare(agentId: string, version: string, by: string | null) {
    return this.push({ ...this.meta(), type: 'VERSION_DECLARED' as const, agentId, version, by });
  }
  grant(agentId: string, deploymentId: string, ticketTypeId: string, by: string | null) {
    return this.push({ ...this.meta(), type: 'GRANT' as const, agentId, deploymentId, ticketTypeId, by });
  }
  pause(by: string | null) {
    return this.push({ ...this.meta(), type: 'PAUSE' as const, by });
  }
  resume(by: string | null) {
    return this.push({ ...this.meta(), type: 'RESUME' as const, by });
  }
  reconcile() {
    return this.push({ ...this.meta(), type: 'RECONCILE' as const });
  }
  comment(issue: string, author: string | null, text: string) {
    const m = this.meta();
    return this.push({ ...m, type: 'COMMENT' as const, issue, changelogId: `cl-${m.id}`, author, text });
  }
  approveWithChanges(issue: string, author: string | null) {
    const m = this.meta();
    return this.push({ ...m, type: 'APPROVE_WITH_CHANGES' as const, issue, changelogId: `pa-${m.id}`, author });
  }
  fieldChange(issue: string, author: string | null) {
    const m = this.meta();
    return this.push({ ...m, type: 'FIELD_CHANGE' as const, issue, changelogId: `cl-${m.id}`, author });
  }
}
