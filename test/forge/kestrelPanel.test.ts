// Finish R2 test gap 2: the Kestrel panel component itself, rendered. @forge/react is stubbed with plain elements (the real UI Kit
// only renders inside Forge) and @forge/bridge with a scripted invoke; react-test-renderer (present as a transitive dependency of the
// Forge packages) runs the component's own state, so what is asserted is what the component prints, in order.

import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const GATE = 'Needs review again: HELP-104 was reopened by its requester at 9:02 AM UTC.';

const forge = vi.hoisted(() => ({ root: null as unknown, invoke: null as unknown as (name: string, payload?: unknown) => Promise<unknown> }));

vi.mock('@forge/react', async () => {
  const React = await import('react');
  const el = (name: string) => (props: Record<string, unknown>) => {
    const { children, ...rest } = props;
    return React.createElement(name, rest, children as never);
  };
  return {
    default: { render: (node: unknown) => { forge.root = node; } },
    Button: el('Button'),
    Heading: el('Heading'),
    Inline: el('Inline'),
    Lozenge: el('Lozenge'),
    SectionMessage: el('SectionMessage'),
    Stack: el('Stack'),
    Text: el('Text'),
    Textfield: el('Textfield'),
  };
});
vi.mock('@forge/bridge', () => ({
  invoke: (name: string, payload?: unknown) => forge.invoke(name, payload),
  view: { refresh: async () => undefined },
}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const TR: any = createRequire(import.meta.url)('react-test-renderer');

type Node = { type: string; props: Record<string, unknown>; children: Array<Node | string> | null };
const textOf = (n: Node | string | null): string[] => (n === null ? [] : typeof n === 'string' ? [n] : (n.children ?? []).flatMap(textOf));
const find = (n: Node | string, pred: (x: Node) => boolean): Node[] =>
  typeof n === 'string' ? [] : [...(pred(n) ? [n] : []), ...(n.children ?? []).flatMap((c) => find(c, pred))];

async function mount() {
  forge.root = null;
  vi.resetModules();
  await import('../../kestrel/src/frontend/index');
  let r: { toJSON(): Node; root: unknown } | undefined;
  await TR.act(async () => {
    r = TR.create(forge.root);
  });
  return r!;
}
const lines = (r: { toJSON(): Node }) => textOf(r.toJSON());
const press = async (r: { toJSON(): Node }, label: string) => {
  const b = find(r.toJSON(), (n) => n.type === 'Button' && textOf(n).join('') === label)[0];
  expect(b, `a button labelled ${label}`).toBeDefined();
  await TR.act(async () => {
    await (b!.props.onClick as () => Promise<void>)();
  });
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  forge.invoke = async (name) => (name === 'whoAmI' ? { accountId: 'acct-kestrel' } : { ok: false, message: GATE, worked: 0, refused: [{ issue: 'HELP-104', reason: GATE }] });
});

describe('the Kestrel panel as rendered', () => {
  it('first render: buttons and a closed diagnostics toggle, no diagnostics, no result', async () => {
    const r = await mount();
    const t = lines(r);
    expect(t).toContain('Start work');
    expect(t).toContain('Show admin diagnostics');
    expect(t).not.toContain('Admin diagnostics');
    expect(t.join(' ')).not.toContain('Account ID');
    expect(find(r.toJSON(), (n) => n.type === 'SectionMessage')).toHaveLength(0);
  });

  it('after a refused close: the refusal text prints once, above the buttons, and diagnostics stay closed', async () => {
    const r = await mount();
    await press(r, 'Try to close');
    const t = lines(r);
    expect(t.filter((x) => x.includes(GATE))).toHaveLength(1);
    const msg = find(r.toJSON(), (n) => n.type === 'SectionMessage');
    expect(msg).toHaveLength(1);
    expect(msg[0]!.props).toMatchObject({ appearance: 'warning', title: "Kestrel can't close this ticket." });
    // The result section is the first thing after the header, before the buttons.
    const order = find(r.toJSON(), (n) => n.type === 'SectionMessage' || (n.type === 'Button' && textOf(n).join('') === 'Start work')).map((n) => n.type);
    expect(order).toEqual(['SectionMessage', 'Button']);
    expect(t.indexOf(GATE)).toBeLessThan(t.indexOf('Start work'));
    expect(t).not.toContain('Admin diagnostics');
  });

  it('diagnostics open only when asked, and below the buttons', async () => {
    const r = await mount();
    await press(r, 'Show admin diagnostics');
    const t = lines(r);
    expect(t).toContain('Admin diagnostics');
    expect(t).toContain('Hide admin diagnostics');
    expect(t.indexOf('Admin diagnostics')).toBeGreaterThan(t.indexOf('Start work'));
  });
});
