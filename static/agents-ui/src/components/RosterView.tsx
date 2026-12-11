import { useState } from 'react';
import type { DataSource, ProposalView, RosterCellView, RosterPayload } from '../contract';
import { formatWait, groupQueue, keyRunList, plainLoss } from '../format';
import { useMedia } from '../hooks';
import { Bird } from './birds';
import { FixtureChip, KindChip, SampleChip, SimChip } from './Chips';
import { Ladder, barsFor } from './Ladder';
import { NeedsChart } from './NeedsChart';
import { BrandMark, CheckIcon, ClockIcon, EyeIcon, statusIcon, statusWord, type StatusKind } from './icons';

function kindOfCell(c: RosterCellView): StatusKind {
  switch (c.status) {
    case 'TRUSTED':
      return 'trusted';
    case 'HOLD':
      return 'hold';
    case 'PAUSED':
      return 'paused';
    default:
      return 'review';
  }
}

/** A ticket key that opens the issue. In Jira: the issue page in a new tab. In the local preview there is no Jira, so it does nothing. */
function IssueLink({ issue, ds }: { issue: string; ds: DataSource }) {
  const open = async (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (ds.kind !== 'FORGE') return;
    try {
      const { router } = await import('@forge/bridge');
      await router.open(`/browse/${issue}`);
    } catch {
      /* the link stays where it is; nothing to report to the viewer */
    }
  };
  return (
    <a className="q-link" href={`/browse/${issue}`} onClick={open}>
      {issue}
    </a>
  );
}

function LossLine({ loss }: { loss: NonNullable<RosterCellView['loss']> }) {
  const { line, when } = plainLoss(loss);
  return (
    <span className="tile-loss">
      {line}
      {when && <small className="tile-when">{when}</small>}
    </span>
  );
}

function Tile({ cell, payload, showSample }: { cell: RosterCellView; payload: RosterPayload; showSample: boolean }) {
  const k = kindOfCell(cell);
  const filled = barsFor(cell.status, cell.streak, cell.n);
  const word = statusWord[k];
  const ladderLabel = `${cell.streak} of ${cell.n} approved${cell.status === 'TRUSTED' ? ', Trusted' : ''}`;
  const sampleHere = cell.sample && showSample;
  return (
    <div className={`tile tile-${k}`} role="group" aria-label={`${cell.agentName}, ${cell.typeName}: ${word}`}>
      <span className="tile-type">{cell.typeName}</span>
      <Ladder filled={filled} n={cell.n} label={ladderLabel} />
      <div className="tile-body">
        <span className={`status status-${k}`}>
          {statusIcon(k)}
          {word}
        </span>
        {k === 'trusted' && (
          <span className="tile-detail">
            Spot check {payload.preset.spotCheckText}
            {cell.grantedBy ? `. Granted by ${cell.grantedBy}.` : ''}
          </span>
        )}
        {k === 'review' && !cell.loss && (
          <span className="tile-detail">
            {cell.streak} of {cell.n} approved {sampleHere && <SampleChip />}
          </span>
        )}
        {k === 'review' && cell.proposal && <span className="tile-ready">Ready for you to allow</span>}
        {cell.loss && <LossLine loss={cell.loss} />}
        {(k === 'hold' || k === 'paused') && <span className="tile-detail">{cell.line.split(': ').slice(1).join(': ')}</span>}
        {sampleHere && !(k === 'review' && !cell.loss) && (
          <span className="tile-flag">
            <SampleChip />
          </span>
        )}
      </div>
    </div>
  );
}

function Proposal({ p, canGrant, busy, anyBusy, onGrant }: { p: ProposalView; canGrant: boolean; busy: boolean; anyBusy: boolean; onGrant: (p: ProposalView) => void }) {
  return (
    <section className="proposal" aria-label="Proposal">
      <div className="proposal-text">
        <h2>
          <CheckIcon width={26} height={26} style={{ color: 'var(--ea-teal)' }} />
          {p.agentName} can now be allowed to close {p.typeName} tickets
        </h2>
        <p>
          {p.n} of {p.n} approved by a person and not reopened. Trusted starts only when you allow it.
        </p>
        <p className="risk">{p.acceptedRisk}.</p>
      </div>
      <button className="btn" onClick={() => onGrant(p)} disabled={!canGrant || anyBusy} aria-busy={busy}>
        {busy ? 'Working...' : `Let ${p.agentName} close ${p.typeName} tickets`}
      </button>
    </section>
  );
}

