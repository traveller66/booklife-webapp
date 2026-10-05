import { z } from 'zod';

/**
 * Every input the accounts feature accepts. The limit mirrors the CHECK on
 * `accounts.display_name` in V1__init.sql. Objects are strict: an unknown
 * key is an error, never silently dropped. Phase 2 has one account (the
 * seeded local writer); sign-in later adds accounts, not fields here.
 */

export const DISPLAY_NAME_MAX = 80;

/** PATCH /api/account: the writer's name, as the shelf will show it. */
export const UpdateAccountSchema = z.strictObject({
  displayName: z
    .string()
    .trim()
    .min(1, 'A name needs at least one letter.')
    .max(DISPLAY_NAME_MAX, `A name is at most ${DISPLAY_NAME_MAX} characters.`),
});

export type UpdateAccountInput = z.infer<typeof UpdateAccountSchema>;
