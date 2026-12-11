import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { bulkCloseProbe, retryQueue, startWork, tryClose } from './actions';
import { forgeKestrelBulkJira } from './bulkJira';
import { forgeKestrelJira } from './jira';

const resolver = new Resolver();
// The issue key comes from the panel's Forge context, not from anything typed.
const issueKeyOf = (context: { extension?: { issue?: { key?: string } } }): string => context.extension?.issue?.key ?? '';

// The tickets earlier calls of one press already tried, handed back by the panel so this call carries on after them.
const KEY_RE = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;
const skipOf = (payload: { attempted?: unknown } | undefined): string[] =>
  Array.isArray(payload?.attempted) ? (payload.attempted as unknown[]).filter((k): k is string => typeof k === 'string' && KEY_RE.test(k)).slice(0, 500) : [];

resolver.define('startWork', ({ payload }: { payload?: { attempted?: unknown } }) => startWork(forgeKestrelJira(), Date.now, skipOf(payload)));
resolver.define('tryClose', ({ context }: { context: { extension?: { issue?: { key?: string } } } }) => {
  const key = issueKeyOf(context);
  return key ? tryClose(forgeKestrelJira(), key) : { ok: false, message: 'No ticket in context.', worked: 0, refused: [] };
});
// Probe 2 aid: Kestrel's own account ID, to paste into the roster on the governance app's admin page.
resolver.define('whoAmI', async () => {
  const r = await api.asApp().requestJira(route`/rest/api/3/myself`);
  if (!r.ok) return { accountId: null, displayName: null };
  const j = (await r.json()) as { accountId?: string; displayName?: string };
  return { accountId: j.accountId ?? null, displayName: j.displayName ?? null };
});
// Setup-check bulk probe (admin only; the ADMINISTER check runs server-side inside bulkCloseProbe). The key is typed in the panel,
// or defaults to the ticket the panel is open on.
resolver.define('bulkCloseProbe', ({ payload, context }: { payload?: { key?: unknown }; context: { extension?: { issue?: { key?: string } } } }) => {
  const typed = typeof payload?.key === 'string' ? payload.key.trim() : '';
  return bulkCloseProbe(forgeKestrelBulkJira(), typed || issueKeyOf(context));
});
resolver.define('retryQueue', ({ payload }: { payload?: { attempted?: unknown } }) => retryQueue(forgeKestrelJira(), Date.now, skipOf(payload)));
export const handler = resolver.getDefinitions();
