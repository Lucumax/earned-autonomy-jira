import type { CellTimelineView, TimelineNode } from '../contract';
import { useSize } from '../hooks';

interface Layout {
  d: string; // solid teal path
  lossD: string; // amber path
  ghostD: string;
  marks: { x: number; y: number; kind: 'node' | 'loss' | 'ghost' }[];
  texts: { x: number; y: number; text: string; cls: string; anchor?: 'middle' | 'end' | 'start' }[];
  leads: { x: number; y1: number; y2: number }[];
  endX: number;
  endY: number;
}

function layout(t: CellTimelineView, W: number, H: number): Layout {
  const padL = 14;
  const padR = 18;
  const levels = t.n + 1; // 0..n credits, n+1 = Trusted plateau
  const topY = 104;
  const baseY = H - 34;
  const lv = (k: number) => baseY - (k / levels) * (baseY - topY);

  const nodes = t.nodes;
  const lostOrDeclared = nodes.some((n) => n.kind === 'loss' || n.kind === 'declared');
  const trustedNow = t.status === 'TRUSTED';
  const wantGhost = !lostOrDeclared && !trustedNow && t.status !== 'PAUSED';

  // widths in units
  const unit = (n: TimelineNode): number => {
    switch (n.kind) {
      case 'credit':
        return 1;
      case 'grant':
        return 0.45;
      case 'closes':
        return 3.4;
      default:
        return 0.7;
    }
  };
  let total = 0.5 + nodes.reduce((s, n) => s + unit(n), 0);
  const remaining = Math.max(0, t.n - t.streak);
  if (wantGhost) total += remaining * 1 + 0.45 + 0.9;
  else total += 1.7;
  const u = (W - padL - padR) / total;

  let x = padL;
  let level = 0;
  let d = `M${x},${lv(0)}`;
  let lossD = '';
  let endedInLoss = false;
  const marks: Layout['marks'] = [];
  const texts: Layout['texts'] = [];
  const leads: Layout['leads'] = [];
  const clampX = (cx: number, half: number) => Math.min(Math.max(cx, half + 2), W - half - 2);
  // Leader labels sit in the band above the line; a label that would touch the previous one moves up a row.
  let lastRight = -Infinity;
  let lastRow = 0;
  const leader = (px: number, py: number, label: string) => {
    const half = label.length * 3.9;
    const cx = clampX(px, half);
    const row = cx - half < lastRight + 8 ? (lastRow === 0 ? 1 : 0) : 0;
    lastRight = cx + half;
    lastRow = row;
    const ty = topY - 50 - row * 22;
    leads.push({ x: px, y1: py - 9, y2: ty + 6 });
    texts.push({ x: cx, y: ty, text: label, cls: 't-lbl' });
  };

  x += 0.5 * u;
  d += ` L${x},${lv(0)}`;
  let lastDeclaredOrLossAt = -1;

  nodes.forEach((n, idx) => {
    if (n.kind !== 'loss' && n.kind !== 'declared') endedInLoss = false;
    switch (n.kind) {
      case 'credit': {
        level = n.level;
        d += ` L${x},${lv(level)}`;
        x += u;
        d += ` L${x},${lv(level)}`;
        texts.push({ x: x - u / 2, y: lv(level) - 11, text: String(level), cls: 't-lbl' });
        break;
      }
      case 'grant': {
        level = levels;
        d += ` L${x},${lv(level)}`;
        marks.push({ x, y: lv(level), kind: 'node' });
        const label = `Granted by ${n.by}`;
        leader(x, lv(level), label);
        x += unit(n) * u;
        d += ` L${x},${lv(level)}`;
        break;
      }
      case 'closes': {
        const x2 = x + unit(n) * u;
        d += ` L${x2},${lv(level)}`;
        texts.push({ x: (x + x2) / 2, y: lv(level) - 14, text: `${n.count} close${n.count === 1 ? '' : 's'}`, cls: 't-lbl' });
        x = x2;
        break;
      }
      case 'loss':
      case 'declared': {
        const label = n.kind === 'loss' ? n.caption : `Declared ${n.version}`;
        marks.push({ x, y: lv(level), kind: 'loss' });
        leader(x, lv(level), label);
        lossD += ` M${x + 3},${lv(level) + 3} L${x + unit(n) * u},${lv(0)}`;
        x += unit(n) * u;
        d += ` M${x},${lv(0)}`;
        level = 0;
        endedInLoss = true;
        lastDeclaredOrLossAt = idx;
        break;
      }
    }
  });
  void lastDeclaredOrLossAt;

  let ghostD = '';
  let endX = x;
  const endY = lv(level);
  if (wantGhost) {
    // Solid line stops at the current level; dashed steps show what is left to earn.
    marks.push({ x, y: lv(level), kind: 'node' });
    let gx = x;
    ghostD = `M${gx},${lv(level)}`;
    for (let k = level + 1; k <= t.n; k++) {
      ghostD += ` L${gx},${lv(k)}`;
      gx += u;
      ghostD += ` L${gx},${lv(k)}`;
      texts.push({ x: gx - u / 2, y: lv(k) - 11, text: String(k), cls: 't-lbl t-lbl-ghost' });
    }
    ghostD += ` L${gx},${lv(levels)}`;
    marks.push({ x: gx, y: lv(levels), kind: 'ghost' });
    texts.push({ x: clampX(gx, 28), y: lv(levels) - 14, text: 'Grant', cls: 't-lbl t-lbl-ghost' });
    texts.push({ x: clampX(x, 40), y: lv(level) + 24, text: `Now: ${t.endLabel}`, cls: 't-lbl', anchor: 'middle' });
    endX = gx;
  } else {
    const x2 = W - padR;
    endX = x2;
    if (endedInLoss) lossD += ` M${x},${lv(0)} L${x2},${lv(0)}`;
    else d += ` L${x2},${lv(level)}`;
  }
  return { d, lossD, ghostD, marks, texts, leads, endX, endY: lv(level) };
}

