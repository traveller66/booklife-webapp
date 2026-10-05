import { describe, expect, it } from 'vitest';
import {
  addDays,
  lastDays,
  RECENT_DAYS,
  streakThreshold,
  summarize,
  weekStart,
  type GoalSettings,
} from './goals.days';

/** The arithmetic of the writer's days, in plain Node: no database, no clock. */

const settings: GoalSettings = {
  today: '2026-10-07', // a Wednesday
  timeZone: 'Europe/London',
  dailyTarget: 500,
  weeklyTarget: 3000,
};

describe('addDays', () => {
  it('moves forwards and backwards across months, years and leap days', () => {
    expect(addDays('2026-10-05', 1)).toBe('2026-10-06');
    expect(addDays('2026-10-05', 0)).toBe('2026-10-05');
    expect(addDays('2026-10-01', -1)).toBe('2026-09-30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-10-05', -29)).toBe('2026-09-06');
  });

  it('is not moved by clock changes: a day is a date, not 24 hours somewhere', () => {
    // The last Sunday of October and of March, when Europe changes its clocks.
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
    expect(addDays('2027-03-28', -1)).toBe('2027-03-27');
  });

  it('refuses anything that is not a day', () => {
    for (const bad of ['', '2026-10-5', '05-10-2026', '2026/10/05', '2026-10-05T00:00:00Z', 'today']) {
      expect(() => addDays(bad, 1), bad).toThrow(/Not a day/);
    }
  });
});

describe('weekStart', () => {
  it('finds the Monday of the week, Monday itself included, Sunday the last day', () => {
    expect(weekStart('2026-10-05')).toBe('2026-10-05'); // Monday
    expect(weekStart('2026-10-07')).toBe('2026-10-05'); // Wednesday
    expect(weekStart('2026-10-11')).toBe('2026-10-05'); // Sunday
    expect(weekStart('2026-10-12')).toBe('2026-10-12'); // the next Monday
    expect(weekStart('2027-01-01')).toBe('2026-12-28'); // across the new year
  });
});

describe('streakThreshold', () => {
  it('is the daily target, or one word while there is none', () => {
    expect(streakThreshold(500)).toBe(500);
    expect(streakThreshold(null)).toBe(1);
  });
});

describe('lastDays', () => {
  it('gives every one of the days, oldest first and today last, with zeros where nothing was added', () => {
    const days = lastDays('2026-10-07', [
      { day: '2026-10-07', words: 120 },
      { day: '2026-10-01', words: 900 },
    ]);
    expect(days).toHaveLength(RECENT_DAYS);
    expect(days[0]).toEqual({ day: '2026-09-08', words: 0 });
    expect(days[RECENT_DAYS - 1]).toEqual({ day: '2026-10-07', words: 120 });
    expect(days.find((d) => d.day === '2026-10-01')).toEqual({ day: '2026-10-01', words: 900 });
    expect(days.reduce((sum, d) => sum + d.words, 0)).toBe(1020);
  });

  it('ignores rows outside the window, and takes another length', () => {
    const days = lastDays(
      '2026-10-07',
      [
        { day: '2026-10-08', words: 5 },
        { day: '2026-10-04', words: 5 },
      ],
      3,
    );
    expect(days).toEqual([
      { day: '2026-10-05', words: 0 },
      { day: '2026-10-06', words: 0 },
      { day: '2026-10-07', words: 0 },
    ]);
  });
});

describe('summarize', () => {
  it('puts today, the week from Monday, the streak and the thirty days together', () => {
    const goals = summarize(
      settings,
      [
        { day: '2026-10-04', words: 1000 }, // the Sunday before: last week
        { day: '2026-10-05', words: 600 },
        { day: '2026-10-06', words: 450 },
        { day: '2026-10-07', words: 200 },
      ],
      1,
    );
    expect(goals).toMatchObject({
      today: '2026-10-07',
      timeZone: 'Europe/London',
      dailyTarget: 500,
      weeklyTarget: 3000,
      todayWords: 200,
      weekStart: '2026-10-05',
      weekWords: 1250,
      streak: 1,
    });
    expect(goals.days).toHaveLength(RECENT_DAYS);
  });

  it('says zero for a day, a week and a streak with nothing written, targets or none', () => {
    const goals = summarize({ ...settings, dailyTarget: null, weeklyTarget: null }, [], 0);
    expect(goals).toMatchObject({
      todayWords: 0,
      weekWords: 0,
      streak: 0,
      dailyTarget: null,
      weeklyTarget: null,
    });
    expect(goals.days.every((d) => d.words === 0)).toBe(true);
  });

  it('counts a Monday’s week as that day alone', () => {
    const goals = summarize(
      { ...settings, today: '2026-10-12' },
      [
        { day: '2026-10-11', words: 300 },
        { day: '2026-10-12', words: 40 },
      ],
      2,
    );
    expect(goals.weekStart).toBe('2026-10-12');
    expect(goals.weekWords).toBe(40);
  });
});
