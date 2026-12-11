// Kestrel's three scripted actions. Plain transitions, no model, no storage.
// Labels and status names match what the governance app's seed creates (src/forge/seed.ts);
// they are duplicated here on purpose, because Kestrel never reads the governance app's storage.

export const SAMPLE_LABEL = 'EA-SAMPLE';
export const KESTREL_LABEL = 'EA-KESTREL';
export const KESTREL_WIP_LABEL = 'EA-KESTREL-WIP';
export const STATUS_IN_PROGRESS = 'In progress';
export const STATUS_READY = 'Ready for review';
export const DONE_NAMES = ['Done', 'Closed', 'Resolved'];

export interface Transition {
  id: string;
  toName: string;
}

/** The ticket itself, as Jira holds it now (a read of the issue, not a search: a search index lags behind a change). */
export interface TicketNow {
  assigneeId: string | null;
  labels: string[];
}
export interface KestrelJira {
  searchKeys(jql: string): Promise<string[]>;
  /** This app's own account ID, or null when it cannot be read. */
  selfId(): Promise<string | null>;
  /** The ticket's assignee and labels right now. null: no such ticket. Throws when the read fails. */
  readTicket(key: string): Promise<TicketNow | null>;
  getTransitions(key: string): Promise<Transition[]>;
  /** Transition as this app's own account. Returns Jira's refusal text when it says no. */
  transition(key: string, id: string): Promise<{ ok: boolean; message: string }>;
  /** Assign the ticket to this app's own account. */
  assignToSelf(key: string): Promise<{ ok: boolean; message: string }>;
}

/** Kestrel takes tickets nobody holds, or its own. It never takes one that is assigned to a person. */
const FREE = '(assignee is EMPTY OR assignee = currentUser())';

