import { z } from 'zod';

/**
 * Every input the characters feature accepts, as zod schemas. Limits mirror
 * the CHECK constraints on `characters` in V1__init.sql and V12 so a bad
 * value is refused with a readable message here, and would be refused by
 * Postgres anyway if it slipped past. Objects are strict: an unknown key is
 * an error, never silently dropped.
 */

export const CHARACTER_ROLES = ['protagonist', 'antagonist', 'supporting', 'minor'] as const;
export type CharacterRole = (typeof CHARACTER_ROLES)[number];

export const NAME_MAX = 120;
export const TRAITS_MAX = 5_000;
export const BACKSTORY_MAX = 50_000;
export const ARC_MAX = 20_000;
export const NOTES_MAX = 50_000;
/** The sketch (V12): one line, and six prompts the length of the traits. */
export const TAGLINE_MAX = 200;
export const SKETCH_MAX = 5_000;

/** The sketch's longer prompts, in the order the profile shows them. */
export const SKETCH_PROMPTS = ['appearance', 'voice', 'wants', 'fears', 'wound', 'secret'] as const;
export type SketchPrompt = (typeof SKETCH_PROMPTS)[number];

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
const Tagline = z.string().trim().max(TAGLINE_MAX, `A line is at most ${TAGLINE_MAX} characters.`);
const Sketch = text(SKETCH_MAX, 'A sketch prompt');
/** The story a character is in, or null for a sketch. */
const StoryId = z.uuid('That is not a story.').nullable();

const profileFields = {
  name: Name,
  role: z.enum(CHARACTER_ROLES).default('supporting'),
  traits: Traits.default(''),
  backstory: Backstory.default(''),
  arc: Arc.default(''),
  notes: Notes.default(''),
  tagline: Tagline.default(''),
  appearance: Sketch.default(''),
  voice: Sketch.default(''),
  wants: Sketch.default(''),
  fears: Sketch.default(''),
  wound: Sketch.default(''),
  secret: Sketch.default(''),
};

/** POST /api/stories/:id/characters. Only the name is required; the story is the address's. */
export const CreateCharacterSchema = z.strictObject(profileFields);

/** POST /api/characters. The same, with the story named or left null for a sketch. */
export const NewCharacterSchema = z.strictObject({ ...profileFields, storyId: StoryId.default(null) });

/**
 * PATCH /api/characters/:id. Every field optional; at least one must be
 * present. `storyId` places a sketch in a story, moves a character, or
 * (null) takes them out to be a sketch again.
 */
export const UpdateCharacterSchema = z
  .strictObject({
    name: Name.optional(),
    role: z.enum(CHARACTER_ROLES).optional(),
    traits: Traits.optional(),
    backstory: Backstory.optional(),
    arc: Arc.optional(),
    notes: Notes.optional(),
    tagline: Tagline.optional(),
    appearance: Sketch.optional(),
    voice: Sketch.optional(),
    wants: Sketch.optional(),
    fears: Sketch.optional(),
    wound: Sketch.optional(),
    secret: Sketch.optional(),
    storyId: StoryId.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

export type CreateCharacterInput = z.infer<typeof CreateCharacterSchema>;
export type NewCharacterInput = z.infer<typeof NewCharacterSchema>;
export type UpdateCharacterInput = z.infer<typeof UpdateCharacterSchema>;
