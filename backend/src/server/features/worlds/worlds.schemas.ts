import { z } from 'zod';

/**
 * Every input the worlds feature accepts, as zod schemas. Limits mirror the
 * CHECK constraints on `worlds` in V1__init.sql so a bad value is refused
 * with a readable message here, and would be refused by Postgres anyway if it
 * slipped past. Objects are strict: an unknown key is an error, never
 * silently dropped.
 */

export const WORLD_NAME_MAX = 120;
export const WORLD_DESCRIPTION_MAX = 20_000;
export const WORLD_RULES_MAX = 50_000;

/** A world's address: a UUID, nothing else. */
export const WorldIdSchema = z.uuid();

const Name = z
  .string()
  .trim()
  .min(1, 'A world needs a name.')
  .max(WORLD_NAME_MAX, `A name is at most ${WORLD_NAME_MAX} characters.`);
const Description = z
  .string()
  .max(WORLD_DESCRIPTION_MAX, `A description is at most ${WORLD_DESCRIPTION_MAX} characters.`);
const Rules = z.string().max(WORLD_RULES_MAX, `The rules are at most ${WORLD_RULES_MAX} characters.`);

/** POST /api/worlds. Only the name is required. */
export const CreateWorldSchema = z.strictObject({
  name: Name,
  description: Description.default(''),
  rules: Rules.default(''),
});

/** PATCH /api/worlds/:id. Every field optional; at least one must be present. */
export const UpdateWorldSchema = z
  .strictObject({
    name: Name.optional(),
    description: Description.optional(),
    rules: Rules.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

export type CreateWorldInput = z.infer<typeof CreateWorldSchema>;
export type UpdateWorldInput = z.infer<typeof UpdateWorldSchema>;
