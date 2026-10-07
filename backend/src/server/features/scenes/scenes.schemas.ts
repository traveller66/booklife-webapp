import { z } from 'zod';

/**
 * Every input the scenes feature accepts, as zod schemas. Limits mirror the
 * CHECK constraints on `scenes` in V4__manuscript.sql so a bad value is
 * refused with a readable message here, and would be refused by Postgres
 * anyway if it slipped past. Objects are strict: an unknown key is an error,
 * never silently dropped.
 */

export const SCENE_TITLE_MAX = 200;
export const SCENE_SUMMARY_MAX = 5_000;
export const SCENE_GOAL_MAX = 2_000;
export const SCENE_LOCATION_MAX = 200;
/** The prose of one scene. Far more than a scene needs, and under the 256 KB request limit. */
export const SCENE_BODY_MAX = 200_000;
export const TENSION_MIN = 1;
export const TENSION_MAX = 5;
/** The most scenes one reorder names. A chapter with more than this is not a chapter. */
export const ORDER_MAX = 1_000;

/** Where a scene has got to, in order (V11's CHECK holds the same words). */
export const SCENE_STATUSES = ['to_do', 'in_progress', 'first_draft', 'revised', 'done'] as const;
export type SceneStatus = (typeof SCENE_STATUSES)[number];

/** A scene's address, or a chapter's: a UUID, nothing else. */
export const SceneIdSchema = z.uuid();

const text = (max: number, what: string) => z.string().max(max, `${what} is at most ${max} characters.`);
/** A title may be empty: an untitled scene is shown by its number. */
const Title = z.string().trim().max(SCENE_TITLE_MAX, `A title is at most ${SCENE_TITLE_MAX} characters.`);
const Summary = text(SCENE_SUMMARY_MAX, 'A summary');
const Goal = text(SCENE_GOAL_MAX, 'A goal');
const Location = z
  .string()
  .trim()
  .max(SCENE_LOCATION_MAX, `A location is at most ${SCENE_LOCATION_MAX} characters.`);
const Body = text(SCENE_BODY_MAX, 'A scene');
const PovCharacterId = z.uuid().nullable();
const Tension = z
  .int('Tension is a whole number from 1 to 5.')
  .min(TENSION_MIN, 'Tension is a whole number from 1 to 5.')
  .max(TENSION_MAX, 'Tension is a whole number from 1 to 5.')
  .nullable();
const Status = z
  .enum(SCENE_STATUSES, 'A status is to do, in progress, first draft, revised or done.')
  .nullable();

/** POST /api/chapters/:id/scenes. Nothing is required; a scene can start blank. */
export const CreateSceneSchema = z.strictObject({
  title: Title.default(''),
  summary: Summary.default(''),
  goal: Goal.default(''),
  location: Location.default(''),
  povCharacterId: PovCharacterId.default(null),
  tension: Tension.default(null),
  status: Status.default(null),
  body: Body.default(''),
});

/**
 * PATCH /api/scenes/:id. Every field optional; at least one must be present.
 * `chapterId` moves the scene to the end of another chapter of the same story.
 */
export const UpdateSceneSchema = z
  .strictObject({
    title: Title.optional(),
    summary: Summary.optional(),
    goal: Goal.optional(),
    location: Location.optional(),
    povCharacterId: PovCharacterId.optional(),
    tension: Tension.optional(),
    status: Status.optional(),
    body: Body.optional(),
    chapterId: z.uuid().optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, { message: 'Nothing to change.' });

/** PUT /api/chapters/:id/scenes/order: every scene of the chapter, in the new order. */
export const SceneOrderSchema = z.strictObject({
  order: z
    .array(z.uuid())
    .min(1, 'Nothing to order.')
    .max(ORDER_MAX, `An order names at most ${ORDER_MAX} scenes.`),
});

export type CreateSceneInput = z.infer<typeof CreateSceneSchema>;
export type UpdateSceneInput = z.infer<typeof UpdateSceneSchema>;
export type SceneOrderInput = z.infer<typeof SceneOrderSchema>;
