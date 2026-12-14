import type { SeriesPoint } from '../contract';
import { labelledValues, stepArea, stepSegments } from '../chartSteps';
import { useSize } from '../hooks';

function wrap(s: string, max: number): string[] {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

export function NeedsChart({ series }: { series: SeriesPoint[] }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const W = Math.max(w, 120);
  const H = Math.max(h, 150);
  const phone = W < 420;
  const charW = phone ? 7.4 : 7;
  const maxChars = phone ? 10 : 22;
  const n = series.length;
  const isLoss = series.map((s) => s.tone === 'loss' && s.caption !== '');
  // The cause of a loss is written next to its number, in amber, above the line.
  const lossLines = series.map((s, i) => (isLoss[i] ? wrap(s.caption, maxChars) : []));
  const lossRows = Math.max(0, ...lossLines.map((l) => l.length));
  const padL = 30;
  const padR = 16;
  const tail = phone ? 46 : 58;
  // Phone: neighbouring captions take turns on two rows under the axis, so each step can keep its cause.
  // The bottom margin follows the tallest caption, so a three-line caption on the second row stays inside the card (never less than 96).
  const capLines = Math.max(1, ...series.map((s) => wrap(s.caption, phone ? 12 : 16).length));
  const bottom = phone ? Math.max(96, 22 + (capLines * 16 + 2) + (capLines - 1) * 16 + 16) : 58;
  const top = 34 + lossRows * 17;
  const base = H - bottom;
  const max = Math.max(1, ...series.map((s) => s.value));
  const y = (v: number) => base - (v / max) * (base - top);
  const xEnd = W - padR;
  const x = (i: number) => (n === 1 ? padL + 20 : padL + (i * (xEnd - tail - padL)) / (n - 1));
  const pts = series.map((s, i) => ({ x: x(i), y: y(s.value) }));
  const segs = n > 1 ? stepSegments(pts, xEnd) : [];
  const area = n > 1 ? stepArea(pts, xEnd, base) : '';
  const stub = n === 1 ? `M${padL},${pts[0]!.y} L${padL + 54},${pts[0]!.y}` : '';
  const showVal = labelledValues(series.map((s) => s.value));

  // Captions of ordinary steps sit under the axis, kept left to right while they do not touch each other or the last one.
  const boxes = series.map((s, i) => {
    const lines = wrap(s.caption, phone ? 12 : 16);
    const wpx = Math.max(...lines.map((l) => l.length), 0) * charW;
    const cx = Math.min(Math.max(x(i), wpx / 2 + 2), W - wpx / 2 - 2);
    return { cx, wpx, lines };
  });
  const rowOf = (i: number) => (phone ? i % 2 : 0);
  const rowStep = Math.max(1, ...boxes.map((b) => b.lines.length)) * 16 + 2;
  const captionAt: boolean[] = series.map(() => false);
  const lastBox = boxes[n - 1]!;
  const lastShown = series[n - 1]!.caption !== '' && !isLoss[n - 1];
  if (lastShown) captionAt[n - 1] = true;
  const lastRight = [-Infinity, -Infinity];
  series.forEach((s, i) => {
    if (i === n - 1 || s.caption === '' || isLoss[i]) return;
    const b = boxes[i]!;
    const r = rowOf(i);
    const clearOfLast = !lastShown || r !== rowOf(n - 1) || b.cx + b.wpx / 2 + 8 <= lastBox.cx - lastBox.wpx / 2;
    if (clearOfLast && b.cx - b.wpx / 2 >= lastRight[r]! + 8) {
      captionAt[i] = true;
      lastRight[r] = b.cx + b.wpx / 2;
    }
  });

  return (
    <div className="chart-wrap" ref={ref} role="img" aria-label={`Tickets awaiting review over time: ${series.map((s) => `${s.value} ${s.caption}`.trim()).join(', then ')}`}>
      {w > 0 && (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <line className="c-axis" x1={padL - 10} x2={xEnd} y1={base} y2={base} />
          {area && <path className="c-area" d={area} />}
          {segs.map((sg, i) => (
            <path key={i} className={`c-line${sg.kind === 'jump' && isLoss[sg.to] ? ' c-line-loss' : ''}`} d={sg.d} />
          ))}
          {stub && <path className="c-line" d={stub} />}
          {n === 1 && (
            <text className="c-cap" x={padL + 80} y={pts[0]!.y + 5} textAnchor="start" style={{ textAnchor: 'start' }}>
              The line grows as work is reviewed.
            </text>
          )}
          {pts.map((p, i) => {
            const last = i === n - 1;
            const loss = isLoss[i];
            const lines = lossLines[i]!;
            const wpx = Math.max(0, ...lines.map((l) => l.length)) * charW;
            // A value sits above-right of its dot, over the flat run that starts there. A loss caption stacks above its value;
            // it moves left only if it would run off the right edge.
            const tx = p.x + 9;
            const capX = Math.min(tx, W - 2 - wpx);
            return (
              <g key={i}>
                <circle className={`c-dot${last ? ' c-dot-end' : ''}${loss ? ' c-dot-loss' : ''}`} cx={p.x} cy={p.y} r={showVal[i] ? 6.5 : 4.5} />
                {showVal[i] && (
                  <text className={`c-val${last ? ' c-val-last' : ''}${loss ? ' c-val-loss' : ''}`} x={tx} y={p.y - 11}>
                    {series[i]!.value}
                  </text>
                )}
                {loss &&
                  lines.map((l, k) => (
                    <text key={k} className="c-cap c-cap-loss c-cap-above" x={capX} y={p.y - 11 - (last ? 28 : 24) - (lines.length - 1 - k) * 16}>
                      {l}
                    </text>
                  ))}
                {captionAt[i] &&
                  boxes[i]!.lines.map((l, k) => (
                    <text key={k} className="c-cap" x={boxes[i]!.cx} y={base + 22 + rowOf(i) * rowStep + k * 16}>
                      {l}
                    </text>
                  ))}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
