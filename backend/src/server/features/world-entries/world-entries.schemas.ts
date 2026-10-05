import { z } from 'zod';

/**
 * Every input the world-entries feature accepts, as zod schemas. Limits
 * mirror the CHECK constraints on `world_entries` (V1, kinds from V6) so a
 * bad value is refused with a readable message here, and would be refused by
 * Postgres anyway if it slipped past. Objects are strict: an unknown key is
 * an error, never silently dropped.
 *
 * Whether a parent is in the same world, and whether a move would put an
 * entry inside itself, only the database can say; those refusals come back
 * from the repository.
 */

/** The kinds of thing a world holds. Keys match V6's check; 'location' is shown as "Place". */
export const ENTRY_KINDS = [
  'location',
  'landscape',
  'culture',
  'religion',
  'history',
  'faction',
  'creature',
  'object',
  'language',
  'map',
] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export const ENTRY_NAME_MAX = 120;
export const ENTRY_SUMMARY_MAX = 2_000;
/** The whole write-up of one entry. Under the 256 KB request limit. */
export const ENTRY_BODY_MAX = 100_000;

/** An entry's address, or a world's: a UUID, nothing else. */
export const EntryIdSchema = z.uuid();

const Name = z
  .string()
  .trim()
  .min(1, 'An entry needs a name.')
  .max(ENTRY_NAME_MAX, `A name is at most ${ENTRY_NAME_MAX} characters.`);
const Summary = z.string().max(ENTRY_SUMMARY_MAX, `A summary is at most ${ENTRY_SUMMARY_MAX} characters.`);
const Body = z.string().max(ENTRY_BODY_MAX, `An entry is at most ${ENTRY_BODY_MAX} characters.`);
/** The entry it sits inside; null for the top of the world. */
const ParentId = z.uuid().nullable();
/** The picture it shows, from Art Grab; null for none. */
const ArtAssetId = z.uuid('That is not a picture.').nullable();

/** POST /api/worlds/:id/entries. Only the name is required; a new entry is a place at the top. */
export const CreateEntrySchema = z.strictObject({
  kind: z.enum(ENTRY_KINDS).default('location'),
  name: Name,
  summary: Summary.default(''),
  body: Body.default(''),
  parentId: ParentId.default(null),
  artAssetId: ArtAssetId.default(null),
});

/** PATCH /api/entries/:id. Every field optional; at least one must be present. `parentId` moves it. */
export const UpdateEntrySchema = z
  .strictObject({
    kind: z.enum(ENTRY_KINDS).optional(),
    name: Name.optional(),
    summary: Summary.optional(),
    body: Body.optional(),
    parentId: ParentId.optional(),
    artAssetId: ArtAssetId.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

export type CreateEntryInput = z.infer<typeof CreateEntrySchema>;
export type UpdateEntryInput = z.infer<typeof UpdateEntrySchema>;
