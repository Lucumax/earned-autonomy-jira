// Forge entry points. Handler names are referenced from manifest.yml:
//   validator    -> jira:workflowValidator function
//   onIssueEvent -> trigger (avi:jira:updated:issue, avi:jira:assigned:issue)
//   reconcile    -> scheduledTrigger
//   handler      -> resolver used by the project page, issue panel and admin page
import Resolver from '@forge/resolver';
import { forgeKv } from './forge/kv';
import { forgeJira } from './forge/jira';
import { Store } from './forge/store';
import { runValidator, type ValidatorPayload, type ValidatorResult } from './forge/validator';
import { handleIssueEvent } from './forge/triggers';
import { runReconcile } from './forge/reconcile';
import { getPanel, getRoster, panelAction, type ResolverContext } from './forge/resolvers';
import { adminAction, adminView, type AdminRequest } from './forge/admin';
import { forgeBrowse, forgeReadKv } from './forge/readonly';
import { runWhoCanClose, runWhyRefused } from './forge/tools';

const deps = () => ({ store: new Store(forgeKv()), jira: forgeJira(), now: () => Date.now() });

export const validator = async (payload: ValidatorPayload): Promise<ValidatorResult> => {
  try {
    return await runValidator(deps(), payload);
  } catch (err) {
    // Anything unexpected is refused with a reason (never silently allowed), and printed: the log is the record (F8).
    console.log(`[earned-autonomy] decision ${JSON.stringify({ issue: payload?.issue?.key ?? '', closer: payload?.user?.accountId ?? null, pass: false, code: 'ERROR', error: err instanceof Error ? err.message.slice(0, 120) : 'unknown' })}`);
    return { result: false, errorMessage: 'Earned Autonomy could not decide this close right now. Try again shortly.' };
  }
};

export const onIssueEvent = async (event: unknown): Promise<void> => {
  const r = await handleIssueEvent(deps(), event);
  if (r.note) console.log(`[earned-autonomy] ${r.note}`);
};

export const reconcile = async (): Promise<void> => {
  const r = await runReconcile(deps());
  console.log(`[earned-autonomy] reconcile checked ${r.issuesChecked}, wrote ${r.appended}, complete ${r.complete}${r.failed.length ? `, unreadable ${r.failed.join(' ')}` : ''}`);
};

// The two read-only tools (amendment A4). Separate handlers, no shared dispatch. Each takes the action payload and the
// second Forge argument, reads without writing, and returns text. They never call the validator or any decision code.
const toolDeps = () => ({ kv: forgeReadKv(), browse: forgeBrowse(), now: () => Date.now() });
export const whoCanClose = (payload: unknown, context?: unknown): Promise<string> => runWhoCanClose(toolDeps(), payload, context);
export const whyRefused = (payload: unknown, context?: unknown): Promise<string> => runWhyRefused(toolDeps(), payload, context);

const resolver = new Resolver();
type Req = { payload: unknown; context: ResolverContext };
resolver.define('getRoster', ({ payload, context }: Req) => getRoster(deps(), context, (payload ?? {}) as { timeZone?: unknown }));
resolver.define('getPanel', ({ payload, context }: Req) => getPanel(deps(), context, (payload ?? {}) as { issueKey?: unknown; timeZone?: unknown }));
resolver.define('panelAction', ({ payload, context }: Req) => panelAction(deps(), context, (payload ?? {}) as Record<string, unknown>));
resolver.define('adminView', ({ context }: Req) => adminView(deps(), context));
resolver.define('adminAction', ({ payload, context }: Req) => adminAction(deps(), context, payload as AdminRequest));
export const handler = resolver.getDefinitions();
