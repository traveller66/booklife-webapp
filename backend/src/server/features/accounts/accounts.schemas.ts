import { z } from 'zod';

/**
 * Every input the accounts feature accepts. The limits mirror the CHECKs on
 * `accounts` in V1__init.sql (the name) and V7__writing_days.sql (the time
 * zone). Objects are strict: an unknown key is an error, never silently
 * dropped. Since step 23 the account is whoever signed in; the email and
 * password are changed through sign-in's own routes, not here.
 */

export const DISPLAY_NAME_MAX = 80;
export const TIME_ZONE_MAX = 64;

const DisplayName = z
  .string()
  .trim()
  .min(1, 'A name needs at least one letter.')
  .max(DISPLAY_NAME_MAX, `A name is at most ${DISPLAY_NAME_MAX} characters.`);

/**
 * A zone's name as the browser gives it ('Europe/London', 'Etc/GMT+5',
 * 'America/Port-au-Prince'). Only the shape is checked here; whether
 * Postgres knows the zone is the database's call (V7's trigger).
 */
const TimeZone = z
  .string()
  .max(TIME_ZONE_MAX, `A time zone is at most ${TIME_ZONE_MAX} characters.`)
  .regex(/^[A-Za-z][A-Za-z0-9_+/-]*$/, 'A time zone is a name such as Europe/London.');

/** PATCH /api/account: the name the shelf is called by, and the writer's time zone. At least one. */
export const UpdateAccountSchema = z
  .strictObject({
    displayName: DisplayName.optional(),
    timeZone: TimeZone.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

export type UpdateAccountInput = z.infer<typeof UpdateAccountSchema>;
