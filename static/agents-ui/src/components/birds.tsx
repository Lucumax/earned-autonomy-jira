// Painted agent avatars (design/art/masters, background knocked out to transparency).
// Bundled by Vite as hashed local assets, so they satisfy the Forge Custom UI CSP (no remote images).
import kestrel192 from '../assets/birds/kestrel-192.webp';
import kestrel384 from '../assets/birds/kestrel-384.webp';
import heron192 from '../assets/birds/heron-192.webp';
import heron384 from '../assets/birds/heron-384.webp';
import wren192 from '../assets/birds/wren-192.webp';
import wren384 from '../assets/birds/wren-384.webp';

type BirdKey = 'Kestrel' | 'Heron' | 'Wren';
const ART: Record<BirdKey, { s1: string; s2: string }> = {
  Kestrel: { s1: kestrel192, s2: kestrel384 },
  Heron: { s1: heron192, s2: heron384 },
  Wren: { s1: wren192, s2: wren384 },
};

function Avatar({ bird, className }: { bird: BirdKey; className?: string }) {
  const a = ART[bird];
  return (
    <img
      className={className}
      src={a.s1}
      srcSet={`${a.s1} 192w, ${a.s2} 384w`}
      sizes="92px"
      width={92}
      height={92}
      alt={bird}
      decoding="async"
    />
  );
}

/** Chosen by the agent's display name, never by account ID (real IDs are Atlassian account IDs). */
export function Bird({ name, className }: { name: string; className?: string }) {
  switch (name.toLowerCase()) {
    case 'kestrel':
      return <Avatar bird="Kestrel" className={className} />;
    case 'heron':
      return <Avatar bird="Heron" className={className} />;
    default:
      return <Avatar bird="Wren" className={className} />;
  }
}
