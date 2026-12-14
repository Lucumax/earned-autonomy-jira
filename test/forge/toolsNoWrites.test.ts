// Amendment A6 row B2: zero attempted writes. The REAL storage and Jira adapters (forgeKv, forgeBrowse, and the real handlers exported
// from src/index.ts) run over instrumented Forge modules that COUNT every write call, so a write that a try/catch would swallow is still seen.
// Also the allowlist: the two files import and call no write function.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fx = vi.hoisted(() => ({
  data: new Map<string, unknown>(),
  secrets: new Map<string, unknown>(),
  head: undefined as unknown,
  /** Every call that could change storage, whatever happens to it afterwards. */
  kvWrites: [] as string[],
  kvReads: 0,
  /** Every Jira request: who made it, the method, and the path. */
  jira: [] as Array<{ who: 'user' | 'app'; method: string; path: string }>,
  /** Paths the caller may open (status 200). */
  allowed: new Set<string>(),
  /** The account `myself` answers with. */
  me: '',
}));

vi.mock('@forge/kvs', () => {
  class Filter {
    and() {
      return this;
    }
  }
  const FilterConditions = { equalTo: (v: unknown) => v, notExists: () => 'notExists' };
  const w = (what: string) => async () => {
    fx.kvWrites.push(what);
  };
  const query = () => {
    let prefix = '';
    const q = {
      where: (_f: string, c: { values: string[] }) => ((prefix = c.values[0] ?? ''), q),
      limit: () => q,
      cursor: () => q,
      getMany: async () => {
        fx.kvReads += 1;
        return { results: [...fx.data.entries()].filter(([k]) => k.startsWith(prefix)).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([key, value]) => ({ key, value })), nextCursor: undefined };
      },
    };
    return q;
  };
  const tx = () => {
    const t = {
      set: () => (fx.kvWrites.push('transact.set'), t),
      delete: () => (fx.kvWrites.push('transact.delete'), t),
      execute: async () => {
        fx.kvWrites.push('transact.execute');
      },
    };
    return t;
  };
  const kvs = {
    get: async (k: string) => (fx.kvReads++, fx.data.get(k)),
    getSecret: async (k: string) => (fx.kvReads++, fx.secrets.get(k)),
    set: w('set'),
    delete: w('delete'),
    setSecret: w('setSecret'),
    deleteSecret: w('deleteSecret'),
    batchSet: w('batchSet'),
    batchGet: async () => ({ successfulKeys: [], failedKeys: [] }),
    query,
    transact: tx,
    entity: () => ({
      get: async () => (fx.kvReads++, fx.head),
      set: w('entity.set'),
      delete: w('entity.delete'),
      query,
    }),
  };
  return { kvs, Filter, FilterConditions };
});

vi.mock('@forge/api', () => {
  const route = (s: TemplateStringsArray, ...v: unknown[]) => s.reduce((a, x, i) => a + x + (i < v.length ? String(v[i]) : ''), '');
  const make = (who: 'user' | 'app') => ({
    requestJira: async (path: string, opts?: { method?: string }) => {
      fx.jira.push({ who, method: opts?.method ?? 'GET', path });
      const bare = path.split('?')[0] as string;
      const ok = fx.allowed.has(bare);
      const body = bare.endsWith('/myself') ? { accountId: fx.me } : { key: bare.split('/').pop() };
      return { ok, status: ok ? 200 : 404, json: async () => body, text: async () => '' };
    },
  });
  return { route, default: { asUser: () => make('user'), asApp: () => make('app') }, getAppContext: () => ({ environmentAri: 'ari:cloud:ecosystem::environment/app-9/env-8' }) };
});

import { EventBuilder, PEOPLE, texts } from '../../src/engine';
import { whoCanClose, whyRefused } from '../../src/index';
import { forgeJira } from '../../src/forge/jira';
import { forgeKv } from '../../src/forge/kv';
import { Store } from '../../src/forge/store';
import { CANNOT_SEE_LINE, FAILURE_LINE, NO_CALLER_LINE, PEOPLE_LINE } from '../../src/forge/tools';
import { KESTREL, MAYA, T0, demoStoredConfig, earnedEvents, loadEvents, makeEnv } from './helpers';

const jiraPath = (k: string) => `/rest/api/3/issue/${k}`;
const projectPath = (k: string) => `/rest/api/3/project/${k}`;
const myselfPath = '/rest/api/3/myself';

/** Build a complete record with the in-memory double, then copy it into the instrumented Forge backend. */
async function seed(): Promise<void> {
  const env = await makeEnv(demoStoredConfig());
  const b = new EventBuilder(T0 + 60_000, 'DEMO', 'nw');
  b.reopen('HELP-1', PEOPLE.lin);
  await loadEvents(env, [...earnedEvents(), ...b.events]);
  await env.store.putDecision({ issue: 'HELP-41', closer: KESTREL, pass: false, code: 'LOST_TRUST:HELP-1', text: texts.lostTrustText('HELP-1', 'REOPEN', T0 + 60_000, 'UTC'), decisionRow: 7, at: T0 + 90_000 });
  await env.store.putDecision({ issue: 'HELP-42', closer: KESTREL, pass: true, code: 'TRUSTED', text: 'Trusted close', decisionRow: 5, at: T0 + 90_000 });
  fx.data = new Map([...env.kv.data.entries()]);
  fx.secrets = new Map([...env.kv.secrets.entries()]);
  fx.head = env.kv.head ? { ...env.kv.head } : undefined;
}

