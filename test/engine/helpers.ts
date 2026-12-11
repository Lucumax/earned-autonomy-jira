import {
  AGENTS,
  DEMO,
  EventBuilder,
  PEOPLE,
  STANDARD,
  TYPES,
  closeDecision,
  deriveState,
  demoConfig,
  type Closer,
  type Config,
  type Decision,
  type DecisionFlags,
  type EngineEvent,
  type Preset,
  type State,
} from '../../src/engine';

export { AGENTS, PEOPLE, TYPES };
export const KESTREL: string = AGENTS.kestrel;
export const HERON: string = AGENTS.heron;
export const WREN: string = AGENTS.wren;
export const MAYA: string = PEOPLE.maya;
export const NORA: string = PEOPLE.nora;
export const LEO: string = PEOPLE.leo;
export const LIN: string = PEOPLE.lin;
export const STRANGER = 'acct-stranger';
export const KEY = 'test-install-key-0001-not-a-secret';
export const DAY = 86_400_000;
export const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);

/** Config for tests. Demo by default (N 3, W 0); pass STANDARD for N 10, W 14, expiry and HMAC. */
export function cfg(preset: Preset = DEMO, over: Partial<Config> = {}): Config {
  const base = demoConfig();
  return { ...base, preset, installKey: KEY, ...over };
}

export function std(over: Partial<Config> = {}): Config {
  return cfg(STANDARD, over);
}

export function builder(start = T0): EventBuilder {
  return new EventBuilder(start, 'LIVE', 't');
}

/** Work an agent ticket to Ready for review. */
export function work(b: EventBuilder, issue: string, agent: string = KESTREL, type: string = "vpn", requester: string = LIN): void {
  b.bind(issue, agent, type, requester);
  b.ready(issue, agent);
}

/** Earn `n` credits: each ticket worked, approved and closed by the reviewer. Returns the issue keys. */
export function earn(b: EventBuilder, n: number, opts: { agent?: string; type?: string; prefix?: string; reviewer?: string; gap?: number } = {}): string[] {
  const keys: string[] = [];
  const prefix = opts.prefix ?? 'EARN';
  for (let i = 1; i <= n; i++) {
    const k = `HELP-${prefix === 'EARN' ? 100 + i : prefix + i}`;
    work(b, k, opts.agent ?? KESTREL, opts.type ?? 'vpn');
    b.approveAndClose(k, opts.reviewer ?? MAYA);
    if (opts.gap) b.advance(opts.gap);
    keys.push(k);
  }
  return keys;
}

export function derive(b: EventBuilder | readonly EngineEvent[], config: Config, asOf?: number): State {
  const events = Array.isArray(b) ? (b as readonly EngineEvent[]) : (b as EventBuilder).events;
  const t = asOf ?? (Array.isArray(b) ? Date.UTC(2030, 0, 1) : (b as EventBuilder).now + 1);
  return deriveState(events, config, t);
}

export const kv = (st: State, agent = KESTREL, type = 'vpn') => {
  const dep = st.currentDeployments[agent] as string;
  return st.cells[`${agent}|${dep}|${type}`]!;
};

export function flags(st: State, config: Config, over: Partial<DecisionFlags> = {}): DecisionFlags {
  const roster = st.roster.map((a) => a.id);
  return {
    preset: config.preset,
    storageReadable: true,
    roster,
    cachedRoster: roster,
    allowlist: config.allowlist,
    paused: st.paused,
    lastReconcileAt: st.lastReconcileAt,
    currentDeployments: st.currentDeployments,
    sampleProjectKey: config.sampleProjectKey,
    ...over,
  };
}

export function person(id: string): Closer {
  return { accountId: id, displayName: id, accountType: 'atlassian' };
}
export function agentCloser(id: string, name?: string): Closer {
  return { accountId: id, displayName: name ?? ({ [KESTREL]: 'Kestrel', [HERON]: 'Heron', [WREN]: 'Wren' } as Record<string, string>)[id] ?? id, accountType: 'app' };
}

/** Run closeDecision for `issue` against the derived state. */
export function decide(
  st: State,
  config: Config,
  issue: string,
  closer: Closer,
  over: { flags?: Partial<DecisionFlags>; doneToDone?: boolean; type?: string; now?: number } = {},
): Decision {
  const binding = st.bindings[issue] ?? null;
  const typeId = over.type ?? binding?.ticketTypeId ?? 'vpn';
  const typeName = TYPES.find((t) => t.id === typeId)?.name ?? typeId;
  return closeDecision(
    { issue, ticketTypeId: typeId, ticketTypeName: typeName, doneToDone: over.doneToDone ?? false },
    binding,
    closer,
    st.cells,
    st.grants,
    flags(st, config, over.flags),
    over.now ?? st.asOf,
  );
}

/** A world where Kestrel VPN is Trusted (Demo ladder). Returns the builder at the cursor. */
export function trustedWorld(config = cfg()): { b: EventBuilder; config: Config } {
  const b = builder();
  earn(b, 3);
  b.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
  return { b, config };
}
