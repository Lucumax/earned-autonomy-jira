/** Geometry for the step line of the "tickets awaiting review" chart. Pure, so a test can check it without a browser. */

export interface Pt {
  x: number;
  y: number;
}

/** One piece of the step line: a flat run, or the jump into point `to`. */
export interface StepSegment {
  d: string;
  kind: 'run' | 'jump';
  /** Index of the point the piece arrives at (a run: the point it starts from). */
  to: number;
}

/**
 * A step line: each value is held flat until the next point, where it jumps straight up or down. Nothing is drawn between two
 * points that was not measured, which a smoothed curve does. `xEnd` carries the last value to the right edge so its label has room.
 * The jump into a point is its own piece so it can be coloured by what caused it.
 */
export function stepSegments(pts: readonly Pt[], xEnd: number): StepSegment[] {
  const out: StepSegment[] = [];
  for (let i = 1; i < pts.length; i++) {
    out.push({ d: `M${pts[i - 1]!.x},${pts[i - 1]!.y} H${pts[i]!.x}`, kind: 'run', to: i - 1 });
    out.push({ d: `M${pts[i]!.x},${pts[i - 1]!.y} V${pts[i]!.y}`, kind: 'jump', to: i });
  }
  const last = pts[pts.length - 1];
  if (last) out.push({ d: `M${last.x},${last.y} H${Math.max(xEnd, last.x)}`, kind: 'run', to: pts.length - 1 });
  return out;
}

/** The whole line as one path, for the filled area under it. */
export function stepArea(pts: readonly Pt[], xEnd: number, base: number): string {
  if (pts.length === 0) return '';
  let d = `M${pts[0]!.x},${pts[0]!.y}`;
  for (let i = 1; i < pts.length; i++) d += ` H${pts[i]!.x} V${pts[i]!.y}`;
  const last = pts[pts.length - 1]!;
  return `${d} H${Math.max(xEnd, last.x)} V${base} H${pts[0]!.x} Z`;
}

/** Which points show their number: the first, the last, and every point where the value moved. */
export function labelledValues(values: readonly number[]): boolean[] {
  return values.map((v, i) => i === 0 || i === values.length - 1 || v !== values[i - 1]);
}
