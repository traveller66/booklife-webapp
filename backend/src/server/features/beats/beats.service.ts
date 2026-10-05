import type { ZodType } from 'zod';
import { BeatError, type Issue } from './beats.errors';
import { createBeatsRepository, type BeatsRepository, type StoryBeat } from './beats.repository';
import { BeatKeySchema, SaveBeatSchema, StoryIdSchema, type BeatKey } from './beats.schemas';

/**
 * The work of the beats feature: validate what came in, call the
 * repository, turn "nothing there" into a typed error. Knows nothing about
 * HTTP; the route decides status codes. Every method takes the account first
 * because the route, not the service, knows whose request this is. Every
 * method is async so that a refusal is always a rejection, never a throw.
 */
export interface BeatsService {
  /** The beats of a story the writer has touched; `not_found` when the story is not this account's. */
  list(accountId: string, storyId: unknown): Promise<StoryBeat[]>;
  /** Makes or changes one beat; `not_found` for no such story or beat. */
  save(accountId: string, storyId: unknown, beat: unknown, body: unknown): Promise<StoryBeat>;
  remove(accountId: string, storyId: unknown, beat: unknown): Promise<void>;
}

export function createBeatsService(repository: BeatsRepository = createBeatsRepository()): BeatsService {
  return {
    async list(accountId, storyId) {
      const story = uuid(storyId);
      const beats = await repository.list(accountId, story);
      // An untouched sheet and a missing story look the same to the first
      // query; only then is the story itself asked after.
      if (beats.length === 0 && !(await repository.storyExists(accountId, story))) throw noStory();
      return beats;
    },

    async save(accountId, storyId, beat, body) {
      const story = uuid(storyId);
      const key = beatKey(beat);
      const input = parse(SaveBeatSchema, body, 'That beat cannot be saved as it is.');
      const saved = await repository.save(accountId, story, key, input);
      if (!saved) throw noStory();
      return saved;
    },

    async remove(accountId, storyId, beat) {
      if (!(await repository.remove(accountId, uuid(storyId), beatKey(beat)))) throw noBeat();
    },
  };
}

/** A malformed id is just an address nothing lives at. */
function uuid(id: unknown): string {
  const parsed = StoryIdSchema.safeParse(id);
  if (!parsed.success) throw noStory();
  return parsed.data;
}

/** A key off the list is an address nothing lives at, too. */
function beatKey(beat: unknown): BeatKey {
  const parsed = BeatKeySchema.safeParse(beat);
  if (!parsed.success) throw noBeat();
  return parsed.data;
}

function noStory(): BeatError {
  return new BeatError('not_found', 'No such story.');
}

function noBeat(): BeatError {
  return new BeatError('not_found', 'No such beat.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new BeatError('invalid', message, issues);
}

let defaultService: BeatsService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function beatsService(): BeatsService {
  defaultService ??= createBeatsService();
  return defaultService;
}