export interface ActionResult {
  ok: boolean;
  /** Plain words for the panel. */
  message: string;
  worked: number;
  refused: Array<{ issue: string; reason: string }>;
  /** Stopped for time with tickets left: the panel calls again by itself. */
  more?: boolean;
  /** The tickets this call tried (moved or refused). The panel hands them back so the next call carries on after them and never starts at the same refusal again. */
  attempted?: string[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function move(j: KestrelJira, key: string, toName: string | string[]): Promise<{ ok: boolean; message: string; skipped: boolean }> {
  const names = Array.isArray(toName) ? toName : [toName];
  const ts = await j.getTransitions(key);
  const t = ts.find((x) => names.some((n) => same(n, x.toName)));
  if (!t) return { ok: false, message: `No transition to ${names[0]} is available.`, skipped: true };
  const r = await j.transition(key, t.id);
  return { ...r, skipped: false };
}

/** The refusal lines to print under the message: a refusal whose text the message already carries (one ticket, "Try to close") is not printed twice. */
export function refusalLines(res: Pick<ActionResult, 'message' | 'refused'>, max = 12): Array<{ issue: string; text: string }> {
  return res.refused.filter((r) => r.reason !== res.message).slice(0, max).map((r) => ({ issue: r.issue, text: `${r.issue}: ${r.reason}` }));
}

/**
 * How the panel shows the last result, once and first. A refused single close leads with a plain amber sentence and then the gate's own
 * text, word for word (it names the ticket and the cause); a batch leads with its own summary and lists the refusals under it.
 */
export interface ResultView {
  appearance: 'success' | 'warning';
  title: string;
  lines: string[];
}
export function resultView(res: Pick<ActionResult, 'ok' | 'message' | 'refused'>): ResultView {
  const single = res.refused.length === 1 && res.refused[0]!.reason === res.message;
  if (!res.ok && single) return { appearance: 'warning', title: "Kestrel can't close this ticket.", lines: [res.message] };
  const lines = refusalLines(res).map((r) => r.text);
  return { appearance: res.ok && res.refused.length === 0 ? 'success' : 'warning', title: res.message, lines };
}

/**
 * The panel's sections, top to bottom, as data. The frontend renders exactly this list, so the order (result first, the buttons
 * after it) and the rule that admin diagnostics are closed until asked for are decided here, where a test can read them
 * (Forge UI Kit components do not render outside Forge).
 */
export type PanelSection =
  | { kind: 'header' }
  | { kind: 'result'; view: ResultView }
  | { kind: 'controls' }
  | { kind: 'note' }
  | { kind: 'diagnosticsToggle'; label: string }
  | { kind: 'diagnostics' };
export function panelSections(res: Pick<ActionResult, 'ok' | 'message' | 'refused'> | null, showAdmin: boolean): PanelSection[] {
  const out: PanelSection[] = [{ kind: 'header' }];
  if (res) out.push({ kind: 'result', view: resultView(res) });
  out.push({ kind: 'controls' }, { kind: 'note' }, { kind: 'diagnosticsToggle', label: showAdmin ? 'Hide admin diagnostics' : 'Show admin diagnostics' });
  if (showAdmin) out.push({ kind: 'diagnostics' });
  return out;
}

/** One press works for about this long, then asks for another. */
export const WORK_BUDGET_MS = 14_000;

/**
 * Take a ticket for Kestrel only if nobody holds it. Read the ticket itself right before: one that is already Kestrel's needs no
 * assign call; one a person holds, or that lost its SAMPLE label, is left alone; only an unassigned one is assigned. There is no
 * hand-back (LIVEFIX R3 8): Jira has no conditional assign, so a person who assigns the ticket in the one request between this read
 * and the assign can be overwritten by this demo script. The close gate still decides every close.
 */
async function takeTicket(j: KestrelJira, key: string): Promise<{ ok: boolean; message: string }> {
  const self = await j.selfId();
  if (self === null) return { ok: false, message: 'Kestrel could not read its own account.' };
  let t: TicketNow | null;
  try {
    t = await j.readTicket(key);
  } catch {
    return { ok: false, message: `Kestrel could not read ${key} right now, so it left it alone.` };
  }
  if (t === null) return { ok: false, message: `${key} no longer exists.` };
  if (!t.labels.includes(SAMPLE_LABEL)) return { ok: false, message: `${key} no longer carries the ${SAMPLE_LABEL} label, so Kestrel left it alone.` };
  if (t.assigneeId === self) return { ok: true, message: '' };
  if (t.assigneeId !== null) return { ok: false, message: `${key} is assigned to a person, so Kestrel left it alone.` };
  return j.assignToSelf(key);
}

/**
 * "Start work": Kestrel takes each labelled ticket (see takeTicket), then moves it to In progress; the queue ones then go to Ready for review.
 * The close gate lets an agent close only a ticket that is assigned to it, so the assignment comes first.
 * `skip` holds the tickets earlier calls of this press already tried: they are not tried again, so a ticket that is refused does not hold up the rest.
 */
export async function startWork(j: KestrelJira, now: () => number = Date.now, skip: readonly string[] = []): Promise<ActionResult> {
  const began = now();
  // Only tickets that still need a move, so a second press carries on and never pulls a finished ticket back.
  const queue = await j.searchKeys(`labels = "${KESTREL_LABEL}" AND statusCategory != Done AND status != "${STATUS_READY}" AND ${FREE} ORDER BY key ASC`);
  const wip = await j.searchKeys(`labels = "${KESTREL_WIP_LABEL}" AND statusCategory = "To Do" AND ${FREE} ORDER BY key ASC`);
  // Already moved but held by nobody: only the assignment is missing.
  const unheld = await j.searchKeys(`labels in ("${KESTREL_LABEL}", "${KESTREL_WIP_LABEL}") AND statusCategory != Done AND assignee is EMPTY ORDER BY key ASC`);
  let worked = 0;
  const refused: ActionResult['refused'] = [];
  const attempted: string[] = [];
  const toMove = [...queue, ...wip];
  const all = [...toMove, ...unheld.filter((k) => !toMove.includes(k))].filter((k) => !skip.includes(k));
  for (let i = 0; i < all.length; i++) {
    const key = all[i] as string;
    // Forge cuts a panel call off after 25 s. Every call tries at least one new ticket, so a chain of calls always moves forward.
    if (i > 0 && now() - began > WORK_BUDGET_MS) {
      return { ok: refused.length === 0, message: `Kestrel started work on ${worked} ticket(s). ${all.length - i} are left: press Start work again.`, worked, refused, more: true, attempted };
    }
    attempted.push(key);
    const mine = await takeTicket(j, key);
    if (!mine.ok) {
      refused.push({ issue: key, reason: mine.message });
      continue;
    }
    if (!toMove.includes(key)) {
      worked += 1;
      continue;
    }
    const a = await move(j, key, STATUS_IN_PROGRESS);
    if (!a.ok && !a.skipped) {
      refused.push({ issue: key, reason: a.message });
      continue;
    }
    if (queue.includes(key)) {
      const b = await move(j, key, STATUS_READY);
      if (!b.ok && !b.skipped) {
        refused.push({ issue: key, reason: b.message });
        continue;
      }
    }
    worked += 1;
  }
  return { ok: refused.length === 0, message: `Kestrel started work on ${worked} ticket(s).`, worked, refused, attempted };
}

/** "Try to close": one ticket. The governance app's validator answers; Jira's refusal text comes back. */
export async function tryClose(j: KestrelJira, key: string): Promise<ActionResult> {
  const r = await move(j, key, DONE_NAMES);
  if (r.ok) return { ok: true, message: `Kestrel closed ${key}.`, worked: 1, refused: [] };
  return { ok: false, message: r.message, worked: 0, refused: [{ issue: key, reason: r.message }] };
}

/** "Retry my queue": try every Ready for review ticket Kestrel works. Refusals stay with a person. `skip`: tickets earlier calls of this press already tried. */
export async function retryQueue(j: KestrelJira, now: () => number = Date.now, skip: readonly string[] = []): Promise<ActionResult> {
  const began = now();
  const keys = (await j.searchKeys(`labels = "${KESTREL_LABEL}" AND status = "${STATUS_READY}" ORDER BY key ASC`)).filter((k) => !skip.includes(k));
  let worked = 0;
  const refused: ActionResult['refused'] = [];
  const attempted: string[] = [];
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i] as string;
    if (i > 0 && now() - began > WORK_BUDGET_MS) {
      return { ok: true, message: `Kestrel closed ${worked} and was refused on ${refused.length}. ${keys.length - i} were not tried yet: press Retry my queue again.`, worked, refused, more: true, attempted };
    }
    attempted.push(key);
    const r = await move(j, key, DONE_NAMES);
    if (r.ok) worked += 1;
    else refused.push({ issue: key, reason: r.message });
  }
  return { ok: true, message: `Kestrel closed ${worked} and was refused on ${refused.length}.`, worked, refused, attempted };
}

