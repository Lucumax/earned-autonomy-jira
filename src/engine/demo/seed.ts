import type { Config, EngineEvent, TicketType } from '../types';
import { EventBuilder } from '../builder';
import { demoPreset } from '../presets';
import type { Preset } from '../types';
import { deploymentIdFor } from '../versions';

// Seed table A to G (spec section 7). Every row is SAMPLE. All numbers in the demo and the
// video come from here, computed by the engine.

export const PEOPLE = {
  maya: 'acct-maya', // desk lead: listed reviewer and granter (the judge plays Maya)
  nora: 'acct-nora', // Jira admin: may declare versions
  leo: 'acct-leo', // new employee and requester of HELP-41 (the installing user plays Leo)
  lin: 'acct-lin', // seeded customer, requester of the rest
} as const;

export const AGENTS = {
  kestrel: 'acct-kestrel',
  heron: 'acct-heron',
  wren: 'acct-wren',
} as const;

export const TYPES: readonly TicketType[] = [
  { id: 'vpn', name: 'VPN' },
  { id: 'hardware', name: 'Hardware' },
  { id: 'software', name: 'Software' },
];

export const NAMES: Readonly<Record<string, string>> = {
  [PEOPLE.maya]: 'Maya',
  [PEOPLE.nora]: 'Nora',
  [PEOPLE.leo]: 'Leo',
  [PEOPLE.lin]: 'Lin',
  [AGENTS.kestrel]: 'Kestrel',
  [AGENTS.heron]: 'Heron',
  [AGENTS.wren]: 'Wren',
};

/** Monday 7 Dec 2026, 08:50 UTC: the golden path starts here. */
export const GOLDEN_START = Date.UTC(2026, 11, 7, 8, 50, 0);
const HISTORY_START = Date.UTC(2026, 11, 3, 9, 0, 0);

/** The Demo preset of a sample project: the six fixed spot checks are the seed's group D tickets, by key. */
export function demoPresetFor(projectKey = 'HELP'): Preset {
  return demoPreset(seedTickets(projectKey).filter((t) => t.group === 'D').map((t) => t.key));
}

/** The Demo install key is a placeholder: Demo spot checks are a fixed set, not HMAC. */
export const DEMO_INSTALL_KEY = 'demo-fixture-key-not-a-secret';

/**
 * The Demo config for a sample project. The six spot-check fixtures are the seed's group D
 * tickets, by key, so remapping the sample project (for example to SUP) keeps them.
 */
export function demoConfig(projectKey = 'HELP'): Config {
  return {
    preset: demoPresetFor(projectKey),
    ticketTypes: TYPES,
    roster: [
      { id: AGENTS.kestrel, displayName: 'Kestrel', version: 'Model A v3' },
      { id: AGENTS.heron, displayName: 'Heron', version: 'Model B 2.1' },
      { id: AGENTS.wren, displayName: 'Wren', version: 'Model C 1.0' },
    ],
    reviewers: { vpn: [PEOPLE.maya], hardware: [PEOPLE.maya], software: [PEOPLE.maya] },
    granters: [PEOPLE.maya],
    admins: [PEOPLE.nora],
    allowlist: [],
    installKey: DEMO_INSTALL_KEY,
    rulesVersion: 'rules-v3',
    lossWindowDays: 30,
    staffReopenCounts: true,
    sampleProjectKey: projectKey,
  };
}

export type SeedGroup = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
export interface SeedTicket {
  key: string;
  group: SeedGroup;
  ticketTypeId: string;
  requesterId: string;
  /** Kestrel works groups A to F; G is closed history. */
  kestrelWorks: boolean;
  /** After "Kestrel: start work". */
  afterStart: 'READY_FOR_REVIEW' | 'IN_PROGRESS' | 'CLOSED';
  role: string;
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}