beforeEach(async () => {
  fx.kvWrites.length = 0;
  fx.kvReads = 0;
  fx.jira.length = 0;
  fx.me = MAYA;
  fx.allowed = new Set([myselfPath, projectPath('HELP'), jiraPath('HELP-41'), jiraPath('HELP-42')]);
  await seed();
  fx.kvWrites.length = 0; // seeding went through the in-memory double, not the instrumented backend; this is for clarity
});

const asker = (extra: Record<string, unknown> = {}) => ({ context: { accountId: MAYA }, ...extra });
const principal = { principal: { accountId: MAYA } };

/** The whole matrix: both tools, every kind of answer. */
async function runMatrix(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const t of ['VPN', 'hardware', 'Software', 'Printer', '', 'x'.repeat(200)]) out[`who:${t.slice(0, 12)}`] = await whoCanClose(asker({ requestType: t }), principal);
  for (const k of ['HELP-41', 'help-42', 'HELP-1', 'HELP-999', 'nonsense', '']) out[`why:${k}`] = await whyRefused(asker({ issueKey: k }), principal);
  out['who:no-caller'] = await whoCanClose({ requestType: 'VPN', accountId: MAYA });
  out['why:no-caller'] = await whyRefused({ issueKey: 'HELP-41', accountId: MAYA }, {});
  out['why:no-payload'] = await whyRefused(undefined, undefined);
  return out;
}

describe('B2: zero attempted writes through the real adapters', () => {
  it('the instruments count writes: the existing read path that creates the install key is seen, and so is a Jira DELETE', async () => {
    fx.secrets.clear();
    await new Store(forgeKv()).installKey().catch(() => undefined); // the first-run write the tools must never reach (the mock keeps nothing, so the call then fails: the write is counted anyway)
    expect(fx.kvWrites).toContain('setSecret');
    fx.jira.length = 0;
    await forgeJira().deleteIssue('HELP-9');
    expect(fx.jira.some((c) => c.method !== 'GET')).toBe(true);
  });

  it('both tools over the whole matrix: no storage write, no Jira write, no app-level Jira call', async () => {
    const out = await runMatrix();
    expect(fx.kvWrites).toEqual([]);
    expect(fx.jira.length).toBeGreaterThan(0);
    expect(fx.jira.filter((c) => c.method !== 'GET')).toEqual([]);
    expect(fx.jira.filter((c) => c.who !== 'user')).toEqual([]);
    expect(fx.kvReads).toBeGreaterThan(0);
    // and the answers are the real ones, so the count of 0 is not an artefact of refusing everything
    expect(out['who:VPN']).toContain('Kestrel, VPN: Needs review again: another ticket was reopened by its requester');
    expect(out['who:VPN']?.endsWith(PEOPLE_LINE)).toBe(true);
    expect(out['why:HELP-41']).toContain('Needs review again: another ticket was reopened');
    expect(out['why:HELP-1']).toBe(CANNOT_SEE_LINE);
    expect(out['why:help-42']).toBe('No refusal is available in the latest saved decision for HELP-42.');
    expect(out['who:no-caller']).toBe(NO_CALLER_LINE);
  });

  it('stale, partial and unfinished storage and an unreadable Jira: still no write', async () => {
    // Stale: an event the head counts is missing from the listing.
    const ev = [...fx.data.keys()].find((k) => k.startsWith('ev#')) as string;
    const held = fx.data.get(ev);
    fx.data.delete(ev);
    expect(await whoCanClose(asker({ requestType: 'VPN' }), principal)).toBe(FAILURE_LINE);
    expect(await whyRefused(asker({ issueKey: 'HELP-41' }), principal)).toBe(FAILURE_LINE);
    fx.data.set(ev, held);
    // Unfinished: no install key, then nothing at all.
    fx.secrets.clear();
    expect(await whoCanClose(asker({ requestType: 'VPN' }), principal)).toBe(FAILURE_LINE);
    fx.data.clear();
    fx.head = undefined;
    expect(await whyRefused(asker({ issueKey: 'HELP-41' }), principal)).toBe(FAILURE_LINE);
    // Jira says no to everything (on a complete record).
    await seed();
    fx.allowed = new Set([myselfPath]);
    expect(await whoCanClose(asker({ requestType: 'VPN' }), principal)).toBe(CANNOT_SEE_LINE);
    expect(fx.kvWrites).toEqual([]);
    expect(fx.jira.filter((c) => c.method !== 'GET' || c.who !== 'user')).toEqual([]);
  });

  it('the tools do not run the gate: no transition, no label, no search is requested of Jira', async () => {
    await runMatrix();
    for (const c of fx.jira) expect(c.path, c.path).toMatch(/^\/rest\/api\/3\/(myself|project\/[A-Z]+|issue\/[A-Z]+-\d+\?fields=status)$/);
  });
});