/** The most calls one press chains. A stop, not a target. */
export const MAX_CHAINED_CALLS = 30;

export interface ChainResult {
  /** The last call's answer. */
  last: ActionResult;
  worked: number;
  refused: ActionResult['refused'];
  calls: number;
  /** True when the work ended by itself; false when the chain stopped (no new ticket tried, or the call limit) with work possibly left. */
  complete: boolean;
}

/**
 * One press = a chain of calls. Each call is told what the earlier ones tried and carries on after those. The chain ends when a call
 * says there is no more, when a call tried no new ticket (nothing can move forward), or at the call limit. A call that closed nothing
 * does NOT end it: a refused ticket is progress, because it is never tried again.
 */
export async function chainCalls(run: (attempted: string[]) => Promise<ActionResult>, onProgress?: (soFar: { worked: number; calls: number }) => void, maxCalls = MAX_CHAINED_CALLS): Promise<ChainResult> {
  let attempted: string[] = [];
  let worked = 0;
  const refused: ActionResult['refused'] = [];
  let last: ActionResult = { ok: true, message: '', worked: 0, refused: [] };
  let calls = 0;
  for (; calls < maxCalls; ) {
    last = await run(attempted);
    calls += 1;
    worked += last.worked;
    refused.push(...last.refused);
    const fresh = (last.attempted ?? []).filter((k) => !attempted.includes(k));
    attempted = [...attempted, ...fresh];
    if (!last.more) return { last, worked, refused, calls, complete: true };
    if (fresh.length === 0) return { last, worked, refused, calls, complete: false };
    onProgress?.({ worked, calls });
  }
  return { last, worked, refused, calls, complete: false };
}

// ---- Bulk-close probe (setup check, bulk path) -------------------------------------------------------------------------
// Jira Cloud bulk transition API (docs: developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-bulk-operations/):
//   GET  /rest/api/3/bulk/issues/transition?issueIdsOrKeys=KEY  -> availableTransitions[].transitions[] {transitionId, to.statusName}
//   POST /rest/api/3/bulk/issues/transition  {bulkTransitionInputs:[{selectedIssueIdsOrKeys:[KEY], transitionId}], sendBulkNotification:false}
//        -> 201 {taskId} (asynchronous)
//   GET  /rest/api/3/bulk/queue/{taskId}     -> {status, failedAccessibleIssues, processedAccessibleIssues, invalidOrInaccessibleIssueCount, ...}
// Scopes: read:jira-work and write:jira-work (Kestrel already holds both).

export interface HttpResult {
  ok: boolean;
  status: number;
  /** The response body exactly as Jira sent it. */
  text: string;
}

export interface KestrelBulkJira {
  /** Server-side: does Jira say the person who clicked holds ADMINISTER? (asUser) */
  isAdmin(): Promise<boolean>;
  /** GET bulk/issues/transition for one issue, as the app. */
  bulkAvailableTransitions(key: string): Promise<HttpResult>;
  /** POST bulk/issues/transition for one issue and one transition, as the app. */
  bulkSubmit(key: string, transitionId: string): Promise<HttpResult>;
  /** GET bulk/queue/{taskId}, as the app. */
  bulkProgress(taskId: string): Promise<HttpResult>;
}

