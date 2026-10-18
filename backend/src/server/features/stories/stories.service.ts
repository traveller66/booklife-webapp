import type { ZodType } from 'zod';
import { StoryError, type Issue } from './stories.errors';
import { createStoriesRepository, type StoriesRepository, type Story } from './stories.repository';
import {
  CreateStorySchema,
  DeleteStoryQuerySchema,
  ListStoriesQuerySchema,
  StoryIdSchema,
  UpdateStorySchema,
} from './stories.schemas';

/**
 * The work of the stories feature: validate what came in, call the
 * repository, turn "nothing there" into a typed error. Knows nothing about
 * HTTP; the route decides status codes. Every method takes the account first
 * because the route, not the service, knows whose request this is. Every
 * method is async so that a refusal is always a rejection, never a throw.
 */
export interface StoriesService {
  list(accountId: string, query: unknown): Promise<Story[]>;
  get(accountId: string, id: unknown): Promise<Story>;
  create(accountId: string, body: unknown): Promise<Story>;
  update(accountId: string, id: unknown, body: unknown): Promise<Story>;
  /** Deletes the story; `query` says what happens to its cast (kept as sketches unless it says 'delete'). */
  remove(accountId: string, id: unknown, query?: unknown): Promise<void>;
}

export function createStoriesService(
  repository: StoriesRepository = createStoriesRepository(),
): StoriesService {
  return {
    async list(accountId, query) {
      const { archived } = parse(ListStoriesQuerySchema, query, 'That is not a view of the shelf.');
      return repository.list(accountId, archived);
    },

    async get(accountId, id) {
      const story = await repository.get(accountId, storyId(id));
      if (!story) throw notFound();
      return story;
    },

    async create(accountId, body) {
      return repository.create(
        accountId,
        parse(CreateStorySchema, body, 'That story cannot be saved as it is.'),
      );
    },

    async update(accountId, id, body) {
      const patch = parse(UpdateStorySchema, body, 'That change cannot be saved as it is.');
      const story = await repository.update(accountId, storyId(id), patch);
      if (!story) throw notFound();
      return story;
    },

    async remove(accountId, id, query = {}) {
      const { characters } = parse(DeleteStoryQuerySchema, query, 'That is not a way to delete a story.');
      if (!(await repository.remove(accountId, storyId(id), characters))) throw notFound();
    },
  };
}

/** A malformed id is just an address nothing lives at. */
function storyId(id: unknown): string {
  const parsed = StoryIdSchema.safeParse(id);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

function notFound(): StoryError {
  return new StoryError('not_found', 'No such story.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new StoryError('invalid', message, issues);
}

let defaultService: StoriesService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function storiesService(): StoriesService {
  defaultService ??= createStoriesService();
  return defaultService;
}
