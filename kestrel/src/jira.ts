import api, { route } from '@forge/api';
import type { KestrelJira, TicketNow, Transition } from './actions';

interface Resp {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** Jira's own words for a refusal. */
async function refusal(r: Resp): Promise<string> {
  const j = rec(await r.json().catch(() => ({})));
  const msgs = Array.isArray(j.errorMessages) ? (j.errorMessages as unknown[]).join(' ') : '';
  const errs = Object.values(rec(j.errors)).join(' ');
  return `${msgs} ${errs}`.trim() || `Jira refused (HTTP ${r.status}).`;
}

/** Every call is `asApp()`: Kestrel acts under its own app account (probe 2). */
export function forgeKestrelJira(): KestrelJira {
  let self: string | null = null;
  const selfId = async (): Promise<string | null> => {
    if (self === null) {
      const me = (await api.asApp().requestJira(route`/rest/api/3/myself`)) as Resp;
      const id = me.ok ? rec(await me.json()).accountId : null;
      if (typeof id !== 'string') return null;
      self = id;
    }
    return self;
  };
  const put = async (key: string, accountId: string) => {
    const r = (await api.asApp().requestJira(route`/rest/api/3/issue/${key}/assignee`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ accountId }),
    })) as Resp;
    return r.ok ? { ok: true, message: '' } : { ok: false, message: await refusal(r) };
  };
  return {
    selfId,
    async assignToSelf(key) {
      const id = await selfId();
      return id === null ? { ok: false, message: 'Kestrel could not read its own account.' } : put(key, id);
    },
    // The ticket itself, not a search: a search index lags behind a change by seconds.
    async readTicket(key): Promise<TicketNow | null> {
      const r = (await api.asApp().requestJira(route`/rest/api/3/issue/${key}?fields=assignee,labels`)) as Resp;
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`Jira read failed (HTTP ${r.status})`);
      const f = rec(rec(await r.json()).fields);
      const a = f.assignee;
      if (!('assignee' in f)) throw new Error('assignee missing from the response');
      const assigneeId = a === null ? null : typeof rec(a).accountId === 'string' ? (rec(a).accountId as string) : undefined;
      if (assigneeId === undefined) throw new Error('assignee has no account ID');
      return { assigneeId, labels: Array.isArray(f.labels) ? (f.labels as unknown[]).filter((x): x is string => typeof x === 'string') : [] };
    },
    async searchKeys(jql) {
      const out: string[] = [];
      let token: string | null = null;
      for (let i = 0; i < 20; i++) {
        const payload: Record<string, unknown> = { jql, maxResults: 100, fields: ['key'] };
        if (token) payload.nextPageToken = token;
        const r = (await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
        })) as Resp;
        if (!r.ok) break;
        const j = rec(await r.json());
        for (const it of Array.isArray(j.issues) ? j.issues : []) {
          const k = rec(it).key;
          if (typeof k === 'string') out.push(k);
        }
        token = typeof j.nextPageToken === 'string' ? j.nextPageToken : null;
        if (!token) break;
      }
      return out;
    },
    async getTransitions(key): Promise<Transition[]> {
      const r = (await api.asApp().requestJira(route`/rest/api/3/issue/${key}/transitions`)) as Resp;
      if (!r.ok) return [];
      const j = rec(await r.json());
      return (Array.isArray(j.transitions) ? j.transitions : []).map((t: unknown) => {
        const o = rec(t);
        return { id: String(o.id ?? ''), toName: String(rec(o.to).name ?? '') };
      });
    },
    async transition(key, id) {
      const r = (await api.asApp().requestJira(route`/rest/api/3/issue/${key}/transitions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ transition: { id } }),
      })) as Resp;
      if (r.ok) return { ok: true, message: '' };
      return { ok: false, message: await refusal(r) };
    },
  };
}
