import {
  SCHEMA,
  type DataSource,
  type PanelActionRequest,
  type PanelActionResult,
  type PanelPayload,
  type PreviewControl,
  type RosterPayload,
  type ViewerView,
} from './contract';
import { buildPanelPayload, buildRosterPayload, type BuildContext } from './payload';
import { buildStepViews, type StepView } from './preview/session';
import { AGENTS, NAMES, PEOPLE } from '../../../src/engine';

// ---------------------------------------------------------------- Forge

/** Calls the Forge backend resolvers. The backend returns the payload shapes of ./contract. */
export class ForgeDataSource implements DataSource {
  readonly kind = 'FORGE' as const;

  private async call<T>(name: string, payload?: Record<string, unknown>): Promise<T> {
    const { invoke } = await import('@forge/bridge');
    const out = (await invoke(name, payload)) as T & { schema?: string };
    if (!out || (out as { schema?: string }).schema !== SCHEMA) throw new Error(`The backend returned an unexpected shape for ${name}.`);
    return out;
  }
  /** The viewer's zone: Jira's own context first (the profile zone), else the browser's. Unknown is fine: the backend falls back to the site zone, then UTC. */
  private async viewerZone(): Promise<string | undefined> {
    try {
      const { view } = await import('@forge/bridge');
      const z = (await view.getContext()).timezone;
      if (typeof z === 'string' && z) return z;
    } catch {
      /* not inside Jira, or the context is unavailable */
    }
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
    } catch {
      return undefined;
    }
  }
  async getRoster(): Promise<RosterPayload> {
    return this.call<RosterPayload>('getRoster', { timeZone: await this.viewerZone() });
  }
  async getPanel(issueKey: string): Promise<PanelPayload> {
    return this.call<PanelPayload>('getPanel', { issueKey, timeZone: await this.viewerZone() });
  }
  async panelAction(req: PanelActionRequest): Promise<PanelActionResult> {
    const { invoke, view } = await import('@forge/bridge');
    const r = (await invoke('panelAction', req as unknown as Record<string, unknown>)) as PanelActionResult;
    // Jira's own status badge does not follow a move made by the app; ask Jira to reread the ticket (issue panel only).
    if (r.ok && req.action !== 'grant') void view.refresh().catch(() => undefined);
    return r;
  }
}

// ---------------------------------------------------------------- Preview

export const PREVIEW_VIEWER: ViewerView = { accountId: PEOPLE.maya, name: 'Maya', canReview: true, canGrant: true };

const CAPTIONS: Record<string, string> = {
  '1': '{agent} starts',
  '2': 'after {approves} approvals',
  '3': 'grant',
  '4': 'after {agent} retries',
  '5': 'after {reopen}',
  '6': 'next close refused',
  payoff: 'fixed by hand',
  j4: 'New version declared',
};

/** Runs the engine golden path in the browser and exposes a step control. */
export class PreviewDataSource implements DataSource {
  readonly kind = 'PREVIEW' as const;
  readonly preview: PreviewControl;
  private views: Map<string, StepView>;
  private current = '1';
  /** `#/roster?slow=3000` makes an action take that long, so the busy state can be seen and tested in the preview. */
  private delayMs = (() => {
    try {
      const n = Number(new URLSearchParams(((globalThis as { location?: { hash?: string } }).location?.hash ?? '').split('?')[1] ?? '').get('slow'));
      return Number.isFinite(n) && n > 0 && n <= 20_000 ? n : 0;
    } catch {
      return 0;
    }
  })();

  constructor(initial?: string) {
    const { views, cascadeView } = buildStepViews();
    this.views = new Map([...views, cascadeView].map((v) => [v.id, v]));
    const list = [...views.filter((v) => v.id !== 'load'), cascadeView];
    if (initial && this.views.has(initial)) this.current = initial;
    const self = this;
    this.preview = {
      steps: list.map((v) => ({ id: v.id, label: v.label, title: v.title })),
      get step() {
        return self.current;
      },
      setStep(id: string) {
        if (self.views.has(id)) self.current = id;
      },
    };
  }

  private ctx(): BuildContext {
    const v = this.views.get(this.current) as StepView;
    return {
      state: v.state,
      snapshot: v.snapshot,
      config: v.config,
      names: NAMES,
      scriptedActors: [AGENTS.kestrel],
      viewer: PREVIEW_VIEWER,
      source: 'PREVIEW',
      ledgerVersion: v.ledgerVersion,
      captions: CAPTIONS,
      // The preview replays a fixed golden path stamped in UTC, so it reads the same on every machine.
      timeZone: 'UTC',
    };
  }
  async getRoster(): Promise<RosterPayload> {
    return buildRosterPayload(this.ctx());
  }
  async getPanel(issueKey: string): Promise<PanelPayload> {
    const v = this.views.get(this.current) as StepView;
    return buildPanelPayload(this.ctx(), issueKey, v.decisions);
  }
  async panelAction(req: PanelActionRequest): Promise<PanelActionResult> {
    if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
    if (req.action === 'grant') {
      const next = this.current === '2' ? '3' : null;
      if (next) {
        this.current = next;
        return { ok: true, message: 'Granted. Kestrel is Trusted for VPN (engine step 3).' };
      }
      return { ok: false, message: 'Preview replays the engine golden path. The grant happens at step 2 to step 3.' };
    }
    return {
      ok: false,
      message: 'Preview replays the engine golden path: the three Approves are step 2. Use the step bar above.',
    };
  }
}
