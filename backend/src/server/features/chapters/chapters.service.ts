import type { ZodType } from 'zod';
import { ChapterError, type Issue } from './chapters.errors';
import {
  createChaptersRepository,
  type Chapter,
  type ChaptersRepository,
  type ManuscriptChapter,
  type ProseChapter,
} from './chapters.repository';
import {
  ChapterIdSchema,
  ChapterOrderSchema,
  CreateChapterSchema,
  UpdateChapterSchema,
} from './chapters.schemas';

/**
 * The work of the chapters feature: validate what came in, call the
 * repository, turn "nothing there" into a typed error. Knows nothing about
 * HTTP; the route decides status codes. Every method takes the account first
 * because the route, not the service, knows whose request this is. Every
 * method is async so that a refusal is always a rejection, never a throw.
 */
export interface ChaptersService {
  /** The whole manuscript of a story; `not_found` when the story is not this account's. */
  manuscript(accountId: string, storyId: unknown): Promise<ManuscriptChapter[]>;
  /** The whole book with every scene's prose, for a download; `not_found` as above. */
  prose(accountId: string, storyId: unknown): Promise<ProseChapter[]>;
  get(accountId: string, id: unknown): Promise<Chapter>;
  /** Appends a chapter to a story; `not_found` when the story is not this account's. */
  create(accountId: string, storyId: unknown, body: unknown): Promise<Chapter>;
  update(accountId: string, id: unknown, body: unknown): Promise<Chapter>;
  remove(accountId: string, id: unknown): Promise<void>;
  /** Puts a story's chapters in the order given and returns the manuscript so. */
  reorder(accountId: string, storyId: unknown, body: unknown): Promise<ManuscriptChapter[]>;
}

export function createChaptersService(
  repository: ChaptersRepository = createChaptersRepository(),
): ChaptersService {
  return {
    async manuscript(accountId, storyId) {
      const story = uuid(storyId, noStory);
      const chapters = await repository.manuscript(accountId, story);
      // An empty manuscript and a missing story look the same to the first
      // query; only then is the story itself asked after.
      if (chapters.length === 0 && !(await repository.storyExists(accountId, story))) throw noStory();
      return chapters;
    },

    async prose(accountId, storyId) {
      const story = uuid(storyId, noStory);
      const chapters = await repository.prose(accountId, story);
      if (chapters.length === 0 && !(await repository.storyExists(accountId, story))) throw noStory();
      return chapters;
    },

    async get(accountId, id) {
      const chapter = await repository.get(accountId, uuid(id, notFound));
      if (!chapter) throw notFound();
      return chapter;
    },

    async create(accountId, storyId, body) {
      const story = uuid(storyId, noStory);
      const input = parse(CreateChapterSchema, body, 'That chapter cannot be saved as it is.');
      const chapter = await repository.create(accountId, story, input);
      if (!chapter) throw noStory();
      return chapter;
    },

    async update(accountId, id, body) {
      const patch = parse(UpdateChapterSchema, body, 'That change cannot be saved as it is.');
      const chapter = await repository.update(accountId, uuid(id, notFound), patch);
      if (!chapter) throw notFound();
      return chapter;
    },

    async remove(accountId, id) {
      if (!(await repository.remove(accountId, uuid(id, notFound)))) throw notFound();
    },

    async reorder(accountId, storyId, body) {
      const story = uuid(storyId, noStory);
      const { order } = parse(ChapterOrderSchema, body, 'That order cannot be used as it is.');
      const renumbered = await repository.reorder(accountId, story, order);
      if (renumbered !== order.length) {
        if (!(await repository.storyExists(accountId, story))) throw noStory();
        throw new ChapterError('invalid', 'The order must name every chapter of this story exactly once.', [
          { path: 'order', message: 'The order must name every chapter of this story exactly once.' },
        ]);
      }
      return repository.manuscript(accountId, story);
    },
  };
}

/** A malformed id is just an address nothing lives at. */
function uuid(id: unknown, missing: () => ChapterError): string {
  const parsed = ChapterIdSchema.safeParse(id);
  if (!parsed.success) throw missing();
  return parsed.data;
}

function notFound(): ChapterError {
  return new ChapterError('not_found', 'No such chapter.');
}

function noStory(): ChapterError {
  return new ChapterError('not_found', 'No such story.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new ChapterError('invalid', message, issues);
}

let defaultService: ChaptersService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function chaptersService(): ChaptersService {
  defaultService ??= createChaptersService();
  return defaultService;
}
