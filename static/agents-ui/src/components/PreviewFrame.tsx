import type { PanelPayload } from '../contract';
import { SampleChip } from './Chips';

const TITLES: Record<string, string> = { 'HELP-41': 'Reset my VPN token' };

/**
 * Preview only: a plain stand-in for the Jira issue page around the panel. It is not part of the
 * Forge build. The two Leo lines are the composed lines from spec section 2 and 14, labelled SAMPLE.
 * The verdict sits beside the issue; the trust history spans both columns below.
 */
export function PreviewFrame({ payload, verdict, history }: { payload: PanelPayload; verdict: React.ReactNode; history: React.ReactNode }) {
  const key = payload.issueKey;
  const b = payload.binding;
  const reopened = payload.stage === 'REOPENED';
  const wasReopened = reopened || (payload.loss?.detail ?? '').startsWith(`${key} reopened`);
  const fixedByPerson = payload.stage === 'CLOSED' && payload.label === 'Needs review' && wasReopened;
  const status = reopened ? 'Reopened' : payload.stage === 'CLOSED' ? 'Closed' : payload.stage === 'READY_FOR_REVIEW' ? 'Ready for review' : 'In progress';
  const worker = b?.workerName ?? 'The agent';
  const reopenTime = payload.loss?.detail.match(/, (\d+:\d+ [AP]M [A-Za-z0-9+:-]+)$/)?.[1];
  return (
    <div className="ea-shell frame">
      <p className="frame-crumb">Projects / Employee Help / {key}</p>
      <div className="frame-title">
        <h1>
          {key} {TITLES[key] ?? 'Request'}
        </h1>
        <span className={`frame-status${reopened ? ' frame-status-reopened' : ''}`}>{status}</span>
        {b && <SampleChip />}
      </div>
      <div className="frame-cols">
        <div>
          <section className="card act" aria-label="Activity (preview stand-in)">
            <div className="act-item">
              <span className="act-av act-av-k">{worker.slice(0, 1)}</span>
              <div>
                <div className="act-meta">
                  <b>{worker}</b>
                  <small>
                    {payload.stage === 'IN_PROGRESS'
                      ? 'is working on this request'
                      : payload.stage === 'READY_FOR_REVIEW' && !wasReopened
                        ? 'submitted this request for review'
                        : 'resolved this request'}
                  </small>
                </div>
              </div>
            </div>
            {wasReopened && b?.requesterName === 'Leo' && (
              <>
                <hr />
                <div className="act-item">
                  <span className="act-av act-av-l">L</span>
                  <div>
                    <div className="act-meta">
                      <b>Leo</b>
                      <SampleChip />
                      <small>{reopenTime ? `Mon ${reopenTime}` : ''}</small>
                    </div>
                    <p className="act-body">Still locked out. It's my first day.</p>
                  </div>
                </div>
              </>
            )}
            {fixedByPerson && (
              <>
                <hr />
                <div className="act-item">
                  <span className="act-av act-av-k">M</span>
                  <div>
                    <div className="act-meta">
                      <b>Maya</b>
                      <small>closed the request after fixing it by hand</small>
                    </div>
                  </div>
                </div>
                <div className="act-item">
                  <span className="act-av act-av-l">L</span>
                  <div>
                    <div className="act-meta">
                      <b>Leo</b>
                      <SampleChip />
                    </div>
                    <p className="act-body">I'm in. Thanks.</p>
                  </div>
                </div>
                <p className="frame-closed-note">Closed by Maya after review.</p>
              </>
            )}
          </section>
          {b && (
            <section className="card act" style={{ marginTop: 16 }} aria-label="Details (preview stand-in)">
              <dl className="bind" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div>
                  <dt>Assignee</dt>
                  <dd>{b.workerName}</dd>
                </div>
                <div>
                  <dt>Reporter</dt>
                  <dd>{b.requesterName}</dd>
                </div>
                <div>
                  <dt>Request type</dt>
                  <dd>{b.typeName}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{status}</dd>
                </div>
              </dl>
            </section>
          )}
          <p className="frame-note">Issue page stand-in for the local preview. In Jira, only the Earned Autonomy panel is ours.</p>
        </div>
        <section className="card panel" aria-label="Earned Autonomy" data-testid="panel">
          {verdict}
        </section>
      </div>
      <section className="card panel frame-history" aria-label="Trust history">
        {history}
      </section>
    </div>
  );
}