export const BULK_POLL_MAX = 6;
export const BULK_POLL_DELAY_MS = 1500;
const BULK_TERMINAL = ['COMPLETE', 'FAILED', 'CANCELLED', 'DEAD'];
const KEY_RE = /^[A-Z][A-Z0-9_]*-\d+$/;

function parse(text: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Pick the transition id whose target status is a Done name from the bulk "available transitions" response. */
export function pickBulkDoneTransition(text: string): string | null {
  const avail = parse(text).availableTransitions;
  for (const group of Array.isArray(avail) ? avail : []) {
    const ts = (group as { transitions?: unknown }).transitions;
    for (const t of Array.isArray(ts) ? ts : []) {
      const o = t as { transitionId?: unknown; to?: { statusName?: unknown } };
      const name = typeof o.to?.statusName === 'string' ? o.to.statusName : '';
      if ((typeof o.transitionId === 'number' || typeof o.transitionId === 'string') && DONE_NAMES.some((n) => same(n, name))) {
        return String(o.transitionId);
      }
    }
  }
  return null;
}

/** The request body for POST bulk/issues/transition (one issue, one transition, no notification email). */
export function buildBulkTransitionBody(key: string, transitionId: string): string {
  return JSON.stringify({ bulkTransitionInputs: [{ selectedIssueIdsOrKeys: [key], transitionId }], sendBulkNotification: false });
}

/**
 * "Bulk-close probe ticket" (admin only): Kestrel, as the scripted actor, moves ONE probe ticket into Done through Jira's bulk
 * transition endpoint, so the validator can refuse it on the bulk path. Reports every HTTP status and per-issue error verbatim.
 */
export async function bulkCloseProbe(
  j: KestrelBulkJira,
  rawKey: string,
  opts: { sleep?: (ms: number) => Promise<void>; maxPolls?: number } = {},
): Promise<ActionResult> {
  const fail = (message: string): ActionResult => ({ ok: false, message, worked: 0, refused: [] });
  if (!(await j.isAdmin().catch(() => false))) return fail('Only a Jira administrator (ADMINISTER permission) can run the bulk-close probe.');
  const key = rawKey.trim().toUpperCase();
  if (!KEY_RE.test(key)) return fail('Enter exactly one issue key, such as HELP-61.');

  const avail = await j.bulkAvailableTransitions(key);
  const lines = [`GET bulk/issues/transition: HTTP ${avail.status}`];
  if (!avail.ok) return fail([...lines, avail.text].join('\n'));
  const tid = pickBulkDoneTransition(avail.text);
  if (!tid) return fail([...lines, `No bulk transition to ${DONE_NAMES.join('/')} is available for ${key}. Jira said: ${avail.text}`].join('\n'));

  const sub = await j.bulkSubmit(key, tid);
  lines.push(`POST bulk/issues/transition (transition ${tid}): HTTP ${sub.status}`, sub.text);
  const taskId = parse(sub.text).taskId;
  if (!sub.ok || typeof taskId !== 'string' || !taskId) return fail(lines.join('\n'));

  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const polls = opts.maxPolls ?? BULK_POLL_MAX;
  let last: HttpResult | null = null;
  let status = '';
  for (let i = 0; i < polls; i++) {
    if (i > 0) await sleep(BULK_POLL_DELAY_MS);
    last = await j.bulkProgress(taskId);
    status = typeof parse(last.text).status === 'string' ? (parse(last.text).status as string) : '';
    lines.push(`GET bulk/queue/${taskId} (poll ${i + 1} of ${polls}): HTTP ${last.status}${status ? ` ${status}` : ''}`);
    if (!last.ok || BULK_TERMINAL.includes(status)) break;
  }
  if (!last) return fail(lines.join('\n'));
  lines.push(last.text);
  if (!last.ok || !BULK_TERMINAL.includes(status)) {
    lines.push(`Task ${taskId} had not finished after ${polls} check(s); look at it again later (GET bulk/queue/${taskId}).`);
    return fail(lines.join('\n'));
  }
  const prog = parse(last.text);
  const failed = prog.failedAccessibleIssues && typeof prog.failedAccessibleIssues === 'object' ? (prog.failedAccessibleIssues as Record<string, unknown>) : {};
  const refused = Object.entries(failed).map(([issue, why]) => ({ issue, reason: Array.isArray(why) ? why.map(String).join(' ') : String(why) }));
  const processed = Array.isArray(prog.processedAccessibleIssues) ? prog.processedAccessibleIssues.length : 0;
  const invalid = typeof prog.invalidOrInaccessibleIssueCount === 'number' ? prog.invalidOrInaccessibleIssueCount : 0;
  const ok = status === 'COMPLETE' && refused.length === 0 && invalid === 0 && processed > 0;
  return { ok, message: lines.join('\n'), worked: processed, refused };
}
