import { useState } from 'react';
import { closedByPerson } from '../panelText';
import type { DataSource, DecisionLogEntry, PanelPayload } from '../contract';
import { formatWhen } from '../format';
import { CellTimeline } from './CellTimeline';
import { FixtureChip, KindChip, SimChip } from './Chips';
import { BrandMark, CheckIcon, ClockIcon, EyeIcon, WarnIcon } from './icons';

function LabelPill({ p }: { p: PanelPayload }) {
  if (!p.label) return <span className="plabel plabel-none">No label yet</span>;
  if (p.label === 'Trusted close')
    return (
      <span className="plabel plabel-trusted">
        <CheckIcon />
        Trusted close
      </span>
    );
  if (p.label === 'Spot check')
    return (
      <span className="plabel plabel-spot">
        <EyeIcon />
        Spot check
      </span>
    );
  return (
    <span className="plabel plabel-review">
      <ClockIcon />
      Needs review
    </span>
  );
}

function DecisionCard({ d, historical, stage, timeZone }: { d: DecisionLogEntry; historical: boolean; stage: PanelPayload['stage']; timeZone: string }) {
  const when = formatWhen(d.at, d.step, timeZone);
  if (!d.pass && historical) {
    return (
      <div className="sub-card decision decision-hist">
        <h3>
          Earlier decision
          {when && <span className="when"> · {when}</span>}
        </h3>
        <div className="decision-title">{d.closerName}'s close was refused</div>
        <p className="decision-text">{d.text}</p>
        <p className="decision-meta">This is past: the ticket was closed afterwards.</p>
      </div>
    );
  }
  if (!d.pass) {
    return (
      <div className="sub-card decision decision-refused">
        <h3>Last decision{when && <span className="when"> · {when}</span>}</h3>
        <div className="decision-title">{d.closerName}'s close was refused</div>
        <p className="decision-lead">A listed reviewer can close {d.issue}.</p>
        <p className="decision-text">{d.text}</p>
        <p className="decision-meta">
          Jira's dialog reads "Can't move {d.issue} to Done". The panel repeats the refusal, because a refusal from another app may never reach Jira's dialog.
        </p>
      </div>
    );
  }
  if (historical) {
    return (
      <div className="sub-card decision decision-hist">
        <h3>
          {stage === 'REOPENED' ? 'Before the reopen' : 'Earlier decision'}
          {when && <span className="when"> · {when}</span>}
        </h3>
        <div className="decision-title">{d.text}</div>
        <p className="decision-meta">
          {d.closerName} closed it. This is past. The ticket is open again.
        </p>
      </div>
    );
  }
  return (
    <div className="sub-card decision decision-pass">
      <h3>Last decision{when && <span className="when"> · {when}</span>}</h3>
      <div className="decision-title">Close allowed</div>
      <p className="decision-text">{d.text}</p>
      <p className="decision-meta">
        {d.closerName} closed it.
      </p>
    </div>
  );
}

