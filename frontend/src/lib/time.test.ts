import { describe, expect, it } from 'vitest';
import { timeAgo } from './time';

const now = new Date('2026-10-03T20:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

describe('timeAgo', () => {
  it('speaks in minutes, hours and days, then gives the date', () => {
    expect(timeAgo(ago(0), now)).toBe('just now');
    expect(timeAgo(ago(59_000), now)).toBe('just now');
    expect(timeAgo(ago(60_000), now)).toBe('1 minute ago');
    expect(timeAgo(ago(5 * 60_000), now)).toBe('5 minutes ago');
    expect(timeAgo(ago(3 * 3_600_000), now)).toBe('3 hours ago');
    expect(timeAgo(ago(24 * 3_600_000), now)).toBe('yesterday');
    expect(timeAgo(ago(3 * 24 * 3_600_000), now)).toBe('3 days ago');
    expect(timeAgo(ago(7 * 24 * 3_600_000), now)).toBe('26 Sept 2026');
    // Midday, so the date reads the same in every time zone the test might run in.
    expect(timeAgo('2025-01-02T12:00:00Z', now)).toBe('2 Jan 2025');
  });

  it('says nothing for a date it cannot read, rather than NaN', () => {
    expect(timeAgo('not a date', now)).toBe('');
    expect(timeAgo('', now)).toBe('');
  });

  it('uses the real clock when not given one', () => {
    expect(timeAgo(new Date().toISOString())).toBe('just now');
  });
});
