import { z } from 'zod';

/**
 * Every input the characters feature accepts, as zod schemas. Limits mirror
 * the CHECK constraints on `characters` in V1__init.sql so a bad value is
 * refused with a readable message here, and would be refused by Postgres
 * anyway if it slipped past. Objects are strict: an unknown key is an error,
 * never silently dropped.
 */

export const CHARACTER_ROLES = ['protagonist', 'antagonist', 'supporting', 'minor'] as const;
export type CharacterRole = (typeof CHARACTER_ROLES)[number];

export const NAME_MAX = 120;
export const TRAITS_MAX = 5_000;
export const BACKSTORY_MAX = 50_000;
export const ARC_MAX = 20_000;
export const NOTES_MAX = 50_000;

/** A character's address, or a story's: a UUID, nothing else. */
export const CharacterIdSchema = z.uuid();

const Name = z
  .string()
  .trim()
  .min(1, 'A character needs a name.')
  .max(NAME_MAX, `A name is at most ${NAME_MAX} characters.`);
const text = (max: number, what: string) => z.string().max(max, `${what} is at most ${max} characters.`);
const Traits = text(TRAITS_MAX, 'Traits');
const Backstory = text(BACKSTORY_MAX, 'A backstory');
const Arc = text(ARC_MAX, 'An arc');
const Notes = text(NOTES_MAX, 'Notes');

/** POST /api/stories/:id/characters. Only the name is required. */
export const CreateCharacterSchema = z.strictObject({
  name: Name,
  role: z.enum(CHARACTER_ROLES).default('supporting'),
  traits: Traits.default(''),
  backstory: Backstory.default(''),
  arc: Arc.default(''),
  notes: Notes.default(''),
});

/** PATCH /api/characters/:id. Every field optional; at least one must be present. */
export const UpdateCharacterSchema = z
  .strictObject({
    name: Name.optional(),
    role: z.enum(CHARACTER_ROLES).optional(),
    traits: Traits.optional(),
    backstory: Backstory.optional(),
    arc: Arc.optional(),
    notes: Notes.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

export type CreateCharacterInput = z.infer<typeof CreateCharacterSchema>;
export type UpdateCharacterInput = z.infer<typeof UpdateCharacterSchema>;
