// Shared scenario for the T1-FIX2 tests: Standard preset, real HMAC spot draws.
import { EventBuilder, PEOPLE, issueIdOf, spotCheckFor } from '../../src/engine';
import { presetFor } from '../../src/forge/config';
import { KESTREL, MAYA, T0, demoStoredConfig, loadEvents, makeEnv } from './helpers';

export const DAY = 86_400_000;

/** Standard preset, real HMAC: Kestrel is Trusted for VPN after ten approved closes and a grant. */
export async function standardTrusted(extra: (b: EventBuilder, drawn: string[], plain: string[]) => void) {
  const cfg = demoStoredConfig({ presetName: 'Standard' });
  const env = await makeEnv(cfg);
  const key = (await env.store.installKey()) as string;
  const preset = presetFor(cfg);
  const drawn: string[] = [];
  const plain: string[] = [];
  for (let n = 200; drawn.length < 3 || plain.length < 13; n++) {
    const k = `HELP-${n}`;
    (spotCheckFor(preset, key, k, issueIdOf(k)).spotCheck ? drawn : plain).push(k);
  }
  const b = new EventBuilder(T0, 'LIVE', 'f2');
  for (const k of plain.slice(0, 10)) {
    b.bind(k, KESTREL, 'vpn', PEOPLE.lin);
    b.ready(k, KESTREL);
    b.approveAndClose(k, MAYA);
  }
  const g = new EventBuilder(T0 + 15 * DAY, 'LIVE', 'g2'); // the ten closes have held up for the 14-day window
  g.grant(KESTREL, `${KESTREL}@d1`, 'vpn', MAYA);
  g.reconcile(); // a Standard check older than 26 hours would hold every cell
  const x = new EventBuilder(T0 + 15 * DAY + 3_600_000, 'LIVE', 'x2');
  extra(x, drawn, plain.slice(10));
  env.clock.t = T0 + 16 * DAY;
  await loadEvents(env, [...b.events, ...g.events, ...x.events]);
  return { env, drawn, plain: plain.slice(10) };
}

