import type { ZodType } from 'zod';
import { EntryError, type Issue } from './world-entries.errors';
import {
  createEntriesRepository,
  type EntriesRepository,
  type Entry,
  type EntrySummary,
} from './world-entries.repository';
import { CreateEntrySchema, EntryIdSchema, UpdateEntrySchema } from './world-entries.schemas';

/**
 * The work of the world-entries feature: validate what came in, call the
 * repository, turn "nothing there" into a typed error. Knows nothing about
 * HTTP; the route decides status codes. Every method takes the account first
 * because the route, not the service, knows whose request this is. Every
 * method is async so that a refusal is always a rejection, never a throw.
 */
export interface EntriesService {
  /** Everything in a world; `not_found` when the world is not this account's. */
  list(accountId: string, worldId: unknown): Promise<EntrySummary[]>;
  get(accountId: string, id: unknown): Promise<Entry>;
  create(accountId: string, worldId: unknown, body: unknown): Promise<Entry>;
  update(accountId: string, id: unknown, body: unknown): Promise<Entry>;
  remove(accountId: string, id: unknown): Promise<void>;
}

export function createEntriesService(
  repository: EntriesRepository = createEntriesRepository(),
): EntriesService {
  return {
    async list(accountId, worldId) {
      const world = uuid(worldId, noWorld);
      const entries = await repository.list(accountId, world);
      // An empty world and a missing one look the same to the first query;
      // only then is the world itself asked after.
      if (entries.length === 0 && !(await repository.worldExists(accountId, world))) throw noWorld();
      return entries;
    },

    async get(accountId, id) {
      const entry = await repository.get(accountId, uuid(id, notFound));
      if (!entry) throw notFound();
      return entry;
    },

    async create(accountId, worldId, body) {
      const world = uuid(worldId, noWorld);
      const input = parse(CreateEntrySchema, body, 'That entry cannot be saved as it is.');
      const entry = await repository.create(accountId, world, input);
      if (!entry) throw noWorld();
      return entry;
    },

    async update(accountId, id, body) {
      const patch = parse(UpdateEntrySchema, body, 'That change cannot be saved as it is.');
      const entry = await repository.update(accountId, uuid(id, notFound), patch);
      if (!entry) throw notFound();
      return entry;
    },

    async remove(accountId, id) {
      if (!(await repository.remove(accountId, uuid(id, notFound)))) throw notFound();
    },
  };
}

/** A malformed id is just an address nothing lives at. */
function uuid(id: unknown, missing: () => EntryError): string {
  const parsed = EntryIdSchema.safeParse(id);
  if (!parsed.success) throw missing();
  return parsed.data;
}

function notFound(): EntryError {
  return new EntryError('not_found', 'No such entry.');
}

function noWorld(): EntryError {
  return new EntryError('not_found', 'No such world.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new EntryError('invalid', message, issues);
}

let defaultService: EntriesService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function entriesService(): EntriesService {
  defaultService ??= createEntriesService();
  return defaultService;
}
