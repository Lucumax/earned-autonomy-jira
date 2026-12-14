// The two read-only tools for the Rovo agent and the MCP server (amendment A4):
//   who-can-close  (requestType)  each agent's status for that request type
//   why-refused    (issueKey)     the latest saved refusal for a ticket
//
// Every sentence is engine text (src/engine/text.ts, explain.ts) or a fixed string below. Nothing here decides anything, writes anything
// or reaches the gate: reads come from readonly.ts, and the only Jira calls are caller-scoped GETs (Browse). No LLM, no remote.

import { cellKey, cellLine, formatClock, formatDate, hasTime, resolveTimeZone, texts, type CellState, type State } from '../engine';
import { agentSubmittedIssue } from '../../static/agents-ui/src/payload';
import type { StoredConfig } from './config';
import { readLatestDecision, readProjectKey, readRecord, type Browse, type ReadKv } from './readonly';

export interface ToolDeps {
  kv: ReadKv;
  browse: Browse;
  now: () => number;
}

export const FAILURE_LINE = 'I cannot read the record right now.';
export const CANNOT_SEE_LINE = "You can't see that ticket.";
export const NO_CALLER_LINE = 'I cannot tell who is asking, so I cannot answer.';
export const ASK_TYPE_LINE = 'Tell me which request type.';
export const ASK_KEY_LINE = 'Tell me a ticket key.';
export const NO_AGENTS_LINE = 'No agents are on the roster yet.';
export const PEOPLE_LINE = 'People close as usual; listed reviewers approve.';
export const noRefusalLine = (key: string): string => `No refusal is available in the latest saved decision for ${key}.`;
/** The one reason a loss of trust gets while the ticket it names has no saved bound-agent decision (T1-FIX2): no ticket key, no draw. */
export const GENERIC_LOSS_REASON = 'Needs review again: a reviewer sent work back.';
export const REFUSAL_TAIL = 'This is the latest agent decision on record; later closes by people are not listed here.';

const KEY_RE = /^[A-Z][A-Z0-9_]*-\d+$/;
/** A ticket key in any letter case: Jira keys are case-insensitive, so a lowercase one in saved text is a key too. */
const KEY_IN_TEXT = /\b[A-Za-z][A-Za-z0-9_]*-\d+\b/g;
/** Account IDs as Atlassian prints them: 24 hex, or "123456:uuid", or an ARI. */
const ID_IN_TEXT = /\b(?:[0-9a-f]{24}|\d{5,7}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b|\bari:\S+/gi;
const EMAIL_IN_TEXT = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*/g;
const MAX_REFERENCE_CHECKS = 12;
const MAX_INPUT = 80;

const obj = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : null);

/**
 * The caller: the server-side principal in the Forge function context (the second handler argument, `principal.accountId`; probe 7b).
 * `payload.context.accountId` is never enough on its own, and when it is present and differs from the principal there is no caller.
 * Any account ID among the inputs is never read.
 */
export function callerOf(payload: unknown, second: unknown): string | null {
  const principal = obj(obj(second)?.principal)?.accountId;
  if (typeof principal !== 'string') return null;
  const id = principal.trim();
  if (id.length === 0 || id.length > 128) return null;
  const fromContext = obj(obj(payload)?.context)?.accountId;
  if (fromContext !== undefined && fromContext !== null && (typeof fromContext !== 'string' || fromContext.trim() !== id)) return null;
  return id;
}

/** Before any other read: the `asUser()` session must be the same account as the principal (one GET of `myself`, HTTP 200). */
async function verifyCaller(deps: ToolDeps, payload: unknown, second: unknown): Promise<boolean> {
  const caller = callerOf(payload, second);
  if (caller === null) return false;
  const me = await deps.browse.myself().catch(() => null);
  return me === caller;
}

/** A tool input as a short trimmed string, or null. */
function inputOf(payload: unknown, name: string): string | null {
  const v = obj(payload)?.[name];
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 && t.length <= MAX_INPUT ? t : null;
}

/**
 * A name that is safe to print: not an email, an account ID or empty. Anything else falls back to a plain word. `id` is the account the name
 * belongs to: a display name equal to its own account ID is an ID however it is shaped (an opaque one has no colon), so it falls back too.
 */
function safeName(name: unknown, fallback: string, id?: string): string {
  if (typeof name !== 'string') return fallback;
  const t = name.trim();
  if (t.length === 0 || t.length > 80 || t === id || t.match(EMAIL_IN_TEXT) !== null || t.match(ID_IN_TEXT) !== null) return fallback;
  return t;
}

/**
 * The complete, sanitised names map (A13.5): every account ID the settings or the state mention maps to a name that is safe to print
 * (a roster agent by its name, anyone else by the saved name or "a person"). `ids` is the same book for scrubbing text.
 */
