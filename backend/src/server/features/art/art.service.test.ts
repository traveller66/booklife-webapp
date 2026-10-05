import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ArtError } from './art.errors';
import type { PreparedPicture } from './art.images';
import type { Art, ArtRepository, ArtSummary } from './art.repository';
import { artService, createArtService } from './art.service';

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const ID = '7a4d3c1e-2f3b-4c5d-8e9f-0a1b2c3d4e5f';
const STORY = '8b5e4d2f-3a4c-4d6e-9f0a-1b2c3d4e5f6a';
const CHARACTER = '9c6f5e3a-4b5d-4e7f-8a1b-2c3d4e5f6a7b';

const summary: ArtSummary = {
  id: ID,
  storyId: STORY,
  storyTitle: 'The Lighthouse',
  characterId: null,
  characterName: null,
  kind: 'page',
  title: 'Page one',
  altText: '',
  mimeType: 'image/webp',
  width: 800,
  height: 600,
  byteSize: 1234,
  pagePosition: 1,
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
};
const art: Art = { ...summary, worldEntries: [] };
const prepared: PreparedPicture = {
  image: Buffer.from('kept'),
  thumbnail: Buffer.from('thumb'),
  mimeType: 'image/webp',
  width: 800,
  height: 600,
  byteSize: 4,
  sha256: 'c'.repeat(64),
};

function fakeRepository() {
  return {
    list: vi.fn<ArtRepository['list']>(),
    get: vi.fn<ArtRepository['get']>(),
    create: vi.fn<ArtRepository['create']>(),
    update: vi.fn<ArtRepository['update']>(),
    remove: vi.fn<ArtRepository['remove']>(),
    file: vi.fn<ArtRepository['file']>(),
    reorderPages: vi.fn<ArtRepository['reorderPages']>(),
    storyExists: vi.fn<ArtRepository['storyExists']>(),
  };
}

async function failure(promise: Promise<unknown>): Promise<ArtError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ArtError);
  return error as ArtError;
}

