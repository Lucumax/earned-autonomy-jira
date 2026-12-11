import { describe, expect, it } from 'vitest';
import { explain, formatClock, formatDate, formatWeekday, parseTimeZone, resolveTimeZone, texts } from '../../src/engine';
import { KESTREL, LEO, agentCloser, builder, cfg, decide, derive, trustedWorld, work } from './helpers';

// 2026-12-10 04:14 UTC is 2026-12-09 11:14 PM in New York (EST).
const NIGHT = Date.UTC(2026, 11, 10, 4, 14, 0);

describe('times a person reads carry a zone label', () => {
  it('default is UTC and says so', () => {
    expect(formatClock(NIGHT)).toBe('4:14 AM UTC');
    expect(formatClock(NIGHT, undefined)).toBe('4:14 AM UTC');
    expect(formatClock(NIGHT, null)).toBe('4:14 AM UTC');
  });

  it('a named zone prints local time and its label', () => {
    expect(formatClock(NIGHT, 'America/New_York')).toBe('11:14 PM EST');
    expect(formatClock(NIGHT, 'America/Los_Angeles')).toBe('8:14 PM PST');
  });

  it('daylight saving: both sides of the spring change and of the autumn change', () => {
    // US spring forward 2026-03-08 at 07:00 UTC (2:00 AM EST becomes 3:00 AM EDT).
    expect(formatClock(Date.UTC(2026, 2, 8, 6, 59), 'America/New_York')).toBe('1:59 AM EST');
    expect(formatClock(Date.UTC(2026, 2, 8, 7, 0), 'America/New_York')).toBe('3:00 AM EDT');
    // US fall back 2026-11-01 at 06:00 UTC (2:00 AM EDT becomes 1:00 AM EST).
    expect(formatClock(Date.UTC(2026, 10, 1, 5, 59), 'America/New_York')).toBe('1:59 AM EDT');
    expect(formatClock(Date.UTC(2026, 10, 1, 6, 0), 'America/New_York')).toBe('1:00 AM EST');
  });

  it('never prints a narrow no-break or no-break space', () => {
    for (const tz of [undefined, 'America/New_York', 'Asia/Kolkata', 'Europe/London']) {
      expect(formatClock(NIGHT, tz)).not.toMatch(/[\u202f\u00a0]/);
      expect(formatClock(NIGHT, tz)).toMatch(/^\d{1,2}:\d{2} [AP]M \S+$/);
    }
  });

  it('an unknown, empty or odd zone falls back to UTC and never throws', () => {
    for (const bad of ['Mars/Olympus', '', '   ', 'EST5EDT-not', 'x'.repeat(200), '../etc', undefined, null, 42 as unknown as string]) {
      expect(() => formatClock(NIGHT, bad)).not.toThrow();
      expect(formatClock(NIGHT, bad)).toBe('4:14 AM UTC');
      expect(formatDate(NIGHT, bad)).toBe('2026-12-10');
      expect(resolveTimeZone(bad)).toBe('UTC');
      expect(parseTimeZone(bad)).toBeNull();
    }
    expect(parseTimeZone('America/New_York')).toBe('America/New_York');
    // a time that is not a number prints as the epoch instead of throwing
    expect(formatClock(Number.NaN, 'America/New_York')).toBe('7:00 PM EST');
  });

  it('formatDate rolls the date with the zone: 11 PM local is the next day in UTC', () => {
    expect(formatDate(NIGHT)).toBe('2026-12-10');
    expect(formatDate(NIGHT, 'America/New_York')).toBe('2026-12-09');
    expect(formatDate(Date.UTC(2026, 11, 9, 23, 30), 'Asia/Tokyo')).toBe('2026-12-10');
    expect(formatWeekday(NIGHT, 'America/New_York')).toBe('Wed');
    expect(formatWeekday(NIGHT)).toBe('Thu');
  });
});

describe('the texts take the zone, and only the text changes', () => {
  it('lostTrustText and expiredText use it', () => {
    expect(texts.lostTrustText('HELP-41', 'REOPEN', NIGHT, 'America/New_York')).toBe('Needs review again: HELP-41 was reopened by its requester at 11:14 PM EST.');
    expect(texts.lostTrustText('HELP-41', 'REOPEN', NIGHT)).toBe('Needs review again: HELP-41 was reopened by its requester at 4:14 AM UTC.');
    expect(texts.lostTrustText(null, 'NEW_VERSION', NIGHT, 'Nowhere/Bad')).toBe('Needs review again: an admin declared a new version at 4:14 AM UTC.');
    expect(texts.lostTrustText('X-1', 'EXPIRED', NIGHT, 'America/New_York')).toBe('Needs review again: the grant expired on 2026-12-09.');
    expect(texts.expiredText('VPN', NIGHT, 'America/New_York')).toBe('Needs review: the grant for VPN expired on 2026-12-09.');
  });

  it('a refusal and a status line use the zone, and the decision is the same with any zone', () => {
    const { b, config } = trustedWorld();
    work(b, 'HELP-41', KESTREL, 'vpn', LEO);
    b.trustedClose('HELP-41', KESTREL);
    b.at(Date.UTC(2026, 11, 2, 4, 14, 0));
    b.reopen('HELP-41', LEO);
    work(b, 'HELP-43');
    const st = derive(b, config);
    const plain = decide(st, config, 'HELP-43', agentCloser(KESTREL));
    const ny = decide(st, config, 'HELP-43', agentCloser(KESTREL), { flags: { timeZone: 'America/New_York' } });
    const bad = decide(st, config, 'HELP-43', agentCloser(KESTREL), { flags: { timeZone: 'Not/AZone' } });
    expect(plain.text).toBe('Needs review again: HELP-41 was reopened by its requester at 4:14 AM UTC.');
    expect(ny.text).toBe('Needs review again: HELP-41 was reopened by its requester at 11:14 PM EST.');
    expect(bad.text).toBe(plain.text);
    // Same gate decision in every field except the words.
    const { text: _a, ...p } = plain;
    const { text: _b, ...n } = ny;
    expect(n).toEqual(p);
    expect(plain.pass).toBe(false);
    expect(plain.code).toBe('LOST_TRUST:HELP-41');

    // explain() prints the same loss with the zone, and the lines are otherwise identical.
    const a = explain(st);
    const z = explain(st, {}, 'America/New_York');
    expect(z.filter((l) => l.includes('11:14 PM EST'))).toHaveLength(1);
    expect(z.map((l) => l.replace('11:14 PM EST', '4:14 AM UTC'))).toEqual(a);
  });

  it('the Trusted-since line names the zone too', () => {
    const { b, config } = trustedWorld(cfg());
    const st = derive(b, config);
    const line = (tz?: string) => explain(st, {}, tz).find((l) => l.startsWith('Kestrel, VPN'))!;
    expect(line()).toMatch(/Trusted since \d+:\d\d [AP]M UTC by /);
    expect(line('America/New_York')).toMatch(/Trusted since \d+:\d\d [AP]M E[SD]T by /);
  });
});

void builder;