function nameBook(cfg: StoredConfig, state: State): { name: (id: string) => string; ids: Map<string, string>; names: Record<string, string> } {
  const agents = new Map(state.roster.map((a) => [a.id, safeName(a.displayName, 'an agent', a.id)] as const));
  const name = (id: string): string => agents.get(id) ?? safeName(cfg.names[id], 'a person', id);
  const known = new Set<string>([
    ...Object.keys(cfg.names),
    ...agents.keys(),
    ...cfg.granters,
    ...cfg.admins,
    ...cfg.allowlist,
    ...Object.values(cfg.reviewers).flat(),
    ...state.grants.map((g) => g.grantedBy),
    ...state.evidence.flatMap((e) => [e.closer, e.requesterId, e.worker]),
    ...Object.values(state.bindings).flatMap((b) => [b.requesterId, b.worker]),
  ].filter((id): id is string => typeof id === 'string' && id.length > 0));
  const ids = new Map<string, string>();
  const names: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const id of known) {
    ids.set(id, name(id));
    names[id] = name(id);
  }
  // An account ID the engine meets that is in no list still reads "a person", never itself.
  const complete = new Proxy(names, { get: (t, k) => (typeof k === 'string' ? (Object.hasOwn(t, k) ? t[k] : 'a person') : undefined), has: () => true });
  return { name, ids, names: complete };
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Text that is already rendered (a saved refusal, an engine line): emails and account IDs out, known IDs by name. */
function scrubText(text: string, ids: Map<string, string>): string {
  let out = text.replace(EMAIL_IN_TEXT, 'a person');
  const longestFirst = [...ids.keys()].filter((id) => id.length > 0).sort((a, b) => b.length - a.length);
  for (const id of longestFirst) out = out.replace(new RegExp(`(?<![A-Za-z0-9_:.-])${escapeRe(id)}(?![A-Za-z0-9_:-])`, 'g'), () => ids.get(id) as string);
  return out.replace(ID_IN_TEXT, 'a person');
}

/** A browse check that throws, or comes back under another key (a moved issue), is "no". */
const canBrowseIssue = async (deps: ToolDeps, key: string): Promise<boolean> => (await deps.browse.issue(key).catch(() => null)) === key;
const canBrowseProject = async (deps: ToolDeps, key: string): Promise<boolean> => (await deps.browse.project(key).catch(() => false)) === true;

/**
 * The reference filter (A4 line 5, A13.5). Emails and account IDs never appear, and a ticket key (any letter case) stays only if the
 * caller can browse that ticket; any other becomes "another ticket". `visible` carries answers across lines.
 */
export async function clean(text: string, deps: ToolDeps, ids: Map<string, string>, visible: Map<string, boolean>): Promise<string> {
  const out = scrubText(text, ids);
  for (const key of new Set((out.match(KEY_IN_TEXT) ?? []).map((k) => k.toUpperCase()))) {
    if (visible.has(key)) continue;
    visible.set(key, visible.size < MAX_REFERENCE_CHECKS ? await canBrowseIssue(deps, key) : false);
  }
  return out.replace(KEY_IN_TEXT, (key) => (visible.get(key.toUpperCase()) ? key.toUpperCase() : 'another ticket'));
}

/** The one place a tool turns anything unexpected into its failure line. Only a category is logged, never data. */
async function guarded(tool: string, run: () => Promise<{ text: string; outcome: string }>): Promise<string> {
  try {
    const r = await run();
    console.log(`[earned-autonomy] tool ${tool} ${r.outcome}`);
    return r.text;
  } catch {
    console.log(`[earned-autonomy] tool ${tool} unreadable`);
    return FAILURE_LINE;
  }
}

/**
 * Has the bound agent ITSELF submitted this ticket (T1-FIX3, spec 5.7 / A13.2)? Its own move to review, a close under its own name, or a saved gate decision
 * under its name. A person's close of a ticket bound to it is not a submission. The shared predicate is the panel's (payload.ts agentSubmittedIssue).
 */
async function hasAgentDecision(deps: ToolDeps, state: State, agentId: string, issue: string): Promise<boolean> {
  if (agentSubmittedIssue(state, agentId, issue)) return true;
  return (await readLatestDecision(deps.kv, issue.toUpperCase()).catch(() => null))?.closer === agentId;
}

const normalise = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');

