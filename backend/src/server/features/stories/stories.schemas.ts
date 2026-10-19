import { z } from 'zod';

/**
 * Every input the stories feature accepts, as zod schemas. Limits mirror the
 * CHECK constraints in V1__init.sql so a bad value is refused with a readable
 * message here, and would be refused by Postgres anyway if it slipped past.
 * Objects are strict: an unknown key is an error, never silently dropped.
 */

export const STORY_KINDS = ['novel', 'childrens_book', 'short_story', 'other'] as const;
export const STORY_STATUSES = ['idea', 'drafting', 'revising', 'finished'] as const;

export type StoryKind = (typeof STORY_KINDS)[number];
export type StoryStatus = (typeof STORY_STATUSES)[number];

export const TITLE_MAX = 200;
export const SYNOPSIS_MAX = 20_000;
/** The longest target a writer can set, in words (V4). */
export const TARGET_WORDS_MAX = 10_000_000;

/** A story's address: a UUID, nothing else. */
export const StoryIdSchema = z.uuid();

const Title = z
  .string()
  .trim()
  .min(1, 'A story needs a title.')
  .max(TITLE_MAX, `A title is at most ${TITLE_MAX} characters.`);
const Synopsis = z.string().max(SYNOPSIS_MAX, `A synopsis is at most ${SYNOPSIS_MAX} characters.`);
const WorldId = z.uuid().nullable();
const TargetWords = z
  .int('A target is a whole number of words.')
  .min(1, 'A target is at least one word.')
  .max(TARGET_WORDS_MAX, `A target is at most ${TARGET_WORDS_MAX} words.`)
  .nullable();

/** POST /api/stories. Only the title is required. */
export const CreateStorySchema = z.strictObject({
  title: Title,
  kind: z.enum(STORY_KINDS).default('novel'),
  status: z.enum(STORY_STATUSES).default('idea'),
  synopsis: Synopsis.default(''),
  worldId: WorldId.default(null),
  targetWords: TargetWords.default(null),
});

/** PATCH /api/stories/:id. Every field optional; at least one must be present. */
export const UpdateStorySchema = z
  .strictObject({
    title: Title.optional(),
    kind: z.enum(STORY_KINDS).optional(),
    status: z.enum(STORY_STATUSES).optional(),
    synopsis: Synopsis.optional(),
    worldId: WorldId.optional(),
    /** The length aimed for, in words; null clears it. */
    targetWords: TargetWords.optional(),
    /** true puts the story away; false brings it back to the shelf. */
    archived: z.boolean().optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

/** GET /api/stories query string: the shelf by default, or what has been put away. */
export const ListStoriesQuerySchema = z.strictObject({
  archived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

/**
 * DELETE /api/stories/:id query string: what happens to the story's cast.
 * Keeping them, as sketches (V13: the database's own default), is the safe
 * choice and the default; 'delete' takes them with the story.
 */
export const CAST_FATES = ['keep', 'delete'] as const;
export type CastFate = (typeof CAST_FATES)[number];

export const DeleteStoryQuerySchema = z.strictObject({
  characters: z.enum(CAST_FATES).default('keep'),
});

export type CreateStoryInput = z.infer<typeof CreateStorySchema>;
export type UpdateStoryInput = z.infer<typeof UpdateStorySchema>;
export type ListStoriesQuery = z.infer<typeof ListStoriesQuerySchema>;
export type DeleteStoryQuery = z.infer<typeof DeleteStoryQuerySchema>;
