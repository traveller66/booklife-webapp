import { z } from 'zod';

/**
 * Every input the chapters feature accepts, as zod schemas. Limits mirror
 * the CHECK constraints on `chapters` in V4__manuscript.sql so a bad value
 * is refused with a readable message here, and would be refused by Postgres
 * anyway if it slipped past. Objects are strict: an unknown key is an error,
 * never silently dropped.
 */

export const CHAPTER_TITLE_MAX = 200;
export const CHAPTER_SUMMARY_MAX = 5_000;
/** The most chapters one reorder names. A book with more than this is not a book. */
export const ORDER_MAX = 1_000;

/** A chapter's address, or a story's: a UUID, nothing else. */
export const ChapterIdSchema = z.uuid();

/** A title may be empty: an untitled chapter is shown by its number. */
const Title = z.string().trim().max(CHAPTER_TITLE_MAX, `A title is at most ${CHAPTER_TITLE_MAX} characters.`);
const Summary = z
  .string()
  .max(CHAPTER_SUMMARY_MAX, `A summary is at most ${CHAPTER_SUMMARY_MAX} characters.`);

/** POST /api/stories/:id/chapters. Nothing is required; a chapter can start blank. */
export const CreateChapterSchema = z.strictObject({
  title: Title.default(''),
  summary: Summary.default(''),
});

/** PATCH /api/chapters/:id. Every field optional; at least one must be present. */
export const UpdateChapterSchema = z
  .strictObject({
    title: Title.optional(),
    summary: Summary.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

/** PUT /api/stories/:id/chapters/order: every chapter of the story, in the new order. */
export const ChapterOrderSchema = z.strictObject({
  order: z
    .array(z.uuid())
    .min(1, 'Nothing to order.')
    .max(ORDER_MAX, `An order names at most ${ORDER_MAX} chapters.`),
});

export type CreateChapterInput = z.infer<typeof CreateChapterSchema>;
export type UpdateChapterInput = z.infer<typeof UpdateChapterSchema>;
export type ChapterOrderInput = z.infer<typeof ChapterOrderSchema>;
