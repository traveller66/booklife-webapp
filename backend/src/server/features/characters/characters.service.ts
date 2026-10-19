import type { ZodType } from 'zod';
import { CharacterError, type Issue } from './characters.errors';
import {
  createCharactersRepository,
  type Character,
  type CharactersRepository,
  type CharacterSummary,
} from './characters.repository';
import {
  CharacterIdSchema,
  CreateCharacterSchema,
  NewCharacterSchema,
  UpdateCharacterSchema,
} from './characters.schemas';

/**
 * The work of the characters feature: validate what came in, call the
 * repository, turn "nothing there" into a typed error. Knows nothing about
 * HTTP; the route decides status codes. Every method takes the account first
 * because the route, not the service, knows whose request this is. Every
 * method is async so that a refusal is always a rejection, never a throw.
 */
export interface CharactersService {
  /** The cast of a story; `not_found` when the story is not this account's. */
  list(accountId: string, storyId: unknown): Promise<Character[]>;
  /** Everyone the account has, sketches included. */
  listAll(accountId: string): Promise<CharacterSummary[]>;
  get(accountId: string, id: unknown): Promise<Character>;
  /** A character in the story the address names; `not_found` when that story is not this account's. */
  create(accountId: string, storyId: unknown, body: unknown): Promise<Character>;
  /** A character in the story the body names, or a sketch when it names none. */
  createAnywhere(accountId: string, body: unknown): Promise<Character>;
  update(accountId: string, id: unknown, body: unknown): Promise<Character>;
  remove(accountId: string, id: unknown): Promise<void>;
}

export function createCharactersService(
  repository: CharactersRepository = createCharactersRepository(),
): CharactersService {
  return {
    async list(accountId, storyId) {
      const story = uuid(storyId, noStory);
      const cast = await repository.list(accountId, story);
      // An empty cast and a missing story look the same to the first query;
      // only then is the story itself asked after.
      if (cast.length === 0 && !(await repository.storyExists(accountId, story))) throw noStory();
      return cast;
    },

    async listAll(accountId) {
      return repository.listAll(accountId);
    },

    async get(accountId, id) {
      const character = await repository.get(accountId, uuid(id, notFound));
      if (!character) throw notFound();
      return character;
    },

    async create(accountId, storyId, body) {
      const story = uuid(storyId, noStory);
      const input = parse(CreateCharacterSchema, body, 'That character cannot be saved as it is.');
      try {
        return await repository.create(accountId, story, input);
      } catch (error) {
        // The story is the address here, so a story that is not this account's is a place that does not exist.
        if (error instanceof CharacterError && error.code === 'story_not_found') throw noStory();
        throw error;
      }
    },

    async createAnywhere(accountId, body) {
      const { storyId, ...input } = parse(
        NewCharacterSchema,
        body,
        'That character cannot be saved as it is.',
      );
      return repository.create(accountId, storyId, input);
    },

    async update(accountId, id, body) {
      const patch = parse(UpdateCharacterSchema, body, 'That change cannot be saved as it is.');
      const character = await repository.update(accountId, uuid(id, notFound), patch);
      if (!character) throw notFound();
      return character;
    },

    async remove(accountId, id) {
      if (!(await repository.remove(accountId, uuid(id, notFound)))) throw notFound();
    },
  };
}

/** A malformed id is just an address nothing lives at. */
function uuid(id: unknown, missing: () => CharacterError): string {
  const parsed = CharacterIdSchema.safeParse(id);
  if (!parsed.success) throw missing();
  return parsed.data;
}

function notFound(): CharacterError {
  return new CharacterError('not_found', 'No such character.');
}

function noStory(): CharacterError {
  return new CharacterError('not_found', 'No such story.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new CharacterError('invalid', message, issues);
}

let defaultService: CharactersService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function charactersService(): CharactersService {
  defaultService ??= createCharactersService();
  return defaultService;
}
