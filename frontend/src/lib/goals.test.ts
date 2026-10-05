import { afterEach, describe, expect, it } from 'vitest';
import { fakeApi, makeGoals, type FakeApi } from '../test/fake-api';
import {
  column,
  DAILY_TARGET_MAX,
  formatNumber,
  getGoals,
  longDay,
  niceScale,
  parseTarget,
  progress,
  recentTotals,
  shortDay,
  streakThreshold,
  targetsDraft,
  targetsPatch,
  todayCounts,
  updateGoals,
  WEEKLY_TARGET_MAX,
  wordsCount,
} from './goals';

describe('the goals API functions', () => {
  let api: FakeApi;

  afterEach(() => {
    api?.restore();
  });

  it('read the goals, in the account’s zone, and set the targets', async () => {
    api = fakeApi({ goals: makeGoals({}, { 0: 120 }) });
    api.account.timeZone = 'Europe/London';
    const goals = await getGoals();
    expect(goals).toMatchObject({ today: '2026-10-07', todayWords: 120, timeZone: 'Europe/London' });
    expect(goals.days).toHaveLength(30);
    expect(api.calls[0]).toEqual({ method: 'GET', url: '/api/goals' });

    const saved = await updateGoals({ dailyTarget: 500, weeklyTarget: null });
    expect(saved).toMatchObject({ dailyTarget: 500, weeklyTarget: null });
    expect(api.calls.at(-1)).toEqual({
      method: 'PATCH',
      url: '/api/goals',
      body: { dailyTarget: 500, weeklyTarget: null },
    });
  });

  it('pass the server’s refusal through', async () => {
    api = fakeApi();
    await expect(updateGoals({ dailyTarget: 0 })).rejects.toMatchObject({
      kind: 'invalid',
      issues: [{ path: 'dailyTarget', message: 'A daily target is at least one word.' }],
    });
  });
});

describe('wording', () => {
  it('says a day in full and in short, without the browser’s locale or zone', () => {
    expect(longDay('2026-10-05')).toBe('Monday 5 October');
    expect(longDay('2027-01-01')).toBe('Friday 1 January');
    expect(longDay('2028-02-29')).toBe('Tuesday 29 February');
    expect(shortDay('2026-09-07')).toBe('7 Sep');
    expect(shortDay('2026-12-25')).toBe('25 Dec');
    expect(() => longDay('5 October')).toThrow(/Not a day/);
  });

  it('counts words with the thousands marked, and one word as a word', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(1667)).toBe('1,667');
    expect(formatNumber(700000)).toBe('700,000');
    expect(wordsCount(1)).toBe('1 word');
    expect(wordsCount(0)).toBe('0 words');
    expect(wordsCount(2100)).toBe('2,100 words');
  });
});

describe('progress', () => {
  it('is the share of the target, held between 0 and 1, and null without a target', () => {
    expect(progress(250, 500)).toBe(0.5);
    expect(progress(0, 500)).toBe(0);
    expect(progress(900, 500)).toBe(1);
    expect(progress(-5, 500)).toBe(0);
    expect(progress(300, null)).toBeNull();
    expect(progress(300, 0)).toBeNull();
  });

  it('keeps the streak at the daily target, or at one word without one', () => {
    expect(streakThreshold(500)).toBe(500);
    expect(streakThreshold(null)).toBe(1);
    expect(todayCounts({ todayWords: 499, dailyTarget: 500 })).toBe(false);
    expect(todayCounts({ todayWords: 500, dailyTarget: 500 })).toBe(true);
    expect(todayCounts({ todayWords: 0, dailyTarget: null })).toBe(false);
    expect(todayCounts({ todayWords: 1, dailyTarget: null })).toBe(true);
  });

  it('totals the days, finds the best, and counts the days with words', () => {
    expect(
      recentTotals([
        { day: '2026-10-01', words: 300 },
        { day: '2026-10-02', words: 0 },
        { day: '2026-10-03', words: 900 },
        { day: '2026-10-04', words: 900 }, // a tie keeps the first
      ]),
    ).toEqual({ total: 2100, best: { day: '2026-10-03', words: 900 }, written: 3 });
    expect(recentTotals([{ day: '2026-10-01', words: 0 }])).toEqual({ total: 0, best: null, written: 0 });
    expect(recentTotals([])).toEqual({ total: 0, best: null, written: 0 });
  });
});

