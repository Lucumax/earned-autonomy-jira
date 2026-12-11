import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const base = { viewBox: '0 0 28 28', fill: 'none', 'aria-hidden': true, focusable: false } as const;

/** Amber clock: Needs review. */
export const ClockIcon = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="14" cy="14" r="11.2" stroke="currentColor" strokeWidth="2.6" />
    <path d="M14 7.8V14.4l4.4 2.7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
/** Green check: Trusted. */
export const CheckIcon = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="14" cy="14" r="12.4" fill="currentColor" />
    <path d="M8.4 14.4l3.9 3.9 7.4-8.1" stroke="var(--ea-surface)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
/** Blue eye: Spot check. */
export const EyeIcon = (p: P) => (
  <svg {...base} {...p}>
    <path d="M2.4 14C5.2 8.8 9.3 6.4 14 6.4s8.8 2.4 11.6 7.6C22.8 19.2 18.7 21.6 14 21.6S5.2 19.2 2.4 14z" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
    <circle cx="14" cy="14" r="3.9" fill="currentColor" />
  </svg>
);
/** Grey pause: Hold or Paused. */
export const PauseIcon = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="14" cy="14" r="11.2" stroke="currentColor" strokeWidth="2.6" />
    <path d="M11.2 9.8v8.4M16.8 9.8v8.4" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
  </svg>
);
export const WarnIcon = (p: P) => (
  <svg {...base} {...p}>
    <path d="M14 3.6L26 24.4H2L14 3.6z" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M14 11v6.2" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
    <circle cx="14" cy="20.6" r="1.7" fill="currentColor" />
  </svg>
);
export const SunIcon = (p: P) => (
  <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden focusable="false" {...p}>
    <circle cx="10" cy="10" r="3.6" stroke="currentColor" strokeWidth="1.8" />
    <path d="M10 2v2.4M10 15.6V18M2 10h2.4M15.6 10H18M4.3 4.3l1.7 1.7M14 14l1.7 1.7M15.7 4.3L14 6M6 14l-1.7 1.7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);
export const MoonIcon = (p: P) => (
  <svg viewBox="0 0 20 20" width="16" height="16" fill="none" aria-hidden focusable="false" {...p}>
    <path d="M16.4 12.2A7 7 0 017.8 3.6 7 7 0 1016.4 12.2z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
);

/** The product mark: a rising ladder inside a rounded square. Original geometry. */
export const BrandMark = (p: P) => (
  <svg viewBox="0 0 40 40" aria-hidden focusable="false" {...p}>
    <rect width="40" height="40" rx="10" fill="var(--ea-teal-solid)" />
    <rect x="8" y="24" width="6" height="8" rx="1.6" fill="#fff" />
    <rect x="17" y="17" width="6" height="15" rx="1.6" fill="#fff" />
    <rect x="26" y="8" width="6" height="24" rx="1.6" fill="#fff" />
  </svg>
);

export type StatusKind = 'trusted' | 'review' | 'spot' | 'hold' | 'paused';
export const statusIcon = (k: StatusKind, props?: P) => {
  switch (k) {
    case 'trusted':
      return <CheckIcon {...props} />;
    case 'review':
      return <ClockIcon {...props} />;
    case 'spot':
      return <EyeIcon {...props} />;
    default:
      return <PauseIcon {...props} />;
  }
};
export const statusWord: Record<StatusKind, string> = {
  trusted: 'Trusted',
  review: 'Needs review',
  spot: 'Spot check',
  hold: 'Hold',
  paused: 'Paused',
};
