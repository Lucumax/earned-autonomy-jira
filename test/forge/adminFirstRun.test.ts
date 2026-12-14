// Design pass D1: the admin page on an empty site. One primary button, inside the quick-start step that is next; a plain next action
// above the setup check; no duplicate path lines. Rendered with a stubbed @forge/react (as kestrelPanel.test.ts does).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setupHint } from '../../src/admin/setupHint';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adminView } from '../../src/forge/admin';
import { defaultConfig } from '../../src/forge/config';
import { PEOPLE } from '../../src/engine';
import { makeEnv } from './helpers';

const forge = vi.hoisted(() => ({ root: null as unknown, invoke: null as unknown as (name: string, payload?: unknown) => Promise<unknown> }));
vi.mock('@forge/react', async () => {
  const React = await import('react');
  const el = (name: string) => (props: Record<string, unknown>) => {
    const { children, ...rest } = props;
    return React.createElement(name, rest, children as never);
  };
  const names = ['Box', 'Button', 'Heading', 'Inline', 'Lozenge', 'SectionMessage', 'Select', 'Stack', 'Text', 'Textfield', 'Strong', 'Em', 'List', 'ListItem'];
  const o: Record<string, unknown> = { default: { render: (n: unknown) => { forge.root = n; } }, useForm: () => ({ register: (k: string) => ({ name: k }), getValues: () => '' }) };
  for (const n of names) o[n] = el(n);
  return o;
});
vi.mock('@forge/bridge', () => ({ invoke: (n: string, p?: unknown) => forge.invoke(n, p), view: { refresh: async () => undefined } }));
const TR: any = createRequire(import.meta.url)('react-test-renderer');
type Node = { type: string; props: Record<string, unknown>; children: Array<Node | string> | null };
const out = (n: Node | string, d = 0): string[] => {
  if (typeof n === 'string') return ['  '.repeat(d) + n];
  const p = n.props;
  const tag = n.type === 'Heading' ? `# ${n.type}` : n.type;
  const attrs = ['appearance', 'title', 'placeholder', 'isDisabled'].filter((k) => p[k] !== undefined).map((k) => `${k}=${String(p[k])}`).join(' ');
  return [`${'  '.repeat(d)}<${tag}${attrs ? ' ' + attrs : ''}>`, ...(n.children ?? []).flatMap((c) => out(c, d + 1))];
};
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; });
const find = (n: Node | string, pred: (x: Node) => boolean): Node[] => (typeof n === 'string' ? [] : [...(pred(n) ? [n] : []), ...(n.children ?? []).flatMap((c) => find(c, pred))]);
const textOf = (n: Node | string | null): string => (n === null ? '' : typeof n === 'string' ? n : (n.children ?? []).map(textOf).join(''));

async function mountFresh(tweak?: (v: any) => void) {
  const env = await makeEnv(defaultConfig());
  const v = await adminView(env.deps, { accountId: PEOPLE.nora, extension: { type: 'jira:adminPage' } });
  tweak?.(v);
  forge.invoke = async () => v;
  forge.root = null;
  vi.resetModules();
  await import('../../src/admin/index');
  let r: any;
  await TR.act(async () => { r = TR.create(forge.root); });
  await TR.act(async () => { await new Promise((x) => setTimeout(x, 10)); });
  return { v, tree: r.toJSON() as Node };
}

describe('admin page, empty site', () => {
  it('has exactly one primary button, and it is Load demo data inside the NEXT step', async () => {
    const { tree } = await mountFresh();
    const primaries = find(tree, (n) => n.type === 'Button' && n.props.appearance === 'primary');
    expect(primaries.map((b) => textOf(b))).toEqual(['Load demo data']);
    const next = find(tree, (n) => n.type === 'SectionMessage' && String(n.props.title).startsWith('1. '));
    expect(next).toHaveLength(1);
    expect(find(next[0]!, (n) => n.type === 'Button').map((b) => textOf(b))).toEqual(['Load demo data']);
    expect(textOf(next[0]!)).toContain('Kestrel app installed');
  });
  it('says what to do first above the setup check, with a count, and lists each path once', async () => {
    const { v, tree } = await mountFresh();
    const all = textOf(tree);
    const h = setupHint(v);
    expect(h.next).toContain('quick start step 1');
    expect(all).toContain(h.next);
    expect(all).toContain(`${h.passing} of ${h.total} checks pass.`);
    expect(all.split('Native Jira transition: not started').length - 1).toBe(1);
    expect(all.indexOf(h.next)).toBeLessThan(all.indexOf('Missing:'));
    if (process.env.DUMP_DIR) {
      const dir = 'docs/shots/bonus-design/' + process.env.DUMP_DIR;
      mkdirSync(dir, { recursive: true });
      writeFileSync(dir + '/admin_first_run_outline.txt', out(tree).join('\n'));
    }
  });
});

describe('admin page, every check passes but a quick start step is open (configured site)', () => {
  const allPass = (v: any) => {
    v.setup.items = v.setup.items.map((i: any) => ({ ...i, ok: true }));
    v.quickStart = v.quickStart.map((q: any) => (q.n === 3 ? { ...q, state: 'next', status: 'Not done' } : { ...q, state: 'done', status: 'Done' }));
  };
  it('does not show NEXT anywhere, and says the open step is optional', async () => {
    const { v, tree } = await mountFresh(allPass);
    expect(setupHint(v)).toMatchObject({ allClear: true, next: 'Every check passes.' });
    expect(find(tree, (n) => n.type === 'Lozenge').map((l) => textOf(l))).not.toContain('NEXT');
    expect(find(tree, (n) => n.type === 'Lozenge').map((l) => textOf(l))).toContain('OPTIONAL');
    expect(find(tree, (n) => n.type === 'Button' && n.props.appearance === 'primary')).toHaveLength(0);
    expect(textOf(tree)).toContain('3. Prepare the demo workflow: Not done');
  });
});

describe('setupHint', () => {
  const base = { quickStart: [], setup: { coverageVerified: false, headline: '', paths: [], items: [{ ok: true, text: 'A fine.' }, { ok: false, text: 'First thing missing. Second sentence.' }, { ok: false, text: 'Other.' }] } } as any;
  it('names the first failing check, first sentence only, when the quick start is finished', () => {
    expect(setupHint(base)).toMatchObject({ passing: 1, total: 3, allClear: false, next: 'Next: First thing missing.' });
  });
  it('points at the quick-start step that is next, before any check', () => {
    const v = { ...base, quickStart: [{ n: 2, title: 'Add three request types', detail: '', state: 'next', status: '' }] };
    expect(setupHint(v).next).toBe('Do quick start step 2 first: Add three request types. Most lines below turn green as you go.');
  });
  it('is all clear when every check passes', () => {
    const v = { quickStart: [], setup: { items: [{ ok: true, text: 'x' }] } } as any;
    expect(setupHint(v)).toMatchObject({ allClear: true, next: 'Every check passes.' });
  });
});