export function CellTimeline({ t }: { t: CellTimelineView }) {
  const [ref, { w }] = useSize<HTMLDivElement>();
  const W = Math.max(w, 200);
  const H = W < 380 ? 250 : 268;
  const L = layout(t, W, H);
  const lostOrDeclared = t.nodes.some((n) => n.kind === 'loss' || n.kind === 'declared');
  const trustedNow = t.status === 'TRUSTED';
  const endCls = trustedNow ? 't-end-trusted' : 't-end-review';
  const showEnd = lostOrDeclared || trustedNow;
  const desc = t.nodes
    .map((n) => {
      switch (n.kind) {
        case 'credit':
          return `credit ${n.level}`;
        case 'grant':
          return `granted by ${n.by}`;
        case 'closes':
          return `${n.count} closes`;
        case 'loss':
          return n.caption;
        case 'declared':
          return `declared ${n.version}`;
      }
    })
    .join(', ');
  return (
    <div className="tl-wrap" ref={ref}>
      {w > 0 && (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${t.title}: ${desc || 'no history yet'}, now ${t.endLabel}`}>
          {L.ghostD && <path className="t-ghost" d={L.ghostD} />}
          <path className="t-line" d={L.d} />
          {L.lossD && <path className="t-loss" d={L.lossD} />}
          {L.leads.map((l, i) => (
            <line key={i} className="t-lead" x1={l.x} x2={l.x} y1={l.y1} y2={l.y2} />
          ))}
          {L.marks.map((m, i) => (
            <circle key={i} className={m.kind === 'loss' ? 't-node-loss' : m.kind === 'ghost' ? 't-node-ghost' : 't-node'} cx={m.x} cy={m.y} r={8} />
          ))}
          {L.texts.map((tx, i) => (
            <text key={i} className={tx.cls} x={tx.x} y={tx.y} textAnchor={tx.anchor ?? 'middle'}>
              {tx.text}
            </text>
          ))}
          {showEnd && (
            <text className={`t-end ${endCls}`} x={W - 6} y={lostOrDeclared ? H - 8 : L.endY - 14} textAnchor="end">
              {t.endLabel}
            </text>
          )}
        </svg>
      )}
    </div>
  );
}
