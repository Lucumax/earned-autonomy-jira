import api, { route } from '@forge/api';
import type { HttpResult, KestrelBulkJira } from './actions';

// Kept out of jira.ts on purpose: jira.ts is asApp-only (test/forge/manifest.test.ts). The one asUser call here only asks
// Jira whether the person who clicked holds ADMINISTER; it changes nothing.
interface Resp {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

const JSON_HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json' };
const httpResult = async (r: Resp): Promise<HttpResult> => ({ ok: r.ok, status: r.status, text: await r.text().catch(() => '') });

/** The bulk-close probe's calls. The admin check is asked of Jira as the clicking user; the bulk calls run as the app (Kestrel IS the scripted actor). */
export function forgeKestrelBulkJira(): KestrelBulkJira {
  return {
    async isAdmin() {
      const r = (await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`)) as Resp;
      if (!r.ok) return false;
      return rec(rec(rec(await r.json()).permissions).ADMINISTER).havePermission === true;
    },
    async bulkAvailableTransitions(key) {
      return httpResult((await api.asApp().requestJira(route`/rest/api/3/bulk/issues/transition?issueIdsOrKeys=${key}`, { headers: { Accept: 'application/json' } })) as Resp);
    },
    async bulkSubmit(key, transitionId) {
      return httpResult(
        (await api.asApp().requestJira(route`/rest/api/3/bulk/issues/transition`, {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify({ bulkTransitionInputs: [{ selectedIssueIdsOrKeys: [key], transitionId }], sendBulkNotification: false }),
        })) as Resp,
      );
    },
    async bulkProgress(taskId) {
      return httpResult((await api.asApp().requestJira(route`/rest/api/3/bulk/queue/${taskId}`, { headers: { Accept: 'application/json' } })) as Resp);
    },
  };
}
