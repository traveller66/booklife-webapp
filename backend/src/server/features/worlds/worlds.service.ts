import type { ZodType } from 'zod';
import { WorldError, type Issue } from './worlds.errors';
import {
  createWorldsRepository,
  type StoryInWorld,
  type World,
  type WorldsRepository,
} from './worlds.repository';
import { CreateWorldSchema, UpdateWorldSchema, WorldIdSchema } from './worlds.schemas';

/**
 * The work of the worlds feature: validate what came in, call the
 * repository, turn "nothing there" into a typed error. Knows nothing about
 * HTTP; the route decides status codes. Every method takes the account first
 * because the route, not the service, knows whose request this is. Every
 * method is async so that a refusal is always a rejection, never a throw.
 */
export interface WorldsService {
  list(accountId: string): Promise<World[]>;
  /** The world and the stories set in it. */
  get(accountId: string, id: unknown): Promise<{ world: World; stories: StoryInWorld[] }>;
  create(accountId: string, body: unknown): Promise<World>;
  update(accountId: string, id: unknown, body: unknown): Promise<World>;
  remove(accountId: string, id: unknown): Promise<void>;
}

export function createWorldsService(repository: WorldsRepository = createWorldsRepository()): WorldsService {
  return {
    async list(accountId) {
      return repository.list(accountId);
    },

    async get(accountId, id) {
      const worldId = uuid(id);
      const world = await repository.get(accountId, worldId);
      if (!world) throw notFound();
      return { world, stories: await repository.stories(accountId, worldId) };
    },

    async create(accountId, body) {
      return repository.create(
        accountId,
        parse(CreateWorldSchema, body, 'That world cannot be saved as it is.'),
      );
    },

    async update(accountId, id, body) {
      const patch = parse(UpdateWorldSchema, body, 'That change cannot be saved as it is.');
      const world = await repository.update(accountId, uuid(id), patch);
      if (!world) throw notFound();
      return world;
    },

    async remove(accountId, id) {
      if (!(await repository.remove(accountId, uuid(id)))) throw notFound();
    },
  };
}

/** A malformed id is just an address nothing lives at. */
function uuid(id: unknown): string {
  const parsed = WorldIdSchema.safeParse(id);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

function notFound(): WorldError {
  return new WorldError('not_found', 'No such world.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new WorldError('invalid', message, issues);
}

let defaultService: WorldsService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function worldsService(): WorldsService {
  defaultService ??= createWorldsService();
  return defaultService;
}
