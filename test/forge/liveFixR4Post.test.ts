// R4 4: the lease is checked immediately before each POST, the retry without a description included (src/forge/jira.ts createRequest).
import { describe, expect, it, vi } from 'vitest';

const calls: Array<{ method: string; path: string }> = [];
vi.mock('@forge/api', () => {
  const route = (s: TemplateStringsArray, ...v: unknown[]) => s.reduce((a, p, i) => a + p + (v[i] ?? ''), '');
  const call = async (path: string, init?: { method?: string }) => {
    calls.push({ method: init?.method ?? 'GET', path });
    if (path === '/rest/servicedeskapi/request') {
      return { ok: false, status: 400, json: async () => ({ errorMessage: "Field 'description' is not valid for this request type" }), text: async () => '' };
    }
    return { ok: true, status: 200, json: async () => ({}), text: async () => '{}' };
  };
  return { route, default: { asApp: () => ({ requestJira: call }), asUser: () => ({ requestJira: call }) } };
});
import { forgeJira } from '../../src/forge/jira';

describe('R4 4: a check before each POST', () => {
  const args = { serviceDeskId: '1', requestTypeId: '2', summary: 's', description: 'd' };
  it('4a: when the first POST is refused slowly and the lease is then low, the retry POST is not sent', async () => {
    calls.length = 0;
    let n = 0;
    const beforePost = () => { n += 1; if (n === 2) throw new Error('lease low'); };
    await expect(forgeJira().createRequest({ ...args, beforePost })).rejects.toThrow('lease low');
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(n).toBe(2);
  });
  it('4b: with enough lease both POSTs go out', async () => {
    calls.length = 0;
    const r = await forgeJira().createRequest({ ...args, beforePost: () => undefined });
    expect(r.ok).toBe(false);
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
  });
});
