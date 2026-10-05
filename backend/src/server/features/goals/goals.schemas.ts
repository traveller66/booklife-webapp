import { z } from 'zod';

/**
 * Every input the goals feature accepts. The limits mirror the CHECKs on
 * `accounts` in V7__writing_days.sql. Objects are strict: an unknown key is
 * an error, never silently dropped. A target of null takes it away.
 */

export const DAILY_TARGET_MAX = 100_000;
export const WEEKLY_TARGET_MAX = 700_000;

function target(max: number, what: string) {
  return z
    .int(`A ${what} target is a whole number of words.`)
    .min(1, `A ${what} target is at least one word.`)
    .max(max, `A ${what} target is at most ${max.toLocaleString('en-US')} words.`)
    .nullable();
}

/** PATCH /api/goals. Either target, or both; at least one must be present. */
export const UpdateGoalsSchema = z
  .strictObject({
    dailyTarget: target(DAILY_TARGET_MAX, 'daily').optional(),
    weeklyTarget: target(WEEKLY_TARGET_MAX, 'weekly').optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

export type UpdateGoalsInput = z.infer<typeof UpdateGoalsSchema>;
