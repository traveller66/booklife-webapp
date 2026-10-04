import type { ZodType } from 'zod';
import { SceneError, type Issue } from './scenes.errors';
import {
  createScenesRepository,
  type Scene,
  type SceneSummary,
  type ScenesRepository,
} from './scenes.repository';
import { CreateSceneSchema, SceneIdSchema, SceneOrderSchema, UpdateSceneSchema } from './scenes.schemas';

/**
 * The work of the scenes feature: validate what came in, call the
 * repository, turn "nothing there" into a typed error. Knows nothing about
 * HTTP; the route decides status codes. Every method takes the account first
 * because the route, not the service, knows whose request this is. Every
 * method is async so that a refusal is always a rejection, never a throw.
 */
export interface ScenesService {
  get(accountId: string, id: unknown): Promise<Scene>;
  /** Appends a scene to a chapter; `not_found` when the chapter is not this account's. */
  create(accountId: string, chapterId: unknown, body: unknown): Promise<Scene>;
  update(accountId: string, id: unknown, body: unknown): Promise<Scene>;
  remove(accountId: string, id: unknown): Promise<void>;
  /** Puts a chapter's scenes in the order given and returns them so. */
  reorder(accountId: string, chapterId: unknown, body: unknown): Promise<SceneSummary[]>;
}

export function createScenesService(repository: ScenesRepository = createScenesRepository()): ScenesService {
  return {
    async get(accountId, id) {
      const scene = await repository.get(accountId, uuid(id, notFound));
      if (!scene) throw notFound();
      return scene;
    },

    async create(accountId, chapterId, body) {
      const chapter = uuid(chapterId, noChapter);
      const input = parse(CreateSceneSchema, body, 'That scene cannot be saved as it is.');
      const scene = await repository.create(accountId, chapter, input);
      if (!scene) throw noChapter();
      return scene;
    },

    async update(accountId, id, body) {
      const patch = parse(UpdateSceneSchema, body, 'That change cannot be saved as it is.');
      const scene = await repository.update(accountId, uuid(id, notFound), patch);
      if (!scene) throw notFound();
      return scene;
    },

    async remove(accountId, id) {
      if (!(await repository.remove(accountId, uuid(id, notFound)))) throw notFound();
    },

    async reorder(accountId, chapterId, body) {
      const chapter = uuid(chapterId, noChapter);
      const { order } = parse(SceneOrderSchema, body, 'That order cannot be used as it is.');
      const renumbered = await repository.reorder(accountId, chapter, order);
      if (renumbered !== order.length) {
        if (!(await repository.chapterExists(accountId, chapter))) throw noChapter();
        throw new SceneError('invalid', 'The order must name every scene of this chapter exactly once.', [
          { path: 'order', message: 'The order must name every scene of this chapter exactly once.' },
        ]);
      }
      return repository.list(accountId, chapter);
    },
  };
}

/** A malformed id is just an address nothing lives at. */
function uuid(id: unknown, missing: () => SceneError): string {
  const parsed = SceneIdSchema.safeParse(id);
  if (!parsed.success) throw missing();
  return parsed.data;
}

function notFound(): SceneError {
  return new SceneError('not_found', 'No such scene.');
}

function noChapter(): SceneError {
  return new SceneError('not_found', 'No such chapter.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new SceneError('invalid', message, issues);
}

let defaultService: ScenesService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function scenesService(): ScenesService {
  defaultService ??= createScenesService();
  return defaultService;
}
