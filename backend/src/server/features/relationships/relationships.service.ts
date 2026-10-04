import type { ZodType } from 'zod';
import { RelationshipError, type Issue } from './relationships.errors';
import {
  createRelationshipsRepository,
  type Relationship,
  type RelationshipsRepository,
} from './relationships.repository';
import {
  CreateRelationshipSchema,
  RelationshipIdSchema,
  UpdateRelationshipSchema,
} from './relationships.schemas';

/**
 * The work of the relationships feature: validate what came in, put the pair
 * in the order the table wants, call the repository, turn "nothing there"
 * into a typed error. Knows nothing about HTTP; the route decides status
 * codes. Every method takes the account first because the route, not the
 * service, knows whose request this is. Every method is async so that a
 * refusal is always a rejection, never a throw.
 */
export interface RelationshipsService {
  /** Every relationship in a story; `not_found` when the story is not this account's. */
  list(accountId: string, storyId: unknown): Promise<Relationship[]>;
  get(accountId: string, id: unknown): Promise<Relationship>;
  create(accountId: string, storyId: unknown, body: unknown): Promise<Relationship>;
  update(accountId: string, id: unknown, body: unknown): Promise<Relationship>;
  remove(accountId: string, id: unknown): Promise<void>;
}

export function createRelationshipsService(
  repository: RelationshipsRepository = createRelationshipsRepository(),
): RelationshipsService {
  return {
    async list(accountId, storyId) {
      const story = uuid(storyId, noStory);
      const rows = await repository.list(accountId, story);
      // No relationships and no story look the same to the first query;
      // only then is the story itself asked after.
      if (rows.length === 0 && !(await repository.storyExists(accountId, story))) throw noStory();
      return rows;
    },

    async get(accountId, id) {
      const relationship = await repository.get(accountId, uuid(id, notFound));
      if (!relationship) throw notFound();
      return relationship;
    },

    async create(accountId, storyId, body) {
      const story = uuid(storyId, noStory);
      const input = parse(CreateRelationshipSchema, body, 'That relationship cannot be saved as it is.');
      // One row per pair, whichever way round it was sent (V3: character_a < character_b).
      const [characterA, characterB] = [input.characterA, input.characterB].sort() as [string, string];
      return repository.create(accountId, story, {
        characterA,
        characterB,
        kind: input.kind,
        note: input.note,
      });
    },

    async update(accountId, id, body) {
      const patch = parse(UpdateRelationshipSchema, body, 'That change cannot be saved as it is.');
      const relationship = await repository.update(accountId, uuid(id, notFound), patch);
      if (!relationship) throw notFound();
      return relationship;
    },

    async remove(accountId, id) {
      if (!(await repository.remove(accountId, uuid(id, notFound)))) throw notFound();
    },
  };
}

/** A malformed id is just an address nothing lives at. */
function uuid(id: unknown, missing: () => RelationshipError): string {
  const parsed = RelationshipIdSchema.safeParse(id);
  if (!parsed.success) throw missing();
  return parsed.data;
}

function notFound(): RelationshipError {
  return new RelationshipError('not_found', 'No such relationship.');
}

function noStory(): RelationshipError {
  return new RelationshipError('not_found', 'No such story.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new RelationshipError('invalid', message, issues);
}

let defaultService: RelationshipsService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function relationshipsService(): RelationshipsService {
  defaultService ??= createRelationshipsService();
  return defaultService;
}