/** Label, loss, the current decision and the reviewer's buttons. */
export function PanelVerdict({ payload: p, ds, reload }: { payload: PanelPayload; ds: DataSource; reload: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  /** "Count it" credits the agent for a fix that held up, so the reviewer says so first. */
  const [confirmed, setConfirmed] = useState(false);
  const [doing, setDoing] = useState<'approve' | 'approveWithChanges' | 'sendBack' | 'closeAfterFixing' | 'countAsApproval' | null>(null);
  const busy = doing !== null;
  const act = async (action: 'approve' | 'approveWithChanges' | 'sendBack' | 'closeAfterFixing' | 'countAsApproval') => {
    if (busy) return;
    setDoing(action);
    try {
      const r = await ds.panelAction({ action, issueKey: p.issueKey });
      setMsg(r.message);
      if (r.ok) reload();
    } catch {
      setMsg('Jira did not answer. Reload the ticket to see whether it was recorded.');
    } finally {
      setDoing(null);
    }
  };
  const d = p.lastDecision;
  const showButtons = p.actions.approve || p.actions.approveWithChanges || p.actions.sendBack || p.actions.closeAfterFixing;
  // The agent's own close was reopened: the person's close leads, Approve is not offered.
  const repair = p.actions.closeAfterFixing;
  const b = p.binding;
  // A ticket a person closed shows what happened to it and, separately, what it means for the agent's next tickets.
  const byPerson = closedByPerson(p);
  return (
    <>
      <div className="panel-head">
        <div className="panel-brand">
          <BrandMark />
          Earned Autonomy
        </div>
        <div className="plabel-wrap">
          {byPerson ? (
            // A failed agent fix says it once, in the sentence below; the header would only repeat it.
            p.fixFailed ? null : <span className="perm-line">Future {b?.typeName ?? 'these'} tickets require review</span>
          ) : (
            <LabelPill p={p} />
          )}
          {b && (
            <span className="plabel-cap">
              {b.workerName} · {b.typeName}
            </span>
          )}
        </div>
      </div>
      <p className={byPerson ? 'stage-text stage-verdict' : 'stage-text'}>{p.stageText}</p>

      {p.loss && (
        <div className="loss" role="status">
          <WarnIcon />
          <div>
            <h2>{p.loss.headline}</h2>
            <p>{p.loss.detail}</p>
          </div>
        </div>
      )}

      {d && !p.decisionHistorical && <DecisionCard d={d} historical={false} stage={p.stage} timeZone={p.timeZone} />}

      {p.actions.countAsApproval && !p.fixFailed && (
        <div className="count-q">
          <label className="count-confirm">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            <span>I checked: the agent's fix held up. Count it as an approval.</span>
          </label>
          <button className="btn btn-ghost" onClick={() => act('countAsApproval')} disabled={busy || !confirmed} aria-busy={doing === 'countAsApproval'}>
            {doing === 'countAsApproval' ? 'Counting...' : 'Count it'}
          </button>
        </div>
      )}

      {showButtons && (
        <div className="actions">
          {repair ? (
            <button className="btn" onClick={() => act('closeAfterFixing')} disabled={busy} aria-busy={doing === 'closeAfterFixing'}>
              {doing === 'closeAfterFixing' ? 'Closing...' : 'Close after fixing'}
            </button>
          ) : (
            <>
              <button className="btn" onClick={() => act('approve')} disabled={busy || !p.actions.approve} aria-busy={doing === 'approve'}>
                {doing === 'approve' ? 'Approving...' : 'Approve'}
              </button>
              <button className="btn btn-ghost" onClick={() => act('approveWithChanges')} disabled={busy || !p.actions.approveWithChanges} aria-busy={doing === 'approveWithChanges'}>
                {doing === 'approveWithChanges' ? 'Approving...' : 'Approve with changes'}
              </button>
            </>
          )}
          <button className="btn btn-ghost" onClick={() => act('sendBack')} disabled={busy || !p.actions.sendBack} aria-busy={doing === 'sendBack'}>
            {doing === 'sendBack' ? 'Sending back...' : 'Send back'}
          </button>
        </div>
      )}
      {p.actions.note && <p className="actions-note">{p.actions.note}</p>}
      {msg && (
        <p className="toast" role="status">
          {msg}
        </p>
      )}

      {d && p.decisionHistorical && <DecisionCard d={d} historical stage={p.stage} timeZone={p.timeZone} />}
    </>
  );
}

/** Binding, the cell's trust history and the decision log. */
export function PanelHistory({ payload: p }: { payload: PanelPayload }) {
  const b = p.binding;
  const older = p.decisionHistory;
  return (
    <div className="hist-grid">
      <div className="hist-left">
        {b && (
          <dl className="bind">
            <div>
              <dt>Worker</dt>
              <dd>
                {b.workerName} <KindChip kind={b.workerKind} />
              </dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>{b.version}</dd>
            </div>
            <div>
              <dt>Ticket type</dt>
              <dd>{b.typeName}</dd>
            </div>
            <div>
              <dt>Requester</dt>
              <dd>{b.requesterName}</dd>
            </div>
            <div>
              <dt>Closure cycle</dt>
              <dd>
                {b.cycle + 1}
                {b.cycle > 0 && <small style={{ fontWeight: 600, color: 'var(--ea-muted)', fontSize: 13.5 }}>after {b.cycle} reopen{b.cycle === 1 ? '' : 's'}</small>}
              </dd>
            </div>
            {b.spotCheck && (
              <div>
                <dt>Spot check</dt>
                <dd>
                  Chosen <FixtureChip text={b.spotCheckLabel ?? 'Demo fixture'} />
                </dd>
              </div>
            )}
          </dl>
        )}
        {older.length > 1 && (
          <div className="dlog">
            <h3>Decision log</h3>
            <ul>
              {older.map((d, i) => (
                <li key={i}>
                  <span className="dlog-when">{formatWhen(d.at, d.step, p.timeZone) || 'Earlier'}</span>
                  <span className={`dlog-res ${d.pass ? 'dlog-ok' : 'dlog-no'}`}>{d.pass ? 'Allowed' : 'Refused'}</span>
                  <span className="dlog-text">{d.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {p.timeline && (
        <div className="tl-card">
          <div className="tl-title">
            {p.timeline.title}
            <small>
              {p.timeline.streak} of {p.timeline.n} approved{p.simulated ? ' (demo)' : ''}
            </small>
          </div>
          <CellTimeline t={p.timeline} />
        </div>
      )}
    </div>
  );
}

export function PanelFoot({ payload: p }: { payload: PanelPayload }) {
  return (
    <div className="panel-foot">
      {p.simulated && <SimChip />}
      <span>{p.simulated && p.timeline ? `${p.timeline.n} approvals required in this demo` : p.countLabel}</span>
    </div>
  );
}

/** The panel as Forge shows it: one card, verdict first, history below. */
export function PanelView({ payload, ds, reload }: { payload: PanelPayload; ds: DataSource; reload: () => void }) {
  return (
    <section className="card panel" aria-label="Earned Autonomy" data-testid="panel">
      <PanelVerdict payload={payload} ds={ds} reload={reload} />
      <PanelHistory payload={payload} />
      <PanelFoot payload={payload} />
    </section>
  );
}
