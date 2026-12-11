import type { Status } from '../contract';

/** How many bars are filled: the streak against N. Trusted fills every bar. */
export function barsFor(status: Status, streak: number, n: number): number {
  if (status === 'TRUSTED') return n;
  return Math.max(0, Math.min(n, streak));
}

/** One bar per credit step of the active preset: 3 for the Demo ladder, 10 for Standard. */
export function Ladder({ filled, n, label }: { filled: number; n: number; label: string }) {
  const count = Math.max(1, Math.min(n, 12));
  const W = 78;
  const H = 56;
  const gap = count <= 4 ? 6 : count <= 6 ? 4 : 2.4;
  const w = (W - (count - 1) * gap) / count;
  return (
    <svg className="ladder" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {Array.from({ length: count }, (_, i) => {
        const h = Math.round(H * (count === 1 ? 1 : 0.3 + (0.7 * i) / (count - 1)));
        return <rect key={i} className={i < filled ? 'on' : 'off'} x={i * (w + gap)} y={H - h} width={w} height={h} rx={Math.min(2.8, w / 3)} />;
      })}
    </svg>
  );
}
