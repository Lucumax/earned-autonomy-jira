import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { rolldown } from 'rolldown';
import { runGoldenPath } from '../../src/engine';

const root = fileURLToPath(new URL('../../', import.meta.url));
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
const engineFiles = walk(join(root, 'src/engine')).filter((f) => f.endsWith('.ts'));
const read = (f: string) => readFileSync(f, 'utf8');

describe('engine hygiene', () => {
  it('has files to scan', () => {
    expect(engineFiles.length).toBeGreaterThan(15);
  });

  it('src/engine has no node: imports, no Date.now, no randomness, no Node globals', () => {
    for (const f of engineFiles) {
      const src = read(f);
      const name = relative(root, f);
      expect(/from\s+['"]node:/.test(src), `${name}: node: import`).toBe(false);
      expect(/\brequire\(/.test(src), `${name}: require`).toBe(false);
      expect(/Date\.now\s*\(/.test(src), `${name}: Date.now`).toBe(false);
      expect(/new\s+Date\s*\(\s*\)/.test(src), `${name}: new Date()`).toBe(false);
      expect(/Math\.random/.test(src), `${name}: Math.random`).toBe(false);
      expect(/\bprocess\./.test(src), `${name}: process`).toBe(false);
      expect(/\bBuffer\b/.test(src), `${name}: Buffer`).toBe(false);
      expect(/\bTextEncoder\b|\bcrypto\./.test(src), `${name}: crypto or TextEncoder`).toBe(false);
    }
  });

  it('bundles for a browser and the golden path runs in a bare context with no Node globals', async () => {
    // rolldown ships with vitest; platform 'browser' fails the build on Node-only imports.
    const bundle = await rolldown({
      input: join(root, 'src/engine/index.ts'),
      platform: 'browser',
      logLevel: 'silent',
    });
    const out = await bundle.generate({ format: 'iife', name: 'Engine' });
    const code = out.output[0].code;
    const ctx = createContext({});
    const json = runInContext(`${code}\nJSON.stringify(Engine.runGoldenPath())`, ctx) as string;
    expect(json).toBe(JSON.stringify(runGoldenPath()));
    expect(runInContext('typeof process + typeof require + typeof Buffer', ctx)).toBe('undefinedundefinedundefined');
  });

  it('no banned words, absolute local paths, personal names or secrets in code, tests or the report', () => {
    const files = [...engineFiles, ...walk(join(root, 'test')), join(root, 'docs/reports/ENGINE_REPORT.md')].filter((f) => {
      if (f.endsWith('hygiene.test.ts')) return false; // it holds the patterns it scans for
      try {
        return statSync(f).isFile();
      } catch {
        return false;
      }
    });
    const banned = /\b(enforced|prevents|certified)\b/i;
    const paths = /[A-Za-z]:[\\/](Users|Walter)|\/Users\/|\/home\/\w|AppData/;
    const names = /\b(walter|ingem|guevara)\b/i;
    const secret = /(api[_-]?key|secret|token|password)\s*[:=]\s*['"][A-Za-z0-9+/=_-]{16,}['"]/i;
    for (const f of files) {
      const src = read(f);
      const name = relative(root, f);
      expect(banned.test(src), `${name}: banned word`).toBe(false);
      expect(paths.test(src), `${name}: absolute local path`).toBe(false);
      expect(names.test(src), `${name}: personal name`).toBe(false);
      expect(secret.test(src), `${name}: secret-looking value`).toBe(false);
    }
  });
});
