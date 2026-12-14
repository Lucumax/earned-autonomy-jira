// What the admin page should say to do next, worked out from the view the resolver already sends. Pure text logic, no Forge imports.
import type { AdminView } from '../forge/admin';

export interface SetupHint {
  /** Checks that pass, and how many there are. */
  passing: number;
  total: number;
  /** The one thing to do next. */
  next: string;
  /** True when nothing is left to do. */
  allClear: boolean;
}

/** The first sentence of a check line, so a long "Missing" line becomes a short instruction. */
const firstSentence = (t: string): string => {
  const m = /^(.+?[.!?])(\s|$)/.exec(t);
  return m ? m[1]! : t;
};

export function setupHint(view: Pick<AdminView, 'quickStart' | 'setup'>): SetupHint {
  const items = view.setup.items;
  const passing = items.filter((i) => i.ok).length;
  // Every check passes: nothing is next, even if a quick start step (which tracks a button press, not a check) is still open.
  const step = items.every((i) => i.ok) ? undefined : view.quickStart.find((q) => q.state === 'next');
  if (step) {
    return { passing, total: items.length, allClear: false, next: `Do quick start step ${step.n} first: ${step.title}. Most lines below turn green as you go.` };
  }
  const first = items.find((i) => !i.ok);
  if (first) return { passing, total: items.length, allClear: false, next: `Next: ${firstSentence(first.text)}` };
  return { passing, total: items.length, allClear: true, next: 'Every check passes.' };
}
