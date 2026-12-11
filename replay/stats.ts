// Seeded bootstrap over histories (PREREG.md sections 6 and 8).

import { Rng } from './prng';

export const BOOT_SEED = 4242;
export const BOOT_B = 2000;

export interface Interval {
  est: number;
  lo: number;
  hi: number;
}

/** B resamples of n history indices, drawn once and reused for every statistic (so differences are paired). */
export function makeResamples(n: number, B = BOOT_B, seed = BOOT_SEED): Int32Array[] {
  const rng = new Rng(seed);
  const out: Int32Array[] = [];
  for (let b = 0; b < B; b++) {
    const idx = new Int32Array(n);
    for (let i = 0; i < n; i++) idx[i] = rng.int(n);
    out.push(idx);
  }
  return out;
}

function percentile(sorted: number[], p: number): number {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * sorted.length)));
  return sorted[i] as number;
}

export function interval(est: number, samples: number[]): Interval {
  const s = [...samples].sort((a, b) => a - b);
  return { est, lo: percentile(s, 0.025), hi: percentile(s, 0.975) };
}

/** Pooled ratio sum(num)/sum(den)*scale with a bootstrap interval, resampling histories. */
export function ratioCI(num: readonly number[], den: readonly number[], scale: number, rs: readonly Int32Array[]): Interval {
  const point = (idx: ArrayLike<number>): number => {
    let a = 0;
    let d = 0;
    for (let i = 0; i < idx.length; i++) {
      a += num[idx[i] as number] as number;
      d += den[idx[i] as number] as number;
    }
    return d === 0 ? 0 : (a / d) * scale;
  };
  const all = new Int32Array(num.length);
  for (let i = 0; i < all.length; i++) all[i] = i;
  return interval(point(all), rs.map((r) => point(r)));
}

/** Paired difference of two pooled ratios (a minus b) that share one denominator. */
export function diffCI(a: readonly number[], b: readonly number[], den: readonly number[], scale: number, rs: readonly Int32Array[]): Interval {
  const point = (idx: ArrayLike<number>): number => {
    let x = 0;
    let y = 0;
    let d = 0;
    for (let i = 0; i < idx.length; i++) {
      const j = idx[i] as number;
      x += a[j] as number;
      y += b[j] as number;
      d += den[j] as number;
    }
    return d === 0 ? 0 : ((x - y) / d) * scale;
  };
  const all = new Int32Array(a.length);
  for (let i = 0; i < all.length; i++) all[i] = i;
  return interval(point(all), rs.map((r) => point(r)));
}

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

/** Median days with a cluster bootstrap over histories (each history carries a list of observed days). */
export function medianCI(perHistory: readonly (readonly number[])[], rs: readonly Int32Array[]): Interval | null {
  const flat = perHistory.flat();
  const est = median(flat);
  if (est === null) return null;
  const samples: number[] = [];
  for (const r of rs) {
    const xs: number[] = [];
    for (let i = 0; i < r.length; i++) {
      const rows = perHistory[r[i] as number] as readonly number[];
      for (const v of rows) xs.push(v);
    }
    const m = median(xs);
    if (m !== null) samples.push(m);
  }
  if (samples.length === 0) return { est, lo: est, hi: est };
  return interval(est, samples);
}

export function round6(x: number): number {
  return Math.round(x * 1e6) / 1e6;
}
