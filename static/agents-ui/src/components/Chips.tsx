import type { AgentKind } from '../contract';

export function KindChip({ kind }: { kind: AgentKind }) {
  if (kind === 'SCRIPTED ACTOR') return <span className="chip chip-actor">Scripted actor</span>;
  if (kind === 'SAMPLE') return <span className="chip chip-sample">Sample</span>;
  return null;
}
export const SampleChip = () => <span className="chip chip-sample">Sample</span>;
export const SimChip = () => <span className="chip chip-sim">Simulated</span>;
export const FixtureChip = ({ text = 'Demo fixture' }: { text?: string }) => <span className="chip chip-fixture">{text}</span>;
