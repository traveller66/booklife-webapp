import { z } from 'zod';

/**
 * Every input the beats feature accepts, as zod schemas. The fifteen beat
 * keys mirror the CHECK constraint on `story_beats` in V5__story_beats.sql;
 * what each beat means, and where it falls in a book, is the website's
 * content, not the server's. Objects are strict: an unknown key is an
 * error, never silently dropped.
 */

export const BEATS = [
  'opening_image',
  'theme_stated',
  'setup',
  'catalyst',
  'debate',
  'break_into_two',
  'b_story',
  'fun_and_games',
  'midpoint',
  'bad_guys_close_in',
  'all_is_lost',
  'dark_night_of_the_soul',
  'break_into_three',
  'finale',
  'final_image',
] as const;
export type BeatKey = (typeof BEATS)[number];

export const BEAT_NOTE_MAX = 5_000;

/** A story's address: a UUID, nothing else. */
export const StoryIdSchema = z.uuid();

/** A beat's address: one of the fifteen keys, nothing else. */
export const BeatKeySchema = z.enum(BEATS);

/**
 * PUT /api/stories/:id/beats/:beat. Both fields optional: the row is made
 * if it is not there (with the defaults for what was not given) and only
 * the given fields change if it is. `sceneId` null unlinks the scene.
 */
export const SaveBeatSchema = z
  .strictObject({
    note: z.string().max(BEAT_NOTE_MAX, `A note is at most ${BEAT_NOTE_MAX} characters.`).optional(),
    sceneId: z.uuid().nullable().optional(),
  })
  .refine((input) => Object.keys(input).length > 0, { message: 'Nothing to save.' });

export type SaveBeatInput = z.infer<typeof SaveBeatSchema>;
