import { z } from 'zod';

/**
 * Every input the notes feature accepts. Limits mirror the CHECKs on
 * `notes` in V8__notes.sql, so a bad value is refused with a readable
 * message here, and would be refused by Postgres anyway if it slipped past.
 * Objects are strict: an unknown key is an error, never silently dropped.
 */

export const NOTE_TITLE_MAX = 200;
export const NOTE_BODY_MAX = 50_000;
export const NOTE_SOURCE_MAX = 2_000;
export const TAG_MAX = 40;
export const TAGS_MAX = 20;
export const SEARCH_MAX = 200;
/** The most notes one list answers with; a search reaches the rest. */
export const NOTES_LIMIT = 200;

/** A note's address: a UUID, nothing else. */
export const NoteIdSchema = z.uuid();

const Title = z.string().max(NOTE_TITLE_MAX, `A title is at most ${NOTE_TITLE_MAX} characters.`);
const Body = z
  .string()
  .max(NOTE_BODY_MAX, `A note is at most ${NOTE_BODY_MAX.toLocaleString('en-US')} characters.`);
const Source = z
  .string()
  .max(NOTE_SOURCE_MAX, `A source is at most ${NOTE_SOURCE_MAX.toLocaleString('en-US')} characters.`);
const StoryId = z.uuid('That is not a story.').nullable();

/** A tag as V8 keeps it: lowercased, trimmed, single spaces. */
export function cleanTag(tag: string): string {
  return tag.toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Tags as typed: each one cleaned, empty ones dropped, repeats folded into
 * one; then held to V8's rules (1 to 40 characters, no commas, 20 at most).
 */
const Tags = z
  .array(z.string(), 'Tags are a list of words.')
  .transform((tags) => [...new Set(tags.map(cleanTag).filter((tag) => tag !== ''))])
  .pipe(
    z
      .array(
        z
          .string()
          .max(TAG_MAX, `A tag is at most ${TAG_MAX} characters.`)
          .refine((tag) => !tag.includes(','), 'A tag cannot hold a comma.'),
      )
      .max(TAGS_MAX, `A note has at most ${TAGS_MAX} tags.`),
  );

const somethingWritten = (note: { title: string; body: string }) =>
  /\S/.test(note.title) || /\S/.test(note.body);

/** POST /api/notes. A title or a body is needed; the rest is optional. */
export const CreateNoteSchema = z
  .strictObject({
    title: Title.default(''),
    body: Body.default(''),
    source: Source.default(''),
    tags: Tags.default([]),
    storyId: StoryId.default(null),
  })
  .refine(somethingWritten, { message: 'A note needs a few words.', path: ['body'] });

/** PATCH /api/notes/:id. Every field optional; at least one must be present. */
export const UpdateNoteSchema = z
  .strictObject({
    title: Title.optional(),
    body: Body.optional(),
    source: Source.optional(),
    tags: Tags.optional(),
    storyId: StoryId.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

/** GET /api/notes?q=&tag=&storyId=: words to search for, one tag, one story. */
export const ListNotesQuerySchema = z.strictObject({
  q: z
    .string()
    .max(SEARCH_MAX, `A search is at most ${SEARCH_MAX} characters.`)
    .transform((q) => q.trim())
    .optional(),
  tag: z.string().max(TAG_MAX, `A tag is at most ${TAG_MAX} characters.`).transform(cleanTag).optional(),
  storyId: z.uuid('That is not a story.').optional(),
});

export type CreateNoteInput = z.infer<typeof CreateNoteSchema>;
export type UpdateNoteInput = z.infer<typeof UpdateNoteSchema>;
export type ListNotesQuery = z.infer<typeof ListNotesQuerySchema>;
