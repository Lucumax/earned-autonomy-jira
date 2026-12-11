import { describe, expect, it } from 'vitest';
import type { State, TimelinePoint } from '../../src/engine';
import { withCurrentPoint } from '../../src/forge/snapshot';
import { mergeRuns } from '../../static/agents-ui/src/payload';

const pt = (step: string, at: number, needsYou: number, streak = 0, closes = 0, status: TimelinePoint['kestrelVpn'] = 'NEEDS_REVIEW'): TimelinePoint => ({
  step, at, needsYou, reviewsNoLongerDone: closes, kestrelVpn: status, kestrelVpnStreak: streak,
});
const short = (pts: TimelinePoint[]) => pts.map((p) => `${p.step}:${p.needsYou}`);

describe('the Needs you chart on live points', () => {
  const started = Array.from({ length: 44 }, (_, i) => pt('bind', i, i + 1));

  it('44 tickets started one by one are one point, at 44', () => {
    expect(short(mergeRuns(started))).toEqual(['bind:44']);
  });

  it('an approval saved by the trigger as a close is still an approval', () => {
    const pts = [...started, pt('approve', 50, 43, 1), pt('close', 51, 42, 2), pt('approve', 52, 41, 3)];
    expect(short(mergeRuns(pts))).toEqual(['bind:44', 'approve:41']);
  });

  it('keeps grant, Trusted closes and the reopen as their own points', () => {
    const pts = [
      ...started, pt('approve', 50, 41, 3), pt('grant', 60, 41, 3, 0, 'TRUSTED'),
      ...Array.from({ length: 32 }, (_, i) => pt('close', 70 + i, 40 - i, 3, i + 1, 'TRUSTED')),
      pt('reopen', 200, 10, 0, 32),
    ];
    expect(short(mergeRuns(pts, [{ at: 150, cause: 'REOPEN', issue: 'HELP-1' }]))).toEqual(['bind:44', 'approve:41', 'grant:41', 'close:9', 'reopen:10']);
    // a point that says reopen with no reopen in the record is only "now"
    expect(short(mergeRuns(pts))[4]).toBe('now:10');
  });

  it("a person's close without credit is not called a Trusted close", () => {
    expect(short(mergeRuns([...started, pt('close', 50, 43)]))).toEqual(['bind:44', 'left:43']);
  });

  it('starts saved under mixed names (live record, Dec 9) are still one point', () => {
    const mixed = started.map((p, i) => (i % 5 === 4 ? { ...p, step: i % 2 ? 'event' : 'reconcile' } : p));
    expect(short(mergeRuns(mixed))).toEqual(['bind:44']);
  });

  it('a check that changed nothing adds no point', () => {
    expect(short(mergeRuns([...started, pt('reconcile', 50, 44)]))).toEqual(['bind:44']);
  });

  it('a lost last point is restored from the state, so the chart ends at the count on the page', () => {
    const state = { counters: { needsYou: 41, reviewsNoLongerDone: 0 } } as unknown as State;
    const stored = [...started, pt('approve', 50, 43, 1), pt('approve', 51, 42, 2)];
    const full = withCurrentPoint(stored, state, { status: 'NEEDS_REVIEW', streak: 3 }, 60);
    // the added point is a read of the present (LIVEFIX 8); its difference is the third approval, so it joins that run (R2 F1)
    expect(short(mergeRuns(full))).toEqual(['bind:44', 'approve:41']);
    expect(withCurrentPoint(full, state, { status: 'NEEDS_REVIEW', streak: 3 }, 70)).toHaveLength(full.length);
    expect(withCurrentPoint([], state, { status: 'NEEDS_REVIEW', streak: 3 }, 70)).toEqual([]);
  });
});
