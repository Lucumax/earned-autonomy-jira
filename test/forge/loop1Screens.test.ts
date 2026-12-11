import { describe, expect, it } from 'vitest';
import { panelSections, resultView } from '../../kestrel/src/actions';
import { labelledValues, stepArea, stepSegments } from '../../static/agents-ui/src/chartSteps';
import { closedByPerson } from '../../static/agents-ui/src/panelText';
import { keyRunList, plainLoss } from '../../static/agents-ui/src/format';
import { PEOPLE } from '../engine/helpers';

describe('loop 1: Kestrel panel result shown once, first', () => {
  const gate = 'Needs review again: HELP-104 was reopened by its requester at 9:02 AM UTC.';
  it('a refused single close leads with a warning and carries the gate text once, word for word', () => {
    const v = resultView({ ok: false, message: gate, refused: [{ issue: 'HELP-104', reason: gate }] });
    expect(v).toEqual({ appearance: 'warning', title: "Kestrel can't close this ticket.", lines: [gate] });
  });
  it('a clean close is a success with no extra lines', () => {
    expect(resultView({ ok: true, message: 'Kestrel closed HELP-5.', refused: [] })).toEqual({ appearance: 'success', title: 'Kestrel closed HELP-5.', lines: [] });
  });
  it('a batch with refusals is a warning that lists each refusal under its summary', () => {
    const v = resultView({ ok: true, message: 'Kestrel closed 2 and was refused on 1.', refused: [{ issue: 'HELP-7', reason: 'Needs review: x.' }] });
    expect(v.appearance).toBe('warning');
    expect(v.title).toBe('Kestrel closed 2 and was refused on 1.');
    expect(v.lines).toEqual(['HELP-7: Needs review: x.']);
  });
});

describe('loop 1: the chart is a step line that shows every value change', () => {
  const pts = [{ x: 10, y: 10 }, { x: 60, y: 20 }, { x: 110, y: 90 }, { x: 160, y: 85 }];
  it('holds each value flat, then jumps straight at the next point; no curve commands', () => {
    const segs = stepSegments(pts, 200);
    expect(segs.every((s) => !/[CQS]/.test(s.d))).toBe(true);
    expect(segs.filter((s) => s.kind === 'jump').map((s) => s.to)).toEqual([1, 2, 3]);
    expect(segs[segs.length - 1]).toEqual({ d: 'M160,85 H200', kind: 'run', to: 3 });
    expect(stepArea(pts, 200, 100)).toBe('M10,10 H60 V20 H110 V90 H160 V85 H200 V100 H10 Z');
  });
  it('labels the first, the last and each change (44, 41, 41, 9, 10 shows 44, 41, 9, 10)', () => {
    const v = [44, 41, 41, 9, 10];
    expect(labelledValues(v)).toEqual([true, true, false, true, true]);
  });
});

describe('loop 1: the issue panel', () => {
  it('a ticket a person closed reads as a permission line, not as a ticket status', () => {
    expect(closedByPerson({ stage: 'CLOSED', label: 'Needs review' })).toBe(true);
    expect(closedByPerson({ stage: 'CLOSED', label: 'Trusted close' })).toBe(false);
    expect(closedByPerson({ stage: 'REOPENED', label: 'Needs review' })).toBe(false);
  });
});

describe('loop 2: roster loss line in plain words, queue key runs', () => {
  it('a reopen reads as a sentence and the time sits apart', () => {
    expect(plainLoss({ cause: 'REOPEN', issue: 'HELP-41', detail: 'HELP-41 reopened by requester, 9:02 AM UTC' })).toEqual({
      line: 'Needs review again: HELP-41 was reopened by its requester.',
      when: '9:02 AM UTC',
    });
    expect(plainLoss({ cause: 'EXPIRED', issue: null, detail: 'x' }).line).toBe('Needs review again: the grant expired.');
  });
  it('keyRunList splits consecutive keys into runs the queue can link', () => {
    expect(keyRunList(['HELP-37', 'HELP-35', 'HELP-36', 'HELP-41'])).toEqual([['HELP-35', 'HELP-36', 'HELP-37'], ['HELP-41']]);
  });
});

describe('loop 2: the chart axis tells the story from the data', () => {
  it('names the agent, the approvals and the reopen by role and ticket, never by person', async () => {
    const { PreviewDataSource } = await import('../../static/agents-ui/src/dataSource');
    const ds = new PreviewDataSource();
    ds.preview.setStep('5');
    const r = await ds.getRoster();
    expect(r.series.map((p) => p.caption)).toEqual(['Kestrel starts', 'after 3 approvals', 'grant', 'after Kestrel retries', "after HELP-41's requester reopens"]);
  });
  it('the requester\'s name is never needed, and never an account ID: without it the caption is the same role-and-ticket text', async () => {
    const { PreviewDataSource } = await import('../../static/agents-ui/src/dataSource');
    const { buildRosterPayload } = await import('../../static/agents-ui/src/payload');
    const ds = new PreviewDataSource();
    ds.preview.setStep('5');
    const ctx = (ds as unknown as { ctx(): Parameters<typeof buildRosterPayload>[0] }).ctx();
    const names = Object.fromEntries(Object.entries(ctx.names).filter(([id]) => id !== PEOPLE.leo));
    const r = buildRosterPayload({ ...ctx, names });
    expect(r.series[r.series.length - 1]!.caption).toBe("after HELP-41's requester reopens");
    expect(r.series.some((p) => p.caption.includes(PEOPLE.leo))).toBe(false);
  });
});