/** The 60 seeded tickets of a sample project (numbers 1 to 60, keys `<project>-<n>`). */
export function seedTickets(projectKey = 'HELP'): readonly SeedTicket[] {
  const t: (SeedTicket & { n: number })[] = [];
  const add = (nums: number[], group: SeedGroup, type: string, requester: string, after: SeedTicket['afterStart'], role: string, works = true) => {
    for (const n of nums) t.push({ n, key: `${projectKey}-${n}`, group, ticketTypeId: type, requesterId: requester, kestrelWorks: works, afterStart: after, role });
  };
  add(range(1, 3), 'A', 'vpn', PEOPLE.lin, 'READY_FOR_REVIEW', "The judge's three Approves");
  add([41], 'B', 'vpn', PEOPLE.leo, 'READY_FOR_REVIEW', 'First Trusted close; then reopened');
  add(range(4, 34), 'C', 'vpn', PEOPLE.lin, 'READY_FOR_REVIEW', 'Closed by "Retry my queue"');
  add(range(35, 40), 'D', 'vpn', PEOPLE.lin, 'READY_FOR_REVIEW', 'Refused; stay with Maya');
  add([43], 'E', 'vpn', PEOPLE.lin, 'IN_PROGRESS', 'Refused in step 6');
  add([42, 44, 45], 'F', 'hardware', PEOPLE.lin, 'READY_FOR_REVIEW', 'Never trusted; stay with Maya');
  add(range(46, 60), 'G', 'software', PEOPLE.lin, 'CLOSED', 'History (source SEED)', false);
  return t.sort((a, b) => a.n - b.n).map(({ n: _n, ...rest }) => rest);
}

/** The 60 seeded tickets of the default sample project, HELP. */
export const SEED_TICKETS: readonly SeedTicket[] = seedTickets('HELP');

/** The Demo preset for the default sample project (HELP). Its spot-check list is read from the seed table above. */
export const DEMO: Preset = demoPresetFor('HELP');

/**
 * Group G: 15 backdated tickets with source SEED. Kestrel earns Software (and has a
 * Hardware cell at 2 of 3), Heron earns VPN, Wren earns VPN and then loses it to a reopen.
 * Built from the same event types as live work, so the same rules decide.
 */
export function seedHistoryEvents(projectKey = 'HELP'): EngineEvent[] {
  const K = (n: number) => `${projectKey}-${n}`;
  const b = new EventBuilder(HISTORY_START, 'SEED', 'seed');
  const lin = PEOPLE.lin;
  const maya = PEOPLE.maya;
  const work = (issue: string, agent: string, type: string) => {
    b.bind(issue, agent, type, lin);
    b.ready(issue, agent);
  };
  // Kestrel Software: HELP-46 to 48 approved, grant, HELP-49 closed by Kestrel.
  for (const n of [46, 47, 48]) {
    work(K(n), AGENTS.kestrel, 'software');
    b.approveAndClose(K(n), maya);
  }
  b.grant(AGENTS.kestrel, deploymentIdFor(AGENTS.kestrel, 1), 'software', maya);
  work(K(49), AGENTS.kestrel, 'software');
  b.trustedClose(K(49), AGENTS.kestrel);
  // Heron VPN: HELP-50 to 52 approved, grant, HELP-53 and 54 closed by Heron.
  for (const n of [50, 51, 52]) {
    work(K(n), AGENTS.heron, 'vpn');
    b.approveAndClose(K(n), maya);
  }
  b.grant(AGENTS.heron, deploymentIdFor(AGENTS.heron, 1), 'vpn', maya);
  for (const n of [53, 54]) {
    work(K(n), AGENTS.heron, 'vpn');
    b.trustedClose(K(n), AGENTS.heron);
  }
  // Wren VPN: HELP-55 to 57 approved, grant, HELP-58 closed by Wren, then reopened by its requester.
  for (const n of [55, 56, 57]) {
    work(K(n), AGENTS.wren, 'vpn');
    b.approveAndClose(K(n), maya);
  }
  b.grant(AGENTS.wren, deploymentIdFor(AGENTS.wren, 1), 'vpn', maya);
  work(K(58), AGENTS.wren, 'vpn');
  b.trustedClose(K(58), AGENTS.wren);
  b.advance(60_000).reopen(K(58), lin);
  b.advance(60_000).close(K(58), maya, 3); // Maya fixes it by hand: closed again, no credit
  // Kestrel Hardware: two approved so far (2 of 3), so the row shows progress but never trust.
  for (const n of [59, 60]) {
    work(K(n), AGENTS.kestrel, 'hardware');
    b.approveAndClose(K(n), maya);
  }
  return b.events;
}
