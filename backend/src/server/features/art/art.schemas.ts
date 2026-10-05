import { z } from 'zod';

/**
 * Every input Art Grab accepts besides the file itself (that is
 * `art.images.ts`'s). Limits mirror the CHECKs on `art_assets` (V1, V9), so
 * a bad value is refused with a readable message here, and would be refused
 * by Postgres anyway if it slipped past. Objects are strict: an unknown key
 * is an error, never silently dropped.
 */

/** What a picture is for. Keys match V1's check. */
export const ART_KINDS = ['cover', 'character', 'page', 'map', 'other'] as const;
export type ArtKind = (typeof ART_KINDS)[number];

export const ART_TITLE_MAX = 200;
export const ALT_TEXT_MAX = 500;
/** The most pictures one list answers with. */
export const ART_LIMIT = 500;
/** The most pages one reorder names. */
export const ORDER_MAX = 1_000;

/** A picture's address, or a story's: a UUID, nothing else. */
export const ArtIdSchema = z.uuid();

const Title = z
  .string()
  .trim()
  .min(1, 'A picture needs a title.')
  .max(ART_TITLE_MAX, `A title is at most ${ART_TITLE_MAX} characters.`);
const AltText = z.string().trim().max(ALT_TEXT_MAX, `A description is at most ${ALT_TEXT_MAX} characters.`);
const Kind = z.enum(ART_KINDS, 'That is not a kind of picture.');
const StoryId = z.uuid('That is not a story.').nullable();
const CharacterId = z.uuid('That is not a character.').nullable();

const characterNeedsStory = {
  check: (art: { storyId?: string | null; characterId?: string | null }) =>
    !art.characterId || Boolean(art.storyId),
  issue: { message: 'A picture of a character belongs to that character’s story.', path: ['characterId'] },
};

/** A form sends an empty field for "none". */
const blankIsNull = (value: unknown) => (value === '' ? null : value);

/**
 * The text fields sent with an upload (POST /api/art, multipart). The title
 * falls back to the file's name; the rest are optional.
 */
export const UploadFieldsSchema = z
  .strictObject({
    title: Title.optional(),
    altText: AltText.default(''),
    kind: Kind.default('other'),
    storyId: z.preprocess(blankIsNull, StoryId).default(null),
    characterId: z.preprocess(blankIsNull, CharacterId).default(null),
  })
  .refine(characterNeedsStory.check, characterNeedsStory.issue);

/** PATCH /api/art/:id. Every field optional; at least one must be present. */
export const UpdateArtSchema = z
  .strictObject({
    title: Title.optional(),
    altText: AltText.optional(),
    kind: Kind.optional(),
    storyId: StoryId.optional(),
    characterId: CharacterId.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' })
  .refine(
    // Only when both are sent can the pair be checked here; otherwise the database does.
    (patch) => patch.storyId !== null || !patch.characterId,
    characterNeedsStory.issue,
  );

/** GET /api/art?storyId=&characterId=&kind=: each filter optional. */
export const ListArtQuerySchema = z.strictObject({
  storyId: z.uuid('That is not a story.').optional(),
  characterId: z.uuid('That is not a character.').optional(),
  kind: Kind.optional(),
});

/** PUT /api/stories/:id/pages/order: every page of the story's picture book, in the new order. */
export const PageOrderSchema = z.strictObject({
  order: z
    .array(z.uuid())
    .min(1, 'Nothing to order.')
    .max(ORDER_MAX, `An order names at most ${ORDER_MAX} pages.`),
});

/**
 * A title made from a file's name: no folder, no extension, underscores and
 * dashes read as spaces, one space at a time, cut to fit. "Untitled picture"
 * when nothing is left.
 */
export function titleFromFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const words = base
    .replace(/\.[^.]*$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return words ? words.slice(0, ART_TITLE_MAX).trim() : 'Untitled picture';
}

export type UploadFields = z.infer<typeof UploadFieldsSchema>;
export type UpdateArtInput = z.infer<typeof UpdateArtSchema>;
export type ListArtQuery = z.infer<typeof ListArtQuerySchema>;
export type PageOrderInput = z.infer<typeof PageOrderSchema>;
