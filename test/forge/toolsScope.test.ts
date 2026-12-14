// Amendment A6 row B5: the core is untouched. Run against the production 2.1.0 tag (git tag production-2.1.0, commit 474ac65).
// The engine, the validator and every test file that existed at 2.1.0 are byte-identical; scopes and egress are as they were.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = join(__dirname, '..', '..');
const TAG = 'production-2.1.0';
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).replace(/\r/g, '');

describe('B5: untouched core, against production-2.1.0', () => {
  it('the tag is the 2.1.0 production build', () => {
    expect(git('rev-parse', '--short=7', `${TAG}^{commit}`).trim()).toBe('474ac65');
  });

  it('no file under src/engine, src/forge/validator.ts or test/ that existed at 2.1.0 was modified, renamed or deleted', () => {
    expect(git('diff', '--name-status', '--diff-filter=MDRTUXB', TAG, '--', 'src/engine', 'src/forge/validator.ts', 'test/').trim()).toBe('');
    // Only additions appear under those paths, and none under src/engine or validator.ts.
    const added = git('diff', '--name-status', '--diff-filter=A', TAG, '--', 'src/engine', 'src/forge/validator.ts', 'test/')
      .trim()
      .split('\n')
      .filter(Boolean);
    for (const line of added) expect(line, line).toMatch(/^A\s+test\/forge\/[A-Za-z0-9]+(\.test)?\.ts$/);
  });

  it('the files outside the core that changed since 2.1.0 are the expected ones', () => {
    const changed = git('diff', '--name-only', TAG, '--', 'src', 'manifest.yml', 'kestrel', 'static/agents-ui/src', 'package.json', 'package-lock.json').trim().split('\n').filter(Boolean);
    const allowed = new Set(['src/index.ts', 'src/forge/tools.ts', 'src/forge/readonly.ts', 'manifest.yml', 'static/agents-ui/src/payload.ts', 'src/admin/index.tsx', 'src/admin/setupHint.ts', 'static/agents-ui/src/theme.css', 'static/agents-ui/src/components/NeedsChart.tsx', 'src/forge/workflow.ts']);
    for (const f of changed) expect(allowed.has(f) || f.startsWith('src/rovo/'), f).toBe(true);
    expect(git('diff', '--name-only', TAG, '--', 'kestrel').trim()).toBe('');
  });

  it('scopes, remotes, egress and storage entities are the same as 2.1.0', () => {
    const then = parse(git('show', `${TAG}:manifest.yml`)) as Record<string, any>;
    const now = parse(readFileSync(join(root, 'manifest.yml'), 'utf8')) as Record<string, any>;
    expect(now.permissions).toEqual(then.permissions);
    expect(now.app.storage).toEqual(then.app.storage);
    expect(now.app.runtime).toEqual(then.app.runtime);
    expect(now.app.id).toBe(then.app.id);
    for (const m of [now, then]) {
      expect(m.remotes).toBeUndefined();
      expect(m.permissions.external).toBeUndefined();
    }
    // Every module that existed at 2.1.0 is unchanged; the new ones are the tools only.
    for (const k of Object.keys(then.modules).filter((k) => k !== 'function')) expect(now.modules[k], k).toEqual(then.modules[k]);
    const added = Object.keys(now.modules).filter((k) => !(k in then.modules));
    for (const k of added) expect(['action', 'rovo:agent', 'rovo:mcp'], k).toContain(k); // rovo:mcp is its own commit and may be reverted alone
    expect(added).toEqual(expect.arrayContaining(['action', 'rovo:agent']));
    const fnThen = (then.modules.function as Array<{ key: string }>).map((f) => f.key);
    const fnNow = (now.modules.function as Array<{ key: string }>).map((f) => f.key);
    expect(fnNow.filter((k) => !fnThen.includes(k)).sort()).toEqual(['tool-who-fn', 'tool-why-fn']);
    expect(fnThen.every((k) => fnNow.includes(k))).toBe(true);
  });
});
