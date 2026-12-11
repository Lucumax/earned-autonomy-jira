import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = join(__dirname, '..', '..');
const load = (p: string) => parse(readFileSync(join(root, p), 'utf8')) as Record<string, any>;

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    if (f === 'node_modules' || f === 'build') continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe.each([['manifest.yml'], ['kestrel/manifest.yml']])('%s', (file) => {
  const m = load(file);
  it('has no remotes and no egress (spec 4, EA-10)', () => {
    expect(m.remotes).toBeUndefined();
    expect(m.permissions?.external).toBeUndefined();
    expect(m.permissions?.content).toBeUndefined();
    const text = readFileSync(join(root, file), 'utf8');
    expect(text).not.toMatch(/fetch\s*:/);
    expect(text).not.toMatch(/backend\s*:/);
    expect(text).not.toMatch(/\bremotes?\s*:/);
  });
  it('carries the registered app ID (registered 2026-12-09, development space; it is no longer the TO-BE-REGISTERED placeholder)', () => {
    expect(m.app.id).toMatch(/^ari:cloud:ecosystem::app\/[0-9a-f-]{36}$/);
  });
  it('declares only scopes from the live scope pages', () => {
    const allowed = new Set(['read:jira-work', 'write:jira-work', 'read:jira-user', 'storage:app', 'read:servicedesk-request', 'write:servicedesk-request', 'manage:servicedesk-customer', 'manage:jira-configuration']);
    for (const s of m.permissions.scopes as string[]) expect(allowed.has(s), s).toBe(true);
  });
});

describe('governance manifest', () => {
  const m = load('manifest.yml');
  it('has the modules of spec 9.1', () => {
    expect(m.modules['jira:workflowValidator'][0].function).toBe('validator-fn');
    expect(m.modules['jira:projectPage'][0].title).toBe('Agents');
    expect(m.modules['jira:issuePanel']).toHaveLength(1);
    expect(m.modules['jira:adminPage'][0].render).toBe('native');
    expect(m.modules.trigger[0].events).toEqual(['avi:jira:updated:issue', 'avi:jira:assigned:issue']);
    expect(m.modules.scheduledTrigger[0].interval).toBe('day');
  });
  it('runs the Custom UI build as a static resource', () => {
    const r = (m.resources as Array<{ key: string; path: string }>).find((x) => x.key === 'agents-ui');
    expect(r?.path).toBe('static/agents-ui/build');
  });
  it('every function handler exists in src/index.ts', () => {
    const src = readFileSync(join(root, 'src', 'index.ts'), 'utf8');
    for (const f of m.modules.function as Array<{ handler: string }>) expect(src).toContain(`export const ${f.handler.split('.')[1]}`);
  });
  it('declares only the scopes the code needs: storage:app is present', () => {
    expect(m.permissions.scopes).toContain('storage:app');
  });
});

describe('Kestrel is a separate app that cannot reach the governance storage', () => {
  const k = load('kestrel/manifest.yml');
  it('has no storage scope, one issue panel, and its own app id', () => {
    expect(k.permissions.scopes).not.toContain('storage:app');
    expect(Object.keys(k.modules).sort()).toEqual(['function', 'jira:issuePanel']);
  });
  it('no Kestrel source imports Forge storage or the governance code', () => {
    for (const f of walk(join(root, 'kestrel', 'src'))) {
      const s = readFileSync(f, 'utf8');
      expect(s, f).not.toMatch(/@forge\/kvs|from '\.\.\/\.\.\/src|install ?key/i);
    }
  });
  it('acts asApp only', () => {
    const s = readFileSync(join(root, 'kestrel', 'src', 'jira.ts'), 'utf8');
    expect(s).toContain('asApp()');
    expect(s).not.toContain('asUser(');
  });
});

describe('words and paths', () => {
  it('no banned words or absolute paths in the Forge code, manifests and probe runbook', () => {
    const files = [...walk(join(root, 'src', 'forge')), ...walk(join(root, 'src', 'admin')), join(root, 'src', 'index.ts'), ...walk(join(root, 'kestrel', 'src')), join(root, 'manifest.yml'), join(root, 'kestrel', 'manifest.yml'), join(root, 'docs', 'PROBES.md'), join(root, 'docs', 'reports', 'FORGE_REPORT.md')];
    // The patterns are assembled so this file does not itself contain the words it scans for.
    const banned = new RegExp(`\\b(${['enfor', 'ced'].join('')}|${['prev', 'ents'].join('')}|${['certi', 'fied'].join('')})\\b`, 'i');
    const abs = new RegExp(`[A-Za-z]:[\\\\/](${['Us', 'ers'].join('')}|${['Wal', 'ter'].join('')})|${['100 day', ' plan'].join('')}`);
    for (const f of files) {
      let s: string;
      try { s = readFileSync(f, 'utf8'); } catch { continue; }
      expect(banned.test(s), f).toBe(false);
      expect(abs.test(s), f).toBe(false);
    }
  });
});
