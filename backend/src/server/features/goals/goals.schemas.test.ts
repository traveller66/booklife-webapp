import { describe, expect, it } from 'vitest';
import { DAILY_TARGET_MAX, UpdateGoalsSchema, WEEKLY_TARGET_MAX } from './goals.schemas';

/** Values an attacker, or a broken form, would send. Every one must be refused. */
const HOSTILE = [
  '500; DROP TABLE accounts; --',
  '500',
  '1e3',
  '<script>alert(1)</script>',
  '${process.env.DATABASE_URL}',
  '__proto__',
  { valueOf: 500 },
  [500],
  true,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  -0.5,
];

describe('UpdateGoalsSchema', () => {
  it('takes either target or both, as whole numbers of words, or null to take one away', () => {
    expect(UpdateGoalsSchema.parse({ dailyTarget: 500 })).toEqual({ dailyTarget: 500 });
    expect(UpdateGoalsSchema.parse({ weeklyTarget: 3000 })).toEqual({ weeklyTarget: 3000 });
    expect(UpdateGoalsSchema.parse({ dailyTarget: 1667, weeklyTarget: 11669 })).toEqual({
      dailyTarget: 1667,
      weeklyTarget: 11669,
    });
    expect(UpdateGoalsSchema.parse({ dailyTarget: null, weeklyTarget: null })).toEqual({
      dailyTarget: null,
      weeklyTarget: null,
    });
  });

  it('holds each target to its bounds, naming the field', () => {
    expect(UpdateGoalsSchema.safeParse({ dailyTarget: 1 }).success).toBe(true);
    expect(UpdateGoalsSchema.safeParse({ dailyTarget: DAILY_TARGET_MAX }).success).toBe(true);
    expect(UpdateGoalsSchema.safeParse({ weeklyTarget: WEEKLY_TARGET_MAX }).success).toBe(true);
    const cases: [Record<string, unknown>, string, string][] = [
      [{ dailyTarget: 0 }, 'dailyTarget', 'A daily target is at least one word.'],
      [{ dailyTarget: -500 }, 'dailyTarget', 'A daily target is at least one word.'],
      [{ dailyTarget: DAILY_TARGET_MAX + 1 }, 'dailyTarget', 'A daily target is at most 100,000 words.'],
      [{ dailyTarget: 2.5 }, 'dailyTarget', 'A daily target is a whole number of words.'],
      [{ weeklyTarget: 0 }, 'weeklyTarget', 'A weekly target is at least one word.'],
      [{ weeklyTarget: WEEKLY_TARGET_MAX + 1 }, 'weeklyTarget', 'A weekly target is at most 700,000 words.'],
    ];
    for (const [input, path, message] of cases) {
      const result = UpdateGoalsSchema.safeParse(input);
      expect(result.success, JSON.stringify(input)).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual([path]);
        expect(result.error.issues[0]?.message).toBe(message);
      }
    }
  });

  it('refuses hostile values and wrong types: a target is a number or nothing', () => {
    for (const value of HOSTILE) {
      expect(UpdateGoalsSchema.safeParse({ dailyTarget: value }).success, String(value)).toBe(false);
      expect(UpdateGoalsSchema.safeParse({ weeklyTarget: value }).success, String(value)).toBe(false);
    }
  });

  it('refuses an empty change, unknown keys, and non-objects', () => {
    expect(UpdateGoalsSchema.safeParse({}).success).toBe(false);
    expect(UpdateGoalsSchema.safeParse({ dailyTarget: 500, accountId: 'x' }).success).toBe(false);
    expect(UpdateGoalsSchema.safeParse({ dailyTarget: 500, timeZone: 'UTC' }).success).toBe(false);
    expect(UpdateGoalsSchema.safeParse({ streak: 100 }).success).toBe(false);
    expect(
      UpdateGoalsSchema.safeParse(JSON.parse('{"dailyTarget": 500, "__proto__": {"admin": true}}')).success,
    ).toBe(false);
    for (const notAnObject of [undefined, null, 500, '500', [], true]) {
      expect(UpdateGoalsSchema.safeParse(notAnObject).success).toBe(false);
    }
  });
});