function QueueLabel({ label }: { label: string }) {
  if (label === 'Spot check')
    return (
      <span className="qlabel qlabel-spot">
        <EyeIcon />
        Spot check
      </span>
    );
  if (label === 'Trusted close')
    return (
      <span className="qlabel qlabel-trusted">
        <CheckIcon />
        Trusted close
      </span>
    );
  return (
    <span className="qlabel qlabel-review">
      <ClockIcon />
      Needs review
    </span>
  );
}

export function RosterView({
  payload,
  ds,
  reload,
  onNextStep,
}: {
  payload: RosterPayload;
  ds: DataSource;
  reload: () => void;
  /** Preview only: jump to the next golden-path step. */
  onNextStep?: (stepId: string) => void;
}) {
  const [toast, setToast] = useState<string | null>(null);
  /** The proposal being granted. The button shows it at once: the grant reads Jira's history first and can take seconds. */
  const [granting, setGranting] = useState<string | null>(null);
  const phone = useMedia('(max-width: 600px)');
  const groups = groupQueue(payload.queue);
  const waitingByType = new Map<string, number>();
  for (const q of payload.queue) waitingByType.set(q.typeName, (waitingByType.get(q.typeName) ?? 0) + 1);

  const series = payload.series;
  const last = series[series.length - 1];
  const prev = series.length >= 2 ? series[series.length - 2] : undefined;
  const delta = last && prev ? (prev.value !== last.value ? `${prev.value} → ${last.value} · ${last.caption}` : last.caption) : null;
  const starting = series.length < 2;
  const closers = payload.agents.filter((a) => a.kind !== 'SAMPLE').map((a) => a.name).join(' and ') || 'agents';
  const viewQueue = (e: { preventDefault(): void }) => {
    // A same-page jump that does not touch the hash route the preview and the Forge frame use.
    e.preventDefault();
    document.getElementById('needs-you-queue')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const grant = async (p: ProposalView) => {
    if (granting !== null) return;
    setGranting(`${p.agentId}${p.ticketTypeId}`);
    setToast(null);
    try {
      const r = await ds.panelAction({ action: 'grant', agentId: p.agentId, ticketTypeId: p.ticketTypeId, ledgerVersion: p.ledgerVersion });
      setToast(r.message);
      if (r.ok) reload();
    } catch {
      setToast('Jira did not answer. Reload the page to see whether the grant was recorded.');
    } finally {
      setGranting(null);
    }
  };
  const proposals = payload.proposals.map((p) => {
    const id = `${p.agentId}${p.ticketTypeId}`;
    return <Proposal key={id} p={p} canGrant={payload.viewer.canGrant} busy={granting === id} anyBusy={granting !== null} onGrant={grant} />;
  });

  return (
    <div className="ea-shell">
      <header className="ea-head">
        <div className="ea-brand">
          <BrandMark className="ea-brand-mark" />
          <span className="ea-brand-name">Earned Autonomy</span>
        </div>
        <span className="ea-crumb">Jira Service Management</span>
      </header>

      <div className="ea-titlebar">
        <div>
          <h1 className="ea-title">Agents</h1>
          <p className="ea-lede">Review agent work before it closes. Let an agent close one kind of ticket once it has earned it.</p>
        </div>
      </div>

      <section className="card hero" aria-label="Summary">
        {payload.preset.simulated && <p className="hero-strip">Sample tickets · Scripted agent</p>}
        <div className="hero-num hero-num-a">
          <span className="hero-big" data-testid="needs-you">
            {payload.counters.needsYou}
          </span>
          <span className="hero-label">{payload.counters.needsYou === 1 ? 'ticket awaiting review' : 'tickets awaiting review'}</span>
          {delta && <span className="hero-delta">{delta}</span>}
          <a className="btn btn-ghost hero-queue" href="#needs-you-queue" onClick={viewQueue}>
            View queue
          </a>
        </div>
        {phone && proposals.length > 0 && <div className="hero-prop">{proposals}</div>}
        <div className="hero-chart">
          {starting ? (
            <div className="hero-start">
              <div className="hero-start-line" aria-hidden="true">
                <span className="hero-start-dot" />
              </div>
              <p className="hero-start-text">
                {payload.counters.needsYou} tickets awaiting review at the start.
              </p>
              <p className="hero-start-sub">The line fills in as people review and grant.</p>
              {onNextStep && (
                <button className="btn hero-cta" onClick={() => onNextStep('2')}>
                  See the approvals
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="hero-chart-title">Tickets awaiting review over time</div>
              <NeedsChart series={series} />
            </>
          )}
        </div>
        <div className="hero-num hero-num-b">
          <span className="hero-big hero-big-sub" data-testid="no-longer">
            {payload.counters.reviewsNoLongerDone}
          </span>
          <span className="hero-label">closed by {closers}</span>
          <span className="hero-note">Includes any ticket reopened since.</span>
        </div>
      </section>

      <div className="chiprow">
        <span className="pill">{payload.preset.simulated ? `${payload.preset.n} approvals required in this demo` : payload.preset.countLabel}</span>
        <span className="pill">
          <b>Counts toward trust:</b> approved by a person, not reopened
        </span>
      </div>

      {toast && (
        <p className="toast" role="status">
          {toast}
        </p>
      )}
      {!phone && proposals}

      <section className="card roster" aria-label="Agents by ticket type">
        <div className="rgrid" role="table" aria-label="Trust by agent and ticket type">
          <div className="rhead rhead-agent" role="columnheader">
            Agent
          </div>
          {payload.ticketTypes.map((t) => (
            <div className="rhead" role="columnheader" key={t.id}>
              {t.name}
              <small>{waitingByType.get(t.name) ?? 0} waiting for you</small>
            </div>
          ))}
          {payload.agents.map((a) => (
            <Row key={a.id} agent={a} payload={payload} />
          ))}
        </div>
      </section>

      <section className="section" id="needs-you-queue" aria-label="Tickets awaiting review">
        <div className="section-head">
          <h2>Tickets awaiting review ({payload.counters.needsYou})</h2>
          <span>Oldest first. Spot checks are marked.</span>
        </div>
        <div className="card queue">
          {groups.length === 0 ? (
            <p className="q-empty">Nothing is waiting for you.</p>
          ) : (
            <>
              <div className="qrow qhead" aria-hidden="true">
                <span>Tickets</span>
                <span>Type</span>
                <span>Label</span>
                <span>Waiting</span>
                <span>Why it waits</span>
              </div>
              {groups.map((g, i) => (
                <div className="qrow" key={i}>
                  <span className="q-keys">
                    {keyRunList(g.keys).map((run, ri) => (
                      <span className="q-run" key={ri}>
                        {ri > 0 && ', '}
                        {run.length === 1 && <IssueLink issue={run[0] as string} ds={ds} />}
                        {run.length === 2 && (
                          <>
                            <IssueLink issue={run[0] as string} ds={ds} />, <IssueLink issue={run[1] as string} ds={ds} />
                          </>
                        )}
                        {run.length > 2 && (
                          <>
                            <IssueLink issue={run[0] as string} ds={ds} /> to <IssueLink issue={run[run.length - 1] as string} ds={ds} />
                          </>
                        )}
                      </span>
                    ))}
                    {g.keys.length > 1 && <small>({g.keys.length})</small>}
                  </span>
                  <span className="q-type">{g.typeName}</span>
                  <span className="q-label">
                    <QueueLabel label={g.label} />
                  </span>
                  <span className="q-wait">{formatWait(g.waitMs)}</span>
                  <span className="q-why">
                    {g.reason}
                    {g.spotCheck && g.label === 'Spot check' && g.spotCheckLabel && <FixtureChip text={g.spotCheckLabel.toLowerCase() === 'demo fixture' ? 'Demo fixture' : g.spotCheckLabel} />}
                  </span>
                </div>
              ))}
            </>
          )}
        </div>
      </section>

      <footer className="foot">
        <p className="tagline">Check less, on evidence.</p>
        <div className="keyrow" aria-label="Label key">
          <span>Label key</span>
          <span className="k">
            <span className="chip chip-actor">Scripted actor</span> acts by script
          </span>
          <span className="k">
            <SampleChip /> seeded rows and counts
          </span>
          <span className="k">
            <SimChip /> {payload.preset.n} approvals required in this demo
          </span>
          <span className="k">
            <FixtureChip /> fixed spot checks
          </span>
        </div>
      </footer>
    </div>
  );
}

function Row({ agent, payload }: { agent: RosterPayload['agents'][number]; payload: RosterPayload }) {
  return (
    <div className="rrow">
      <div className="agent" role="rowheader">
        <Bird name={agent.name} className="bird" />
        <div>
          <div className="agent-name">{agent.name}</div>
          <div className="agent-ver">{agent.version}</div>
          <KindChip kind={agent.kind} />
        </div>
      </div>
      {payload.ticketTypes.map((t) => {
        const cell = payload.cells.find((c) => c.agentId === agent.id && c.ticketTypeId === t.id);
        return cell ? <Tile key={t.id} cell={cell} payload={payload} showSample={agent.kind !== 'SAMPLE'} /> : <div key={t.id} />;
      })}
    </div>
  );
}
