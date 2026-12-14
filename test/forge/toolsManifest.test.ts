// The Agent Manager (rovo:agent) and its two GET actions, as the manifest declares them (amendment A4).
// `forge lint` validates the shapes; these tests pin the contract: read-only verbs, separate functions, the prompt's rules.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { CANNOT_SEE_LINE, FAILURE_LINE } from '../../src/forge/tools';

const root = join(__dirname, '..', '..');
const m = parse(readFileSync(join(root, 'manifest.yml'), 'utf8')) as Record<string, any>;
const actions = m.modules.action as Array<Record<string, any>>;
const agent = (m.modules['rovo:agent'] as Array<Record<string, any>>)[0] as Record<string, any>;
const index = readFileSync(join(root, 'src', 'index.ts'), 'utf8');

describe('the two tool actions', () => {
  it('are exactly who-can-close and why-refused, both GET, each with its own function and handler', () => {
    expect(actions.map((a) => a.key)).toEqual(['who-can-close', 'why-refused']);
    expect(actions.map((a) => a.actionVerb)).toEqual(['GET', 'GET']);
    expect(actions.map((a) => a.function)).toEqual(['tool-who-fn', 'tool-why-fn']);
    const fns = m.modules.function as Array<{ key: string; handler: string }>;
    expect(fns.find((f) => f.key === 'tool-who-fn')?.handler).toBe('index.whoCanClose');
    expect(fns.find((f) => f.key === 'tool-why-fn')?.handler).toBe('index.whyRefused');
    expect(index).toContain('export const whoCanClose');
    expect(index).toContain('export const whyRefused');
  });

  it('no action uses a write verb or type', () => {
    for (const a of actions) {
      expect(a.actionVerb).toBe('GET');
      expect(a.actionType).toBeUndefined();
      expect(JSON.stringify(a)).not.toMatch(/CREATE|UPDATE|DELETE|TRIGGER/);
    }
  });

  it('descriptions are written for a model choosing a tool: they say what comes back and that it is read-only, within 255 characters', () => {
    for (const a of actions) {
      expect(a.description.length, a.key).toBeLessThanOrEqual(255);
      expect(a.description, a.key).toMatch(/^Read-only\./);
      expect(a.description, a.key).toMatch(/Returns/);
      expect(a.description, a.key).toMatch(/Changes nothing/);
    }
  });

  it('inputs are one required string each, with title, type and description; no account ID input exists', () => {
    expect(Object.keys(actions[0]?.inputs)).toEqual(['requestType']);
    expect(Object.keys(actions[1]?.inputs)).toEqual(['issueKey']);
    for (const a of actions) for (const i of Object.values(a.inputs) as Array<Record<string, unknown>>) expect(Object.keys(i).sort()).toEqual(['description', 'required', 'title', 'type']);
    expect(JSON.stringify(actions)).not.toMatch(/accountId|account id/i);
  });
});

describe('the Agent Manager', () => {
  it('is one rovo:agent named in 30 characters or fewer, listing the two actions and nothing else', () => {
    expect(m.modules['rovo:agent']).toHaveLength(1);
    expect(agent.name).toBe('Agent Manager');
    expect(agent.name.length).toBeLessThanOrEqual(30);
    expect(agent.actions).toEqual(['who-can-close', 'why-refused']);
  });

  it('reads its prompt from a file that exists, through a declared resource', () => {
    const [res, path] = String(agent.prompt).replace(/^resource:/, '').split(';') as [string, string];
    const r = (m.resources as Array<{ key: string; path: string }>).find((x) => x.key === res);
    expect(r?.path).toBe('src/rovo');
    expect(existsSync(join(root, r?.path as string, path))).toBe(true);
  });

  it('the prompt carries the A4 contract: tool first, quote unchanged, no invented status, no grant offers, the fixed sentences', () => {
    const [, path] = String(agent.prompt).replace(/^resource:/, '').split(';') as [string, string];
    const p = readFileSync(join(root, 'src', 'rovo', path), 'utf8');
    expect(p).toMatch(/call a tool first/i);
    expect(p).toMatch(/Quote the tool's text unchanged/);
    expect(p).toMatch(/Never state a status[^.]*did not return/);
    expect(p).toMatch(/Never offer to grant, approve/);
    expect(p).toContain('"Grants and approvals happen on the Agents page, by a person."');
    expect(p).toContain('"I cannot read the record right now."');
    expect(p).toContain("\"You can't see that ticket.\"");
    expect(p).toMatch(/who-can-close/);
    expect(p).toMatch(/why-refused/);
    // The prompt's quoted lines are the tools' own lines.
    expect(p).toContain(`"${FAILURE_LINE}"`);
    expect(p).toContain(`"${CANNOT_SEE_LINE}"`);
  });

  it('adds no scope, remote or egress, and the manifest names no external host', () => {
    const text = readFileSync(join(root, 'manifest.yml'), 'utf8');
    expect(m.remotes).toBeUndefined();
    expect(m.permissions.external).toBeUndefined();
    expect(text).not.toMatch(/https?:\/\//);
  });
});
