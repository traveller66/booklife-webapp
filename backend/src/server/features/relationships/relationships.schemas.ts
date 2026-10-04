import { z } from 'zod';

/**
 * Every input the relationships feature accepts, as zod schemas. Limits and
 * the list of kinds mirror the CHECK constraints in V3. Objects are strict:
 * an unknown key is an error, never silently dropped.
 */

export const RELATIONSHIP_KINDS = [
  'family',
  'friend',
  'ally',
  'rival',
  'enemy',
  'lover',
  'mentor',
  'colleague',
  'other',
] as const;
export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number];

export const NOTE_MAX = 5_000;

/** A relationship's address, a story's, or a character's: a UUID, nothing else. */
export const RelationshipIdSchema = z.uuid();

const Kind = z.enum(RELATIONSHIP_KINDS);
const Note = z.string().max(NOTE_MAX, `A note is at most ${NOTE_MAX} characters.`);

/**
 * POST /api/stories/:id/relationships. The two characters in any order; the
 * service puts them in the canonical order the table wants. A character
 * cannot be related to themselves.
 */
export const CreateRelationshipSchema = z
  .strictObject({
    characterA: z.uuid(),
    characterB: z.uuid(),
    kind: Kind.default('other'),
    note: Note.default(''),
  })
  .refine((input) => input.characterA !== input.characterB, {
    message: 'A character cannot be related to themselves.',
    path: ['characterB'],
  });

/** PATCH /api/relationships/:id. The pair never changes; the kind and the note can. */
export const UpdateRelationshipSchema = z
  .strictObject({
    kind: Kind.optional(),
    note: Note.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

export type CreateRelationshipInput = z.infer<typeof CreateRelationshipSchema>;
export type UpdateRelationshipInput = z.infer<typeof UpdateRelationshipSchema>;