describe('art service', () => {
  let repo: ReturnType<typeof fakeRepository>;
  let prepare: ReturnType<typeof vi.fn<(bytes: Buffer) => Promise<PreparedPicture>>>;
  let service: ReturnType<typeof createArtService>;

  beforeEach(() => {
    repo = fakeRepository();
    prepare = vi.fn<(bytes: Buffer) => Promise<PreparedPicture>>().mockResolvedValue(prepared);
    service = createArtService(repo, prepare);
  });

  describe('list', () => {
    it('hands the checked filters to the repository', async () => {
      repo.list.mockResolvedValue({ art: [summary], more: false });
      expect(await service.list(ACCOUNT, { storyId: STORY, kind: 'page' })).toEqual({
        art: [summary],
        more: false,
      });
      expect(repo.list).toHaveBeenCalledWith(ACCOUNT, { storyId: STORY, kind: 'page' });
    });

    it('refuses a malformed filter without asking the repository', async () => {
      for (const query of [{ storyId: 'x' }, { kind: 'svg' }, { q: 'dragons' }]) {
        expect((await failure(service.list(ACCOUNT, query))).code).toBe('invalid');
      }
      expect(repo.list).not.toHaveBeenCalled();
    });
  });

  describe('get and file', () => {
    it('finds the picture and its bytes', async () => {
      repo.get.mockResolvedValue(art);
      expect(await service.get(ACCOUNT, ID)).toEqual(art);
      const file = { bytes: Buffer.from([1]), mimeType: 'image/webp', sha256: 'd'.repeat(64) };
      repo.file.mockResolvedValue(file);
      expect(await service.file(ACCOUNT, ID, true)).toEqual(file);
      expect(repo.file).toHaveBeenCalledWith(ACCOUNT, ID, true);
    });

    it('says no such picture for a missing one or a malformed address, without asking for the latter', async () => {
      repo.get.mockResolvedValue(null);
      repo.file.mockResolvedValue(null);
      expect((await failure(service.get(ACCOUNT, ID))).code).toBe('not_found');
      expect((await failure(service.file(ACCOUNT, ID, false))).code).toBe('not_found');
      repo.get.mockClear();
      for (const bad of ['', 'cover', 7, null, "'; DROP TABLE art_assets; --", '../etc/passwd']) {
        expect((await failure(service.get(ACCOUNT, bad))).message).toBe('No such picture.');
        expect((await failure(service.file(ACCOUNT, bad, true))).code).toBe('not_found');
      }
      expect(repo.get).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    const file = { bytes: Buffer.from('a picture'), name: 'lighthouse_at-dusk.png' };

    it('checks the fields, prepares the picture, and saves it with a title from the file name', async () => {
      repo.create.mockResolvedValue(art);
      expect(await service.create(ACCOUNT, { file, fields: { kind: 'cover', storyId: STORY } })).toEqual(art);
      expect(prepare).toHaveBeenCalledWith(file.bytes);
      expect(repo.create).toHaveBeenCalledWith(ACCOUNT, {
        title: 'lighthouse at dusk',
        altText: '',
        kind: 'cover',
        storyId: STORY,
        characterId: null,
        picture: prepared,
      });
    });

    it('keeps a title the writer gave', async () => {
      repo.create.mockResolvedValue(art);
      await service.create(ACCOUNT, {
        file,
        fields: { title: 'The Cover', altText: 'A lamp.', storyId: STORY, characterId: CHARACTER },
      });
      expect(repo.create).toHaveBeenCalledWith(
        ACCOUNT,
        expect.objectContaining({ title: 'The Cover', altText: 'A lamp.', characterId: CHARACTER }),
      );
    });

    it('refuses bad fields before opening the picture, and no picture at all', async () => {
      const bad = await failure(
        service.create(ACCOUNT, { file, fields: { kind: 'svg', accountId: ACCOUNT } }),
      );
      expect(bad.code).toBe('invalid');
      expect(bad.issues.map((issue) => issue.path)).toEqual(expect.arrayContaining(['kind']));
      for (const missing of [null, { bytes: Buffer.alloc(0), name: 'empty.png' }]) {
        const error = await failure(service.create(ACCOUNT, { file: missing, fields: {} }));
        expect(error.issues).toEqual([{ path: 'file', message: 'Choose a picture to upload.' }]);
      }
      expect(prepare).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('passes on the picture’s own refusal, saving nothing', async () => {
      const notAPicture = new ArtError('invalid', 'That file is not a picture.', [
        { path: 'file', message: 'x' },
      ]);
      prepare.mockRejectedValue(notAPicture);
      expect(await failure(service.create(ACCOUNT, { file, fields: {} }))).toBe(notAPicture);
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  describe('update and remove', () => {
    it('changes a picture and deletes one', async () => {
      repo.update.mockResolvedValue(art);
      expect(await service.update(ACCOUNT, ID, { title: ' New ' })).toEqual(art);
      expect(repo.update).toHaveBeenCalledWith(ACCOUNT, ID, { title: 'New' });
      repo.remove.mockResolvedValue(true);
      await expect(service.remove(ACCOUNT, ID)).resolves.toBeUndefined();
    });

    it('refuses a bad change, and says no such picture when there is none', async () => {
      expect((await failure(service.update(ACCOUNT, ID, {}))).code).toBe('invalid');
      expect((await failure(service.update(ACCOUNT, ID, { mimeType: 'image/svg+xml' }))).code).toBe(
        'invalid',
      );
      repo.update.mockResolvedValue(null);
      expect((await failure(service.update(ACCOUNT, ID, { title: 'T' }))).code).toBe('not_found');
      expect((await failure(service.update(ACCOUNT, 'nope', { title: 'T' }))).code).toBe('not_found');
      repo.remove.mockResolvedValue(false);
      expect((await failure(service.remove(ACCOUNT, ID))).code).toBe('not_found');
      expect((await failure(service.remove(ACCOUNT, 7))).code).toBe('not_found');
    });
  });

  describe('reorderPages', () => {
    it('renumbers the pages and hands them back in their new order', async () => {
      repo.reorderPages.mockResolvedValue(2);
      repo.list.mockResolvedValue({ art: [summary], more: false });
      expect(await service.reorderPages(ACCOUNT, STORY, { order: [ID, CHARACTER] })).toEqual([summary]);
      expect(repo.reorderPages).toHaveBeenCalledWith(ACCOUNT, STORY, [ID, CHARACTER]);
      expect(repo.list).toHaveBeenCalledWith(ACCOUNT, { storyId: STORY, kind: 'page' });
    });

    it('says the order is wrong when it does not name every page once, and no such story when there is none', async () => {
      repo.reorderPages.mockResolvedValue(0);
      repo.storyExists.mockResolvedValue(true);
      const wrong = await failure(service.reorderPages(ACCOUNT, STORY, { order: [ID] }));
      expect(wrong.code).toBe('invalid');
      expect(wrong.issues[0]?.path).toBe('order');
      repo.storyExists.mockResolvedValue(false);
      const missing = await failure(service.reorderPages(ACCOUNT, STORY, { order: [ID] }));
      expect([missing.code, missing.message]).toEqual(['not_found', 'No such story.']);
      expect((await failure(service.reorderPages(ACCOUNT, 'nope', { order: [ID] }))).message).toBe(
        'No such story.',
      );
      expect((await failure(service.reorderPages(ACCOUNT, STORY, { order: [] }))).code).toBe('invalid');
    });
  });

  it('builds the routes’ service once, on first use', () => {
    expect(artService()).toBe(artService());
  });
});