export async function runWhoCanClose(deps: ToolDeps, payload: unknown, second?: unknown): Promise<string> {
  return guarded('who-can-close', async () => {
    if (!(await verifyCaller(deps, payload, second))) return { text: NO_CALLER_LINE, outcome: 'no-caller' };
    const asked = inputOf(payload, 'requestType');
    if (!asked) return { text: ASK_TYPE_LINE, outcome: 'bad-input' };
    // The caller's project check runs before the log is read: the settings alone name the project.
    const project = await readProjectKey(deps.kv);
    if (project === null) return { text: FAILURE_LINE, outcome: 'unreadable' };
    if (!(await canBrowseProject(deps, project))) return { text: CANNOT_SEE_LINE, outcome: 'refused' };
    const { state, cfg, holds } = await readRecord(deps.kv, deps.now());
    if (cfg.sampleProjectKey !== project) return { text: FAILURE_LINE, outcome: 'unreadable' };
    const book = nameBook(cfg, state);
    const visible = new Map<string, boolean>();
    const matches = state.ticketTypes.filter((t) => normalise(t.name) === normalise(asked));
    if (matches.length === 0) {
      const known = state.ticketTypes.map((t) => t.name).join(', ');
      return { text: await clean(`I do not know that request type. Known types: ${known}.`, deps, book.ids, visible), outcome: 'unknown-type' };
    }
    if (matches.length > 1) {
      const both = matches.map((t) => t.name).join(', ');
      return { text: await clean(`More than one request type has that name: ${both}. Ask again with the exact name.`, deps, book.ids, visible), outcome: 'ambiguous-type' };
    }
    const type = matches[0] as State['ticketTypes'][number];
    if (state.roster.length === 0) return { text: NO_AGENTS_LINE, outcome: 'answered' };
    const zone = resolveTimeZone(cfg.timeZone);
    const lines: string[] = [];
    for (const agent of state.roster) {
      const dep = state.currentDeployments[agent.id] ?? '';
      const key = cellKey(agent.id, dep, type.id);
      const agentName = safeName(agent.displayName, 'an agent', agent.id);
      let cell: CellState | undefined = state.cells[key];
      // A saved gate Hold (Jira did not say who changed a ticket) refuses this cell's closes, so it reads as Hold here, as the gate acts.
      if (cell && cell.status === 'TRUSTED' && holds[key] !== undefined) cell = { ...cell, status: 'HOLD', reasons: [{ code: 'HOLD_AUTHOR' }] };
      const version = state.deployments.find((d) => d.id === dep)?.version ?? agent.version;
      let line = cell ? cellLine(cell, agentName, type.name, state, book.names, version, zone) : `${agentName}, ${type.name}: ${texts.notTrustedText(agentName, type.name)}`;
      // A loss that names a ticket the bound agent never made a saved decision on says only that a reviewer sent work back: the engine's
      // specific reason (a ticket key, a spot check) would show which tickets were drawn before the agent has tried (T1-FIX2, fix 1).
      const lossIssues = cell && cell.status !== 'TRUSTED' ? [cell.lastLoss?.issue, ...cell.reasons.map((r) => r.issue)].filter((i): i is string => typeof i === 'string' && i.length > 0) : [];
      for (const issue of new Set(lossIssues)) {
        if (line.toUpperCase().includes(issue.toUpperCase()) && !(await hasAgentDecision(deps, state, agent.id, issue))) line = `${agentName}, ${type.name}: ${GENERIC_LOSS_REASON}`;
      }
      lines.push(await clean(line, deps, book.ids, visible));
    }
    return { text: [...lines, PEOPLE_LINE].join('\n'), outcome: 'answered' };
  });
}

export async function runWhyRefused(deps: ToolDeps, payload: unknown, second?: unknown): Promise<string> {
  return guarded('why-refused', async () => {
    if (!(await verifyCaller(deps, payload, second))) return { text: NO_CALLER_LINE, outcome: 'no-caller' };
    const asked = inputOf(payload, 'issueKey')?.toUpperCase() ?? null;
    if (!asked || !KEY_RE.test(asked)) return { text: ASK_KEY_LINE, outcome: 'bad-input' };
    // Only if Jira returns the very key that was asked for: a moved issue answers under its new key, and that is the can't-see line.
    if (!(await canBrowseIssue(deps, asked))) return { text: CANNOT_SEE_LINE, outcome: 'refused' };
    const { state, cfg, decision: last } = await readRecord(deps.kv, deps.now(), { issue: asked });
    if (!last || last.pass || last.text.length === 0) return { text: noRefusalLine(asked), outcome: 'no-refusal' };
    const book = nameBook(cfg, state);
    const closer = last.closer ? book.name(last.closer) : 'a person';
    if (last.closer) book.ids.set(last.closer, closer);
    const visible = new Map<string, boolean>([[asked, true]]);
    const gateText = (await clean(last.text, deps, book.ids, visible)).trim();
    const who = await clean(closer, deps, book.ids, visible);
    const zone = resolveTimeZone(cfg.timeZone);
    const when = last.at !== null && hasTime(last.at) ? `${formatDate(last.at, zone)} at ${formatClock(last.at, zone)}` : 'an unrecorded date';
    const sentence = /[.!?]$/.test(gateText) ? gateText : `${gateText}.`;
    return { text: `On ${when}, ${who}'s close of ${asked} was refused: ${sentence} ${REFUSAL_TAIL}`, outcome: 'answered' };
  });
}
