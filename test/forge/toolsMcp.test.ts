// The rovo:mcp block (its own commit, so it can be reverted alone). Row 7e is not verified live (an admin switch and an OAuth consent are
// not mine to give), so the block ships off by default on a site. These tests pin what the manifest says; they prove nothing about a live client.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = join(__dirname, '..', '..');
const m = parse(readFileSync(join(root, 'manifest.yml'), 'utf8')) as Record<string, any>;

describe('rovo:mcp', () => {
  it('is one server that lists exactly the two read-only action keys, and every key is a GET action', () => {
    const mcp = m.modules['rovo:mcp'] as Array<{ key: string; name: string; tools: string[] }>;
    expect(mcp).toHaveLength(1);
    expect(mcp[0]?.tools).toEqual(['who-can-close', 'why-refused']);
    for (const t of mcp[0]?.tools ?? []) expect((m.modules.action as Array<{ key: string; actionVerb: string }>).find((a) => a.key === t)?.actionVerb).toBe('GET');
  });
  it('adds no scope', () => {
    expect(m.permissions.scopes).not.toContain('read:rovo');
    expect(m.permissions.external).toBeUndefined();
  });
});
