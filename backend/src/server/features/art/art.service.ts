import type { ZodType } from 'zod';
import { ArtError, type Issue } from './art.errors';
import { preparePicture, type PreparedPicture } from './art.images';
import {
  createArtRepository,
  type Art,
  type ArtFile,
  type ArtRepository,
  type ArtSummary,
} from './art.repository';
import {
  ArtIdSchema,
  ListArtQuerySchema,
  PageOrderSchema,
  titleFromFileName,
  UpdateArtSchema,
  UploadFieldsSchema,
} from './art.schemas';

/**
 * The work of Art Grab: check what came in, prepare the picture, call the
 * repository, turn "nothing there" into a typed error. Knows nothing about
 * HTTP; the route decides status codes and reads the upload's form. Every
 * method takes the account first because the route, not the service, knows
 * whose request this is, and is async so that a refusal is always a
 * rejection, never a throw.
 */

/** An upload as the route hands it over: the file (if one came) and the form's text fields. */
export interface Upload {
  file: { bytes: Buffer; name: string } | null;
  fields: Record<string, unknown>;
}

export interface ArtService {
  /** The pictures matching the query string's `storyId`, `characterId` and `kind`, each optional. */
  list(accountId: string, query: unknown): Promise<{ art: ArtSummary[]; more: boolean }>;
  get(accountId: string, id: unknown): Promise<Art>;
  create(accountId: string, upload: Upload): Promise<Art>;
  update(accountId: string, id: unknown, body: unknown): Promise<Art>;
  remove(accountId: string, id: unknown): Promise<void>;
  /** The picture's bytes, or its thumbnail's. */
  file(accountId: string, id: unknown, thumbnail: boolean): Promise<ArtFile>;
  /** Puts the story's picture-book pages in the order given; returns them in it. */
  reorderPages(accountId: string, storyId: unknown, body: unknown): Promise<ArtSummary[]>;
}

export function createArtService(
  repository: ArtRepository = createArtRepository(),
  prepare: (bytes: Buffer) => Promise<PreparedPicture> = preparePicture,
): ArtService {
  return {
    async list(accountId, query) {
      return repository.list(
        accountId,
        parse(ListArtQuerySchema, query, 'That list cannot be made as it is.'),
      );
    },

    async get(accountId, id) {
      const art = await repository.get(accountId, uuid(id));
      if (!art) throw notFound();
      return art;
    },

    async create(accountId, upload) {
      // The cheap checks first; only then is the picture opened.
      const fields = parse(UploadFieldsSchema, upload.fields, 'That picture cannot be saved as it is.');
      if (!upload.file || upload.file.bytes.length === 0) {
        const message = 'Choose a picture to upload.';
        throw new ArtError('invalid', message, [{ path: 'file', message }]);
      }
      const picture = await prepare(upload.file.bytes);
      return repository.create(accountId, {
        title: fields.title ?? titleFromFileName(upload.file.name),
        altText: fields.altText,
        kind: fields.kind,
        storyId: fields.storyId,
        characterId: fields.characterId,
        picture,
      });
    },

    async update(accountId, id, body) {
      const patch = parse(UpdateArtSchema, body, 'That change cannot be saved as it is.');
      const art = await repository.update(accountId, uuid(id), patch);
      if (!art) throw notFound();
      return art;
    },

    async remove(accountId, id) {
      if (!(await repository.remove(accountId, uuid(id)))) throw notFound();
    },

    async file(accountId, id, thumbnail) {
      const file = await repository.file(accountId, uuid(id), thumbnail);
      if (!file) throw notFound();
      return file;
    },

    async reorderPages(accountId, storyId, body) {
      const story = uuid(storyId, noStory);
      const { order } = parse(PageOrderSchema, body, 'That order cannot be used as it is.');
      const renumbered = await repository.reorderPages(accountId, story, order);
      if (renumbered !== order.length) {
        if (!(await repository.storyExists(accountId, story))) throw noStory();
        const message = 'The order must name every page of this story’s picture book exactly once.';
        throw new ArtError('invalid', message, [{ path: 'order', message }]);
      }
      return (await repository.list(accountId, { storyId: story, kind: 'page' })).art;
    },
  };
}

/** A malformed id is just an address nothing lives at. */
function uuid(id: unknown, missing: () => ArtError = notFound): string {
  const parsed = ArtIdSchema.safeParse(id);
  if (!parsed.success) throw missing();
  return parsed.data;
}

function notFound(): ArtError {
  return new ArtError('not_found', 'No such picture.');
}

function noStory(): ArtError {
  return new ArtError('not_found', 'No such story.');
}

function parse<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issues: Issue[] = parsed.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));
  throw new ArtError('invalid', message, issues);
}

let defaultService: ArtService | undefined;

/** The service the routes use, built once on first use so `next build` needs no database. */
export function artService(): ArtService {
  defaultService ??= createArtService();
  return defaultService;
}