const root = join(__dirname, '..', '..');
const code = (file: string) =>
  readFileSync(join(root, 'src', 'forge', file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/(^|\s)\/\/.*$/, ''))
    .join('\n');
const imports = (src: string) => [...src.matchAll(/import\s+(type\s+)?(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*'([^']+)'/g)].map((m) => ({ from: m[4] as string, typeOnly: Boolean(m[1]), names: [m[2], ...(m[3] ?? '').split(',')].map((n) => (n ?? '').trim().replace(/^type\s+/, '')).filter(Boolean) }));

describe('B2 allowlist: tools.ts and readonly.ts import and call no write function', () => {
  const tools = code('tools.ts');
  const readonly = code('readonly.ts');

  it('tools.ts imports only pure engine helpers, config types and the read-only helpers; no Forge module', () => {
    const allowed: Record<string, string[]> = {
      '../engine': ['cellKey', 'cellLine', 'formatClock', 'formatDate', 'hasTime', 'resolveTimeZone', 'texts', 'CellState', 'State'],
      '../../static/agents-ui/src/payload': ['agentSubmittedIssue'], // T1-FIX3: the one pure predicate the panel uses too
      './config': ['StoredConfig'],
      './readonly': ['readLatestDecision', 'readProjectKey', 'readRecord', 'Browse', 'ReadKv'],
    };
    const found = imports(tools);
    expect(found.length).toBe(Object.keys(allowed).length);
    for (const i of found) {
      expect(Object.keys(allowed), i.from).toContain(i.from);
      for (const n of i.names) expect(allowed[i.from], `${n} from ${i.from}`).toContain(n);
    }
    expect(tools).not.toMatch(/@forge\//);
  });

  it('readonly.ts imports only the Forge API (reads), the engine fold, config, the adapter and the key names', () => {
    const allowed: Record<string, string[]> = {
      '@forge/api': ['api', 'route'],
      '../engine': ['deriveState', 'normalizeEvents', 'State'],
      './config': ['defaultConfig', 'engineConfig', 'StoredConfig'],
      './kv': ['forgeKv', 'listingDigest', 'Head', 'KvLike'],
      './gate': ['Hold'],
      './store': ['K'],
    };
    const found = imports(readonly);
    expect(found.length).toBe(Object.keys(allowed).length);
    for (const i of found) {
      expect(Object.keys(allowed), i.from).toContain(i.from);
      for (const n of i.names) expect(allowed[i.from], `${n} from ${i.from}`).toContain(n);
    }
  });

  it('neither file calls or names a write: storage writes, Jira non-GET or app-level calls, the gate, or any helper known to write', () => {
    const banned: RegExp[] = [
      /\b(kv|kvs|store|tx|entity|deps\.kv)\s*(\([^)]*\))?\s*\.(set|delete|commit|setIfAbsent|setSecret|setSecretIfAbsent|deleteSecret|transact|selfTest|batchSet|execute)\s*\(/,
      /\.(commit|setIfAbsent|setSecret|setSecretIfAbsent|deleteSecret|transact|selfTest|batchSet|execute)\s*\(/,
      /\basApp\b/,
      /\bmethod\s*:/,
      /\b(POST|PUT|PATCH|DELETE)\b/,
      /\b(decideTransition|runValidator|scrub|takeDecision|findDecision|cacheUser|ensureViewerName|logDecision|putDecision|appendEvents|deleteEvents|mutate|rebuild|updateConfig|saveConfig|casWrite|logBypass|audit)\b/,
      /\binstallKey\s*\(/,
      /\bnew Store\b|\bimport\s*\{[^}]*\bStore\b/,
      /\bfetch\b|\bremotes?\b/,
    ];
    for (const [name, src] of [['tools.ts', tools], ['readonly.ts', readonly]] as const) for (const re of banned) expect(src, `${name} ${re}`).not.toMatch(re);
    // readonly.ts has no use for a Map or object write either: it holds no `.set(` or `.delete(` at all.
    expect(readonly).not.toMatch(/\.(set|delete)\s*\(/);
  });

  it('src/index.ts wires the two tools through the read-only adapters only', () => {
    const idx = readFileSync(join(root, 'src', 'index.ts'), 'utf8');
    const block = idx.slice(idx.indexOf('const toolDeps'), idx.indexOf('const resolver'));
    expect(block).toContain('forgeReadKv()');
    expect(block).toContain('forgeBrowse()');
    expect(block).not.toMatch(/forgeKv\(|forgeJira\(|new Store|deps\(\)/);
    expect(idx).toContain('export const whoCanClose');
    expect(idx).toContain('export const whyRefused');
  });
});
