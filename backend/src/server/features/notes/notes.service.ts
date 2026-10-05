import type { ZodType } from 'zod';
import { NoteError, type Issue } from './notes.errors';
import {
  createNotesRepository,
  type Note,
  type NoteSummary,
  type NotesRepository,
  type TagCount,
} from './notes.repository';
import { CreateNoteSchema, ListNotesQuerySchema, NoteIdSchema, UpdateNoteSchema } from './notes.schemas';

/**
 * The work of the notes feature: validate what came in, call the
 * repository, turn "nothing there" into a typed error. Knows nothing about
 * HTTP; the route decides status codes. Every method takes the account
 * first because the route, not the service, knows whose request this is,
 * and is async so that a refusal is always a rejection, never a throw.
 */
export interface NotesService {
  /** The notes matching the query string's `q`, `tag` and `storyId`, each optional. */
  list(accountId: string, query: unknown): Promise<{ notes: NoteSummary[]; more: boolean }>;
  get(accountId: string, id: unknown): Promise<Note>;
  create(accountId: string, body: unknown): Promise<Note>;
  update(accountId: string, id: unknown, body: unknown): Promise<Note>;
  remove(accountId: string, id: unknown): Promise<void>;
  tags(accountId: string): Promise<TagCount[]>;
}

export function createNotesService(repository: NotesRepository = createNotesRepository()): NotesService {
  return {
    async list(accountId, query) {
      const { q, tag, storyId } = parse(ListNotesQuerySchema, query, 'That search cannot be made as it is.');
      // An empty box is no search at all, not a search for nothing.
      return repository.list(accountId, {
        ...(q ? { q } : {}),
        ...(tag ? { tag } : {}),
        ...(storyId ? { storyId } : {}),
      });
    },

    async get(accountId, id) {
      const note = await repository.get(accountId, uuid(id));
      if (!note) throw notFound();
      return note;
    },

    async create(accountId, body) {
      return repository.create(
        accountId,
        parse(CreateNoteSchema, body, 'That note cannot be saved as it is.'),
      );
    },

    async update(accountId, id, body) {
      const patch = parse(UpdateNoteSchema, body, 'That change cannot be saved as it is.');
      const note = await repository.update(accountId, uuid(id), patch);
      if (!note) throw notFound();
      return note;
    },

    async remove(accountId, id) {
      if (!(await repository.remove(accountId, uuid(id)))) throw notFound();
    },

    async tags(accountId) {
      return repository.tags(accountId);
    },
  };
}

/** A malformed id is just an address nothing lives at. */
function uuid(id: unknown): string {
  const parsed = NoteIdSchema.safeParse(id);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

function notFound(): NoteError {
  return new NoteError('not_found', 'No such note.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new NoteError('invalid', message, issues);
}

let defaultService: NotesService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function notesService(): NotesService {
  defaultService ??= createNotesService();
  return defaultService;
}
