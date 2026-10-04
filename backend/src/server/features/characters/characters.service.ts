import type { ZodType } from 'zod';
import { CharacterError, type Issue } from './characters.errors';
import {
  createCharactersRepository,
  type Character,
  type CharactersRepository,
} from './characters.repository';
import { CharacterIdSchema, CreateCharacterSchema, UpdateCharacterSchema } from './characters.schemas';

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
  get(accountId: string, id: unknown): Promise<Character>;
  create(accountId: string, storyId: unknown, body: unknown): Promise<Character>;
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

    async get(accountId, id) {
      const character = await repository.get(accountId, uuid(id, notFound));
      if (!character) throw notFound();
      return character;
    },

    async create(accountId, storyId, body) {
      const story = uuid(storyId, noStory);
      const input = parse(CreateCharacterSchema, body, 'That character cannot be saved as it is.');
      return repository.create(accountId, story, input);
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