describe('loop 2: the issue panel after a failed agent fix', () => {
  it('Maya closing the ticket Kestrel closed and Leo reopened: no Count it, and the sentence says what it means', async () => {
    const { PreviewDataSource } = await import('../../static/agents-ui/src/dataSource');
    const ds = new PreviewDataSource();
    ds.preview.setStep('payoff');
    const p = await ds.getPanel('HELP-41');
    expect(p.stage).toBe('CLOSED');
    expect(p.fixFailed).toBe(true);
    expect(p.actions.countAsApproval).toBe(false);
    expect(p.stageText).toBe("Closed by Maya. Kestrel's future VPN tickets require review.");
  });
  it('a hand close of a ticket the agent never closed still offers Count it (matrix row 14)', async () => {
    const { PreviewDataSource } = await import('../../static/agents-ui/src/dataSource');
    const { buildPanelPayload } = await import('../../static/agents-ui/src/payload');
    const { deriveState, demoConfig, EventBuilder, AGENTS, PEOPLE } = await import('../../src/engine');
    const ds = new PreviewDataSource();
    ds.preview.setStep('payoff');
    const ctx = (ds as unknown as { ctx(): Parameters<typeof buildPanelPayload>[0] }).ctx();
    const b = new EventBuilder(Date.UTC(2026, 11, 7, 10, 0, 0), 'DEMO', 'row14');
    b.bind('HELP-900', AGENTS.kestrel, 'vpn', PEOPLE.lin);
    b.ready('HELP-900', AGENTS.kestrel);
    b.close('HELP-900', PEOPLE.maya, 3, { native: true });
    const state = deriveState(b.events, demoConfig(), b.now);
    const p = buildPanelPayload({ ...ctx, state }, 'HELP-900', []);
    expect(p.stage).toBe('CLOSED');
    expect(p.fixFailed).toBe(false);
    expect(p.actions.countAsApproval).toBe(true);
  });
});

describe('finish R1 item 10: the Kestrel panel section order (the pure model the frontend renders; UI Kit components do not render outside Forge)', () => {
  const gate = 'Needs review again: HELP-104 was reopened by its requester at 9:02 AM UTC.';
  const refused = { ok: false, message: gate, refused: [{ issue: 'HELP-104', reason: gate }] };
  it('the result comes first, above the buttons, and diagnostics are closed by default', () => {
    const kinds = panelSections(refused, false).map((s) => s.kind);
    expect(kinds).toEqual(['header', 'result', 'controls', 'note', 'diagnosticsToggle']);
    expect(kinds).not.toContain('diagnostics');
    const toggle = panelSections(refused, false).find((s) => s.kind === 'diagnosticsToggle');
    expect(toggle).toEqual({ kind: 'diagnosticsToggle', label: 'Show admin diagnostics' });
  });
  it('before any press there is no result section; diagnostics open only when asked, below everything', () => {
    expect(panelSections(null, false).map((s) => s.kind)).toEqual(['header', 'controls', 'note', 'diagnosticsToggle']);
    const open = panelSections(refused, true).map((s) => s.kind);
    expect(open[open.length - 1]).toBe('diagnostics');
    expect(open.indexOf('result')).toBeLessThan(open.indexOf('controls'));
  });
  it('the gate text appears once across everything the panel prints', () => {
    const printed = JSON.stringify(panelSections(refused, false));
    expect(printed.split(gate).length - 1).toBe(1);
  });
});

describe('finish R1 item 9: the chart caption names the recorded reopen author', () => {
  async function captionWith(patch: (b: Record<string, unknown>) => void): Promise<string> {
    const { PreviewDataSource } = await import('../../static/agents-ui/src/dataSource');
    const { buildRosterPayload } = await import('../../static/agents-ui/src/payload');
    const ds = new PreviewDataSource();
    ds.preview.setStep('5');
    const ctx = (ds as unknown as { ctx(): Parameters<typeof buildRosterPayload>[0] }).ctx();
    const bindings = Object.fromEntries(Object.entries(ctx.state.bindings).map(([k, v]) => [k, structuredClone(v)]));
    for (const b of Object.values(bindings)) patch(b as unknown as Record<string, unknown>);
    const r = buildRosterPayload({ ...ctx, state: { ...ctx.state, bindings } });
    return r.series[r.series.length - 1]!.caption;
  }
  it('a reopen recorded by a staff reviewer reads "a reviewer reopens HELP-41", never a person\'s name', async () => {
    const c = await captionWith((b) => {
      const r = b.reopen as { by: string; author: string } | null | undefined;
      if (r) {
        r.by = 'STAFF';
        r.author = PEOPLE.maya;
      }
    });
    expect(c).toBe('after a reviewer reopens HELP-41');
  });
  it('a reopen whose author the record does not have reads "after the reopen"', async () => {
    const c = await captionWith((b) => {
      const r = b.reopen as { by: string; author: string | null } | null | undefined;
      if (r) {
        r.by = 'UNKNOWN';
        r.author = null;
      }
    });
    expect(c).toBe('after the reopen');
  });
});