describe('the targets form', () => {
  it('starts from the saved targets, empty where there is none', () => {
    expect(targetsDraft({ dailyTarget: 500, weeklyTarget: null })).toEqual({ daily: '500', weekly: '' });
  });

  it('reads a target as typed: empty is none, commas and spaces are fine', () => {
    expect(parseTarget('', DAILY_TARGET_MAX)).toEqual({ value: null });
    expect(parseTarget('   ', DAILY_TARGET_MAX)).toEqual({ value: null });
    expect(parseTarget(' 500 ', DAILY_TARGET_MAX)).toEqual({ value: 500 });
    expect(parseTarget('1,667', DAILY_TARGET_MAX)).toEqual({ value: 1667 });
    expect(parseTarget('3 000', WEEKLY_TARGET_MAX)).toEqual({ value: 3000 });
    expect(parseTarget('100000', DAILY_TARGET_MAX)).toEqual({ value: 100000 });
  });

  it('refuses what is not a whole number of words in bounds, saying why', () => {
    for (const bad of ['2.5', '-5', 'lots', '5e2', '0x1F', '500 words', '½']) {
      expect(parseTarget(bad, DAILY_TARGET_MAX), bad).toEqual({
        error: 'A target is a whole number of words.',
      });
    }
    expect(parseTarget('0', DAILY_TARGET_MAX)).toEqual({ error: 'A target is at least one word.' });
    expect(parseTarget('100001', DAILY_TARGET_MAX)).toEqual({ error: 'A target is at most 100,000 words.' });
    expect(parseTarget('700001', WEEKLY_TARGET_MAX)).toEqual({ error: 'A target is at most 700,000 words.' });
    expect(parseTarget('<script>alert(1)</script>', DAILY_TARGET_MAX)).toEqual({
      error: 'A target is a whole number of words.',
    });
  });

  it('sends only what changed, including taking a target away', () => {
    const saved = { dailyTarget: 500, weeklyTarget: 3000 };
    expect(targetsPatch({ daily: '500', weekly: '3,000' }, saved)).toEqual({ patch: {} });
    expect(targetsPatch({ daily: '750', weekly: '3000' }, saved)).toEqual({ patch: { dailyTarget: 750 } });
    expect(targetsPatch({ daily: '500', weekly: '' }, saved)).toEqual({ patch: { weeklyTarget: null } });
    expect(targetsPatch({ daily: '1', weekly: '7' }, { dailyTarget: null, weeklyTarget: null })).toEqual({
      patch: { dailyTarget: 1, weeklyTarget: 7 },
    });
  });

  it('names each field that cannot be saved, and sends nothing then', () => {
    const saved = { dailyTarget: null, weeklyTarget: null };
    expect(targetsPatch({ daily: 'x', weekly: '0' }, saved)).toEqual({
      errors: { daily: 'A target is a whole number of words.', weekly: 'A target is at least one word.' },
    });
    expect(targetsPatch({ daily: '500', weekly: '9999999' }, saved)).toEqual({
      errors: { weekly: 'A target is at most 700,000 words.' },
    });
  });
});

describe('niceScale', () => {
  it('rounds the top up to a clean step, with the ticks to it', () => {
    expect(niceScale(2100)).toEqual({ top: 3000, ticks: [0, 1000, 2000, 3000] });
    expect(niceScale(500)).toEqual({ top: 600, ticks: [0, 200, 400, 600] });
    expect(niceScale(1667)).toEqual({ top: 2000, ticks: [0, 500, 1000, 1500, 2000] });
    expect(niceScale(90)).toEqual({ top: 100, ticks: [0, 25, 50, 75, 100] });
  });

  it('never steps by less than a word, and shows the baseline alone when there is nothing', () => {
    expect(niceScale(3)).toEqual({ top: 3, ticks: [0, 1, 2, 3] });
    expect(niceScale(1)).toEqual({ top: 1, ticks: [0, 1] });
    expect(niceScale(0)).toEqual({ top: 1, ticks: [0] });
    expect(niceScale(Number.NaN)).toEqual({ top: 1, ticks: [0] });
  });

  it('is never lower than the largest value', () => {
    for (const max of [7, 49, 333, 999, 1001, 12_345, 99_999, 100_000]) {
      const { top, ticks } = niceScale(max);
      expect(top, String(max)).toBeGreaterThanOrEqual(max);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)).toBe(top);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });
});

describe('column', () => {
  it('rounds the top corners by 4px and keeps the foot square', () => {
    expect(column(10, 50, 20, 200)).toBe('M10,200 V54 A4,4 0 0 1 14,50 H26 A4,4 0 0 1 30,54 V200 Z');
  });

  it('rounds less when the bar is too thin or too short for 4px', () => {
    expect(column(0, 98, 6, 100)).toBe('M0,100 V100 A2,2 0 0 1 2,98 H4 A2,2 0 0 1 6,100 V100 Z');
    expect(column(0, 99, 20, 100)).toBe('M0,100 V100 A1,1 0 0 1 1,99 H19 A1,1 0 0 1 20,100 V100 Z');
  });
});
